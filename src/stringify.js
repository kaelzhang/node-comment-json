const {
  PREFIX_BEFORE_ALL,
  PREFIX_BEFORE,
  PREFIX_AFTER_PROP,
  PREFIX_AFTER_COLON,
  PREFIX_AFTER_VALUE,
  PREFIX_AFTER,
  PREFIX_AFTER_ALL,

  BRACKET_OPEN,
  BRACKET_CLOSE,
  CURLY_BRACKET_OPEN,
  CURLY_BRACKET_CLOSE,
  COLON,
  COMMA,
  EMPTY,

  UNDEFINED,
  TOP_LEVEL_RAW_KEY,

  is_string,
  is_object,

  read_comment_slots,
  get_raw_string_literal,
  is_raw_json
} = require('./common')

// String constants
const SPACE = ' '
const LF = '\n'
const STR_NULL = 'null'
const EMPTY_COMMENTS = []

const FRAME_OBJECT = 0
const FRAME_ARRAY = 1

// Symbol tag builders
const BEFORE = prop => `${PREFIX_BEFORE}:${prop}`
const AFTER_PROP = prop => `${PREFIX_AFTER_PROP}:${prop}`
const AFTER_COLON = prop => `${PREFIX_AFTER_COLON}:${prop}`
const AFTER_VALUE = prop => `${PREFIX_AFTER_VALUE}:${prop}`
const AFTER = prop => `${PREFIX_AFTER}:${prop}`

const quote = JSON.stringify
const comment_stringify = (value, line) => line
  ? `//${value}`
  : `/*${value}*/`

// `line_breaks` line breaks, then `gap` to indent the line after them. A
//   blank line between them stays empty: indenting it would only leave
//   trailing whitespace behind.
const repeat_line_breaks = (line_breaks, gap) => line_breaks > 0
  ? LF.repeat(line_breaks - 1) + LF + gap
  : EMPTY

const slots_of = (slots, tag) => slots
  ? slots.get(tag) || EMPTY_COMMENTS
  : EMPTY_COMMENTS

// Internal-slot brand checks for boxed primitives (immune to Symbol.toStringTag
// spoofing and cross-realm safe).
const number_value_of = Number.prototype.valueOf
const string_value_of = String.prototype.valueOf
const boolean_value_of = Boolean.prototype.valueOf
const bigint_value_of = typeof BigInt === 'function'
  ? BigInt.prototype.valueOf
  // istanbul ignore next
  : null

const is_boxed_number = subject => {
  try {
    number_value_of.call(subject)
    return true
  } catch (e) {
    return false
  }
}

const is_boxed_string = subject => {
  try {
    string_value_of.call(subject)
    return true
  } catch (e) {
    return false
  }
}

const is_boxed_boolean = subject => {
  try {
    boolean_value_of.call(subject)
    return true
  } catch (e) {
    return false
  }
}

const is_boxed_bigint = subject => {
  if (!bigint_value_of) {
    return false
  }
  try {
    bigint_value_of.call(subject)
    return true
  } catch (e) {
    return false
  }
}

const unbox_primitive = value => {
  if (!is_object(value)) {
    return value
  }
  if (is_boxed_number(value)) {
    return Number(value)
  }
  if (is_boxed_string(value)) {
    return String(value)
  }
  if (is_boxed_boolean(value)) {
    return boolean_value_of.call(value)
  }
  if (is_boxed_bigint(value)) {
    return bigint_value_of.call(value)
  }
  return value
}

// Normalize `space` per ECMA-262 JSON.stringify steps 5-7
const get_indent = space => {
  let s = space
  if (is_object(s)) {
    if (is_boxed_number(s)) {
      s = Number(s)
    } else if (is_boxed_string(s)) {
      s = String(s)
    }
  }

  if (typeof s === 'number') {
    const count = Math.min(10, Math.floor(s))
    return count > 0 ? SPACE.repeat(count) : EMPTY
  }

  if (typeof s === 'string') {
    return s.slice(0, 10)
  }

  return EMPTY
}

