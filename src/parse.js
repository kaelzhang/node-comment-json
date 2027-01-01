// JSON / JSONC iterative parser with full comment & blank-line preservation

const {
  tokenize,
  tokenize_with_meta,
  preview_code
} = require('./tokenize')

const {
  CommentArray
} = require('./array')

const {
  CommentNull
} = require('./null')

const {
  PREFIX_BEFORE,
  PREFIX_AFTER_PROP,
  PREFIX_AFTER_COLON,
  PREFIX_AFTER_VALUE,
  PREFIX_AFTER,

  PREFIX_BEFORE_ALL,
  PREFIX_AFTER_ALL,

  BRACKET_OPEN,
  BRACKET_CLOSE,
  CURLY_BRACKET_OPEN,
  CURLY_BRACKET_CLOSE,

  COLON,
  COMMA,

  UNDEFINED,
  TOP_LEVEL_RAW_KEY,

  is_object,
  define,
  set_property,
  delete_prop_comments,
  set_raw_string_literal,
  delete_raw_string_literal,
  assign_non_prop_comments
} = require('./common')

const FRAME_OBJECT = 0
const FRAME_ARRAY = 1

const create_blank_line = () => ({
  type: 'BlankLine',
  inline: false
})

const normalize_parse_options = options => {
  if (typeof options === 'boolean') {
    return {
      no_comments: options,
      no_blank_lines: false
    }
  }

  if (!is_object(options)) {
    return {
      no_comments: false,
      no_blank_lines: false
    }
  }

  return {
    no_comments: !!options.no_comments,
    no_blank_lines: !!options.no_blank_lines
  }
}

// Iterative post-order ECMA-262 InternalizeJSONProperty traversal.
// Binds `this` to `holder`, passes string keys (including array indices),
// deletes properties/slots when reviver returns `undefined`, and supplies
// `{source}` context for primitive values.
const internalize = (root_value, root_source, reviver, sources) => {
  const root = {'': root_value}
  if (root_source !== UNDEFINED) {
    const map = new Map()
    map.set('', {source: root_source, value: root_value})
    sources.set(root, map)
  }

  const stack = [{
    holder: root,
    key: '',
    value: UNDEFINED,
    visited: false
  }]

  while (stack.length) {
    const item = stack[stack.length - 1]
    const {holder, key} = item

    if (!item.visited) {
      const value = holder[key]
      item.value = value
      item.visited = true

      if (is_object(value)) {
        if (Array.isArray(value)) {
          for (let i = value.length - 1; i >= 0; i --) {
            stack.push({
              holder: value,
              key: String(i),
              value: UNDEFINED,
              visited: false
            })
          }
        } else {
          const keys = Object.keys(value)
          for (let i = keys.length - 1; i >= 0; i --) {
            stack.push({
              holder: value,
              key: keys[i],
              value: UNDEFINED,
              visited: false
            })
          }
        }

        continue
      }
    }

    stack.pop()

    const {value} = item
    const source_map = sources.get(holder)
    const snap = source_map && source_map.has(key)
      ? source_map.get(key)
      : UNDEFINED
    const context = !is_object(value) && snap && Object.is(value, snap.value)
      ? {source: snap.source}
      : {}

    const revived = reviver.call(holder, key, value, context)

    if (revived === UNDEFINED) {
      if (holder === root) {
        return UNDEFINED
      }

      delete holder[key]
      if (!Array.isArray(holder)) {
        delete_prop_comments(holder, key)
      }
      delete_raw_string_literal(holder, key)
    } else if (holder === root) {
      return revived
    } else {
      set_property(holder, key, revived)
      if (!Object.is(revived, value)) {
        delete_raw_string_literal(holder, key)
      }
    }
  }

  return root['']
}