// Normalize array `replacer` to deduplicated PropertyList per ECMA-262 §25.5.2
const normalize_property_list = replacer => {
  const seen = new Set()
  const list = []

  for (let i = 0; i < replacer.length; i ++) {
    const item = replacer[i]
    let str = null

    if (typeof item === 'string') {
      str = item
    } else if (typeof item === 'number') {
      str = String(item)
    } else if (is_object(item) && (is_boxed_string(item) || is_boxed_number(item))) {
      str = String(item)
    }

    if (str !== null && !seen.has(str)) {
      seen.add(str)
      list.push(str)
    }
  }

  return list
}

// Renders the comment tokens of one place in the output. Returns the text of
//   the comments, and how many line breaks end the place, which the caller
//   writes, as only the caller knows how the line after them is indented.
// - display_block `boolean` whether what follows starts a line of its own
// - at_start `boolean` whether the place is the very beginning of the source
const render_comments = (comments, deeper_gap, display_block, at_start) => {
  let text = EMPTY
  let blank_lines = 0
  let last_comment = null

  comments.forEach(comment => {
    if (comment.type === 'BlankLine') {
      blank_lines ++
      return
    }

    const {
      inline,
      type,
      value
    } = comment

    const line_breaks_before = blank_lines > 0
      ? blank_lines + (inline ? 0 : 1)
      : 0

    // A line comment runs to the end of its line, so what follows it starts
    //   a new one, even if a comment says it is inline.
    const delimiter = line_breaks_before > 0
      ? repeat_line_breaks(line_breaks_before, deeper_gap)
      : inline && !(last_comment && last_comment.type === 'LineComment')
        ? SPACE
        : at_start && !last_comment
          ? EMPTY
          : LF + deeper_gap

    text += delimiter + comment_stringify(value, type === 'LineComment')

    blank_lines = 0
    last_comment = comment
  })

  const line_breaks = blank_lines > 0
    ? blank_lines + 1
    : last_comment && (display_block || last_comment.type === 'LineComment')
      ? 1
      : 0

  return {
    text,
    line_breaks
  }
}

const process_comments = (comments, deeper_gap, display_block, at_start) => {
  if (!comments.length) {
    return EMPTY
  }

  const {
    text,
    line_breaks
  } = render_comments(comments, deeper_gap, display_block, at_start)

  return text + repeat_line_breaks(line_breaks, deeper_gap)
}

// Renders the comments of a place that a line break ends, such as the one
//   between two items.
const process_place = (comments, deeper_gap, next_gap) => {
  const {
    text,
    line_breaks
  } = render_comments(comments, deeper_gap, true, false)

  return text + repeat_line_breaks(Math.max(1, line_breaks), next_gap)
}

const stringify_string = (holder, key, value, original) => {
  let raw = get_raw_string_literal(holder, key)
  if (!is_string(raw) && key === EMPTY && is_object(original)) {
    raw = get_raw_string_literal(original, TOP_LEVEL_RAW_KEY)
  }

  if (is_string(raw)) {
    try {
      if (JSON.parse(raw) === value) {
        return raw
      }
    } catch (e) {
      // ignore invalid raw string literals and fallback to native behavior
    }
  }

  return quote(value)
}

class Stringifier {
  constructor (replacer, indent) {
    this.replacer_fn = typeof replacer === 'function' ? replacer : null
    this.property_list = Array.isArray(replacer)
      ? normalize_property_list(replacer)
      : null
    this.indent = indent
    this.ancestors = new Set()
  }

  resolve (key, holder) {
    let value = holder[key]
    const original = value

    // ECMA-262 SerializeJSONProperty step 2: toJSON
    if (
      (is_object(value) || typeof value === 'function' || typeof value === 'bigint')
      && typeof value.toJSON === 'function'
    ) {
      value = value.toJSON(key)
    }

    // Step 3: ReplacerFunction
    if (this.replacer_fn) {
      value = this.replacer_fn.call(holder, key, value)
    }

    // Step 4: Unbox primitive objects via true internal slots
    value = unbox_primitive(value)

    switch (typeof value) {
    case 'string':
      return {
        done: true,
        result: stringify_string(holder, key, value, original)
      }

    case 'number':
      return {
        done: true,
        result: Number.isFinite(value) ? String(value) : STR_NULL
      }

    case 'boolean':
      return {
        done: true,
        result: String(value)
      }

    case 'bigint':
      throw new TypeError('Do not know how to serialize a BigInt')

    case 'object':
      if (value === null) {
        return {
          done: true,
          result: STR_NULL
        }
      }

      if (is_raw_json(value)) {
        return {
          done: true,
          result: value.rawJSON
        }
      }

      return {
        done: false,
        container: value
      }

    default:
      return {
        done: true,
        result: UNDEFINED
      }
    }
  }

  create_frame (container, gap) {
    if (this.ancestors.has(container)) {
      throw new TypeError('Converting circular structure to JSON')
    }

    this.ancestors.add(container)
    const slots = read_comment_slots(container)
    const deeper_gap = gap + this.indent

    if (Array.isArray(container)) {
      return {
        kind: FRAME_ARRAY,
        container,
        slots,
        gap,
        deeper_gap,
        index: 0,
        length: container.length,
        inside: EMPTY,
        comments: slots_of(slots, PREFIX_BEFORE),
        pending_after_value: EMPTY_COMMENTS
      }
    }

    return {
      kind: FRAME_OBJECT,
      container,
      slots,
      gap,
      deeper_gap,
      keys: this.property_list || Object.keys(container),
      key_index: 0,
      first: true,
      inside: EMPTY,
      comments: slots_of(slots, PREFIX_BEFORE),
      pending_after_value: EMPTY_COMMENTS,
      current_key: UNDEFINED
    }
  }