class Parser {
  constructor (code, reviver, options) {
    const {
      no_comments,
      no_blank_lines
    } = normalize_parse_options(options)

    const {tokens, line_count} = tokenize_with_meta(code)

    this.code = code
    this.source_line_count = line_count
    this.tokens = tokens
    this.reviver = typeof reviver === 'function' ? reviver : null
    this.remove_comments = no_comments
    this.remove_blank_lines = no_blank_lines

    this.index = - 1
    this.last = null
    this.current = null
    this.inline = false

    this.previous_hosts = []
    this.comments_host = null
    this.unassigned_comments = null

    this.previous_props = []
    this.last_prop = UNDEFINED

    // Record raw primitive sources per container for reviver `context.source`
    this.sources = this.reviver ? new WeakMap() : null
    this.top_level_raw_string = UNDEFINED
  }

  record_source (host, key, source, value) {
    if (!this.sources) {
      return
    }

    let map = this.sources.get(host)
    if (!map) {
      map = new Map()
      this.sources.set(host, map)
    }

    if (source !== UNDEFINED) {
      map.set(String(key), {source, value})
    } else {
      map.delete(String(key))
    }
  }

  symbol_for (prefix) {
    return Symbol.for(
      this.last_prop !== UNDEFINED
        ? prefix + COLON + this.last_prop
        : prefix
    )
  }

  unexpected () {
    const error = new SyntaxError(
      `Unexpected token '${this.current.value.slice(0, 1)}', "${preview_code(this.code)}" is not valid JSON`
    )
    Object.assign(error, this.current.loc.start)
    throw error
  }

  unexpected_end () {
    const error = new SyntaxError('Unexpected end of JSON input')
    Object.assign(
      error,
      this.last
        ? this.last.loc.end
        // Empty string
        : {
          line: 1,
          column: 0
        }
    )
    throw error
  }

  next () {
    const new_token = this.tokens[++ this.index]
    this.inline = (
      this.current
      && new_token
      && this.current.loc.end.line === new_token.loc.start.line
    ) || false

    this.last = this.current
    this.current = new_token
  }

  type () {
    if (!this.current) {
      this.unexpected_end()
    }

    return this.current.type === 'Punctuator'
      ? this.current.value
      : this.current.type
  }

  is (t) {
    return this.type() === t
  }

  expect (a) {
    if (!this.is(a)) {
      this.unexpected()
    }
  }

  set_comments_host (new_host) {
    this.previous_hosts.push(this.comments_host)
    this.comments_host = new_host
  }

  restore_comments_host () {
    this.comments_host = this.previous_hosts.pop()
  }

  set_prop (prop, push) {
    if (push) {
      this.previous_props.push(this.last_prop)
    }

    this.last_prop = prop
  }

  restore_prop () {
    this.last_prop = this.previous_props.pop()
  }

  append_blank_lines (comments, from_line, to_line) {
    if (this.remove_blank_lines) {
      return
    }

    let blank_lines = Math.max(0, to_line - from_line - 1)
    while (blank_lines -- > 0) {
      comments.push(create_blank_line())
    }
  }

  assign_after_comments () {
    if (!this.unassigned_comments) {
      return
    }

    const after_comments = []

    for (const comment of this.unassigned_comments) {
      // If the comment is inline, then it is an after-comma comment
      if (comment.inline) {
        after_comments.push(comment)
      // Otherwise, all comments are before:<next-prop> comment
      } else {
        break
      }
    }

    const {length} = after_comments
    if (!length) {
      return
    }

    if (length === this.unassigned_comments.length) {
      // If unassigned_comments are all consumed
      this.unassigned_comments = null
    } else {
      this.unassigned_comments.splice(0, length)
    }

    define(this.comments_host, this.symbol_for(PREFIX_AFTER), after_comments)
  }

  assign_comments (prefix) {
    if (!this.unassigned_comments) {
      return
    }

    const symbol = this.symbol_for(prefix)

    // After a trailing comma, the comments before the closing bracket share
    //   `after:<last>` with the ones after the comma, so they are added to them
    define(
      this.comments_host,
      symbol,
      Object.hasOwn(this.comments_host, symbol)
        ? this.comments_host[symbol].concat(this.unassigned_comments)
        : this.unassigned_comments
    )

    this.unassigned_comments = null
  }