  // Iterative serialization using an explicit frame stack so deeply nested
  // structures never overflow the JS call stack.
  run (root_value) {
    const root_holder = {'': root_value}
    const first = this.resolve(EMPTY, root_holder)
    if (first.done) {
      return first.result
    }

    const frames = [this.create_frame(first.container, EMPTY)]
    let child_result
    let has_child = false

    while (frames.length) {
      const frame = frames[frames.length - 1]

      if (has_child) {
        has_child = false

        if (frame.kind === FRAME_ARRAY) {
          const i = frame.index
          if (i !== 0) {
            frame.inside += process_comments(
              frame.pending_after_value,
              frame.deeper_gap
            ) + COMMA
          }

          frame.inside += process_place(
            frame.comments.concat(slots_of(frame.slots, BEFORE(i))),
            frame.deeper_gap,
            frame.deeper_gap
          )
          frame.inside += child_result === UNDEFINED ? STR_NULL : child_result

          frame.pending_after_value = slots_of(frame.slots, AFTER_VALUE(i))
          frame.comments = slots_of(frame.slots, AFTER(i))
          frame.index ++
        } else {
          const key = frame.current_key

          if (child_result !== UNDEFINED) {
            if (!frame.first) {
              frame.inside += process_comments(
                frame.pending_after_value,
                frame.deeper_gap
              ) + COMMA
            }

            frame.first = false

            frame.inside += process_place(
              frame.comments.concat(slots_of(frame.slots, BEFORE(key))),
              frame.deeper_gap,
              frame.deeper_gap
            )

            const after_colon = render_comments(
              slots_of(frame.slots, AFTER_COLON(key)),
              frame.deeper_gap,
              false,
              false
            )
            const colon_sep = after_colon.line_breaks > 0
              ? repeat_line_breaks(after_colon.line_breaks, frame.deeper_gap)
              : SPACE

            frame.inside += quote(key)
              + process_comments(slots_of(frame.slots, AFTER_PROP(key)), frame.deeper_gap)
              + COLON
              + after_colon.text
              + colon_sep
              + child_result

            frame.pending_after_value = slots_of(frame.slots, AFTER_VALUE(key))
            frame.comments = slots_of(frame.slots, AFTER(key))
          }

          frame.key_index ++
        }
      }

      if (frame.kind === FRAME_ARRAY) {
        if (frame.index < frame.length) {
          const resolved = this.resolve(String(frame.index), frame.container)
          if (resolved.done) {
            child_result = resolved.result
            has_child = true
          } else {
            frames.push(this.create_frame(resolved.container, frame.deeper_gap))
          }
          continue
        }

        const tail = frame.pending_after_value.concat(
          frame.comments,
          slots_of(frame.slots, PREFIX_AFTER)
        )
        const serialized = BRACKET_OPEN
          + (
            frame.length || tail.length
              ? frame.inside + process_place(tail, frame.deeper_gap, frame.gap)
              : EMPTY
          )
          + BRACKET_CLOSE

        this.ancestors.delete(frame.container)
        frames.pop()
        child_result = serialized
        has_child = true
      } else {
        if (frame.key_index < frame.keys.length) {
          const key = frame.keys[frame.key_index]
          frame.current_key = key
          const resolved = this.resolve(key, frame.container)
          if (resolved.done) {
            child_result = resolved.result
            has_child = true
          } else {
            frames.push(this.create_frame(resolved.container, frame.deeper_gap))
          }
          continue
        }

        const tail = frame.pending_after_value.concat(
          frame.comments,
          slots_of(frame.slots, PREFIX_AFTER)
        )
        const serialized = CURLY_BRACKET_OPEN
          + (
            frame.first && !tail.length
              ? EMPTY
              : frame.inside + process_place(tail, frame.deeper_gap, frame.gap)
          )
          + CURLY_BRACKET_CLOSE

        this.ancestors.delete(frame.container)
        frames.pop()
        child_result = serialized
        has_child = true
      }
    }

    return child_result
  }
}

/**
 * Converts a JavaScript value to a JavaScript Object Notation (JSON) string
 * with comments preserved.
 *
 * @param {*} value A JavaScript value, usually an object or array, to be
 *   converted.
 * @param {function|Array|null} [replacer] A function that transforms the
 *   results or an array of strings and numbers that acts as an approved list
 *   for selecting the object properties that will be stringified.
 * @param {string|number} [space] Adds indentation, white space, and line
 *   break characters to the return-value JSON text to make it easier to read.
 * @returns {string|undefined} A JSON string representing the given value with
 *   comments preserved, or `undefined` if the value is not serializable.
 *
 * @example
 * const obj = parse('{\n  "a": 1 // comment\n}')
 * stringify(obj, null, 2)
 * // Returns: '{\n  "a": 1 // comment\n}'
 *
 * @example
 * // With replacer function
 * stringify(obj, (key, value) => typeof value === 'number' ? value * 2 : value)
 *
 * @example
 * // With replacer array
 * stringify(obj, ['a', 'b']) // Only include 'a' and 'b' properties
 */
module.exports = (value, replacer, space) => {
  const indent = get_indent(space)

  if (!indent) {
    return JSON.stringify(value, replacer)
  }

  const str = new Stringifier(replacer, indent).run(value)

  if (str === UNDEFINED) {
    return UNDEFINED
  }

  if (!is_object(value)) {
    return str
  }

  const root_slots = read_comment_slots(value)
  if (!root_slots) {
    return str
  }

  const before_all = process_comments(
    slots_of(root_slots, PREFIX_BEFORE_ALL),
    EMPTY,
    true,
    true
  ).trimStart()

  const after_all = render_comments(
    slots_of(root_slots, PREFIX_AFTER_ALL),
    EMPTY,
    false,
    false
  ).text

  return before_all + str + after_all
}