  parse_comments (prefix) {
    const comments = []
    let previous_line = this.last
      ? this.last.loc.end.line
      : 0

    while (
      this.current
      && (
        this.is('LineComment')
        || this.is('BlockComment')
      )
    ) {
      this.append_blank_lines(comments, previous_line, this.current.loc.start.line)

      const comment = {
        ...this.current,
        inline: this.inline
      }
      comments.push(comment)
      previous_line = comment.loc.end.line

      this.next()
    }

    this.append_blank_lines(
      comments,
      previous_line,
      this.current
        ? this.current.loc.start.line
        : this.source_line_count
    )

    if (this.remove_comments) {
      for (let i = comments.length - 1; i >= 0; i --) {
        if (comments[i].type !== 'BlankLine') {
          comments.splice(i, 1)
        }
      }
    }

    if (!comments.length) {
      return
    }

    if (prefix) {
      define(this.comments_host, this.symbol_for(prefix), comments)
      return
    }

    this.unassigned_comments = comments
  }

  // Iterative value parser using an explicit frame stack so arbitrarily deep
  // nesting cannot overflow the JS call stack.
  parse_value () {
    const frames = []

    const start_value = () => {
      const tt = this.type()

      if (tt === CURLY_BRACKET_OPEN) {
        if (this.last_prop !== UNDEFINED) {
          delete_raw_string_literal(this.comments_host, this.last_prop)
        }
        this.next()
        const obj = {}
        this.set_comments_host(obj)
        this.set_prop(UNDEFINED, true)
        this.parse_comments()
        frames.push({
          kind: FRAME_OBJECT,
          container: obj,
          started: false,
          key: UNDEFINED
        })
        return null
      }

      if (tt === BRACKET_OPEN) {
        if (this.last_prop !== UNDEFINED) {
          delete_raw_string_literal(this.comments_host, this.last_prop)
        }
        this.next()
        const array = new CommentArray()
        this.set_comments_host(array)
        this.set_prop(UNDEFINED, true)
        this.parse_comments()
        frames.push({
          kind: FRAME_ARRAY,
          container: array,
          started: false,
          index: 0
        })
        return null
      }

      switch (tt) {
      case 'String':
        if (this.last_prop === UNDEFINED && !frames.length) {
          this.top_level_raw_string = this.current.value
        } else {
          set_raw_string_literal(
            this.comments_host,
            this.last_prop,
            this.current.value
          )
        }
        // falls through
      case 'Boolean':
      case 'Null':
      case 'Numeric': {
        const source = this.current.value
        if (tt !== 'String' && this.last_prop !== UNDEFINED) {
          delete_raw_string_literal(this.comments_host, this.last_prop)
        }
        this.next()
        return {
          value: JSON.parse(source),
          source
        }
      }
      default:
        this.unexpected()
      }
    }

    let completed = start_value()

    while (frames.length) {
      const frame = frames[frames.length - 1]

      if (completed !== null) {
        if (frame.kind === FRAME_OBJECT) {
          set_property(frame.container, frame.key, completed.value)
          this.record_source(frame.container, frame.key, completed.source, completed.value)
        } else {
          frame.container[frame.index] = completed.value
          this.record_source(frame.container, frame.index, completed.source, completed.value)
          frame.index ++
        }

        completed = null
        this.parse_comments()
      }

      if (frame.kind === FRAME_OBJECT) {
        if (this.is(CURLY_BRACKET_CLOSE)) {
          if (frame.started) {
            this.assign_comments(PREFIX_AFTER)
          }

          this.next()
          this.last_prop = UNDEFINED

          if (!frame.started) {
            this.assign_comments(PREFIX_BEFORE)
          }

          this.restore_comments_host()
          this.restore_prop()
          frames.pop()
          completed = {value: frame.container}
          continue
        }

        if (frame.started) {
          this.assign_comments(PREFIX_AFTER_VALUE)
          this.expect(COMMA)
          this.next()
          this.parse_comments()
          this.assign_after_comments()

          if (this.is(CURLY_BRACKET_CLOSE)) {
            continue
          }
        }

        frame.started = true
        this.expect('String')
        const name = JSON.parse(this.current.value)
        frame.key = name

        this.set_prop(name)
        this.assign_comments(PREFIX_BEFORE)

        this.next()
        this.parse_comments(PREFIX_AFTER_PROP)

        this.expect(COLON)

        this.next()
        this.parse_comments(PREFIX_AFTER_COLON)

        completed = start_value()
      } else {
        if (this.is(BRACKET_CLOSE)) {
          if (frame.started) {
            this.assign_comments(PREFIX_AFTER)
          }

          this.next()
          this.last_prop = UNDEFINED

          if (!frame.started) {
            this.assign_comments(PREFIX_BEFORE)
          }

          this.restore_comments_host()
          this.restore_prop()
          frames.pop()
          completed = {value: frame.container}
          continue
        }

        if (frame.started) {
          this.assign_comments(PREFIX_AFTER_VALUE)
          this.expect(COMMA)
          this.next()
          this.parse_comments()
          this.assign_after_comments()

          if (this.is(BRACKET_CLOSE)) {
            continue
          }
        }

        frame.started = true
        this.set_prop(frame.index)
        this.assign_comments(PREFIX_BEFORE)

        completed = start_value()
      }
    }

    return completed
  }

  run () {
    if (!this.tokens.length) {
      this.unexpected_end()
    }

    this.next()
    this.set_comments_host({})

    this.parse_comments(PREFIX_BEFORE_ALL)

    const final = this.parse_value()

    this.parse_comments(PREFIX_AFTER_ALL)

    if (this.current) {
      this.unexpected()
    }

    let result = this.reviver
      ? internalize(final.value, final.source, this.reviver, this.sources)
      : final.value

    if (result === UNDEFINED) {
      this.restore_comments_host()
      return UNDEFINED
    }

    // We should run reviver before the checks below,
    // otherwise the comment info will be lost
    if (!this.remove_comments) {
      if (result === null) {
        result = new CommentNull()
      } else if (
        !is_object(result)
        && typeof result !== 'bigint'
        && typeof result !== 'symbol'
        && typeof result !== 'function'
      ) {
        // 1 -> new Number(1)
        // true -> new Boolean(true)
        // "foo" -> new String("foo")

        // eslint-disable-next-line no-new-object
        result = new Object(result)

        if (
          this.top_level_raw_string !== UNDEFINED
          && typeof result.valueOf() === 'string'
        ) {
          set_raw_string_literal(
            result,
            TOP_LEVEL_RAW_KEY,
            this.top_level_raw_string
          )
        }
      }

      if (is_object(result) && Object.isExtensible(result)) {
        assign_non_prop_comments(result, this.comments_host)
      }
    } else if (
      !this.remove_blank_lines
      && is_object(result)
      && Object.isExtensible(result)
    ) {
      assign_non_prop_comments(result, this.comments_host)
    }

    this.restore_comments_host()

    return result
  }
}

/**
 * Converts a JavaScript Object Notation (JSON) string with comments into an
 * object.
 *
 * @param {string} code A valid JSON string with comments.
 * @param {function} [rev] A function that transforms the results. This function
 *   is called for each member of the object. If a member contains nested
 *   objects, the nested objects are transformed before the parent object is.
 * @param {boolean|object} [options=false] If true, comments won't be
 *   maintained. Alternatively pass `{no_comments, no_blank_lines}`.
 * @returns {*} The JavaScript object corresponding to the given JSON text with
 *   comments preserved as symbol properties.
 */
const parse = (code, rev, options) => new Parser(code, rev, options).run()

module.exports = {
  parse,
  tokenize
}
