const PREFIX_BEFORE = 'before'
const PREFIX_AFTER_PROP = 'after-prop'
const PREFIX_AFTER_COLON = 'after-colon'
const PREFIX_AFTER_VALUE = 'after-value'
const PREFIX_AFTER = 'after'

const PREFIX_BEFORE_ALL = 'before-all'
const PREFIX_AFTER_ALL = 'after-all'

const BRACKET_OPEN = '['
const BRACKET_CLOSE = ']'
const CURLY_BRACKET_OPEN = '{'
const CURLY_BRACKET_CLOSE = '}'
const COMMA = ','
const EMPTY = ''

const PROP_SYMBOL_PREFIXES = [
  PREFIX_BEFORE,
  PREFIX_AFTER_PROP,
  PREFIX_AFTER_COLON,
  PREFIX_AFTER_VALUE,
  PREFIX_AFTER
]

const NON_PROP_SYMBOL_PREFIXES = [
  PREFIX_BEFORE,
  PREFIX_AFTER,
  PREFIX_BEFORE_ALL,
  PREFIX_AFTER_ALL
]

const NON_PROP_SYMBOL_KEYS = NON_PROP_SYMBOL_PREFIXES.map(Symbol.for)

const COLON = ':'
const UNDEFINED = undefined
const PROTO = '__proto__'

const RAW_STRING_LITERALS = new WeakMap()
const TOP_LEVEL_RAW_KEY = Symbol('top-level-raw')

const is_string = subject => typeof subject === 'string'
const is_number = subject => typeof subject === 'number'
/**
 * @param {unknown} v
 * @returns {v is NonNullable<object>}
 */
const is_object = v => typeof v === 'object' && v !== null

const normalize_key = key => {
  if (key === TOP_LEVEL_RAW_KEY) {
    return TOP_LEVEL_RAW_KEY
  }

  return is_string(key) || is_number(key)
    ? String(key)
    : null
}

const set_raw_string_literal = (host, key, raw) => {
  if (!is_object(host) || !is_string(raw)) {
    return
  }

  const normalized = normalize_key(key)
  if (normalized === null) {
    return
  }

  let map = RAW_STRING_LITERALS.get(host)
  if (!map) {
    map = new Map()
    RAW_STRING_LITERALS.set(host, map)
  }

  map.set(normalized, raw)
}

const get_raw_string_literal = (host, key) => {
  if (!is_object(host)) {
    return
  }

  const normalized = normalize_key(key)
  if (normalized === null) {
    return
  }

  const map = RAW_STRING_LITERALS.get(host)
  return map
    ? map.get(normalized)
    : undefined
}

const delete_raw_string_literal = (host, key) => {
  if (!is_object(host)) {
    return
  }

  const normalized = normalize_key(key)
  if (normalized === null) {
    return
  }

  const map = RAW_STRING_LITERALS.get(host)
  if (map) {
    map.delete(normalized)
  }
}

const copy_raw_string_literal = (target, source, target_key, source_key) => {
  const raw = get_raw_string_literal(source, source_key)
  if (is_string(raw)) {
    set_raw_string_literal(target, target_key, raw)
  } else {
    delete_raw_string_literal(target, target_key)
  }
}

const get_raw_string_literal_map = host => is_object(host)
  ? RAW_STRING_LITERALS.get(host) || null
  : null

const symbol = (prefix, key) => Symbol.for(prefix + COLON + key)
const symbol_checked = (prefix, key) => {
  if (key !== UNDEFINED) {
    if (!is_string(key) && !is_number(key)) {
      throw new RangeError(
        `Unsupported comment position ${prefix} with key ${String(key)}`
      )
    }

    if (PROP_SYMBOL_PREFIXES.includes(prefix)) {
      return symbol(prefix, key)
    }

    throw new RangeError(
      `Unsupported comment position ${prefix} with key ${String(key)}`
    )
  }

  if (NON_PROP_SYMBOL_PREFIXES.includes(prefix)) {
    return Symbol.for(prefix)
  }

  throw new RangeError(`Unsupported comment position ${prefix}`)
}

const define = (target, key, value) => Object.defineProperty(target, key, {
  value,
  writable: true,
  configurable: true
})

const set_property = (target, key, value) => {
  if (key === PROTO) {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true
    })
    return
  }

  target[key] = value
}

// Read all own global-symbol slots on `host` in a single pass without calling
// `Symbol.for()` for absent keys (prevents unbounded global symbol table growth
// and ignores inherited prototype symbols).
const read_comment_slots = host => {
  if (!is_object(host)) {
    return null
  }

  const symbols = Object.getOwnPropertySymbols(host)
  if (!symbols.length) {
    return null
  }

  let map = null
  for (const sym of symbols) {
    const key = Symbol.keyFor(sym)
    if (is_string(key)) {
      if (!map) {
        map = new Map()
      }
      map.set(key, host[sym])
    }
  }

  return map
}

const clone_comments = comments => Array.isArray(comments)
  ? comments.slice()
  : comments

const copy_comments_by_kind = (
  target, source, target_key, source_key, prefix, remove_source
) => {
  const source_prop = symbol(prefix, source_key)
  if (!Object.hasOwn(source, source_prop)) {
    return
  }

  const target_prop = target_key === source_key
    ? source_prop
    : symbol(prefix, target_key)

  const comments = remove_source
    ? source[source_prop]
    : clone_comments(source[source_prop])

  define(target, target_prop, comments)

  if (remove_source && (target !== source || target_prop !== source_prop)) {
    delete source[source_prop]
  }
}

const copy_comments = (
  target, source, target_key, source_key, remove_source
) => {
  const slots = read_comment_slots(source)
  if (!slots) {
    return
  }

  PROP_SYMBOL_PREFIXES.forEach(prefix => {
    const slot_name = prefix + COLON + source_key
    if (!slots.has(slot_name)) {
      return
    }

    copy_comments_by_kind(
      target, source, target_key, source_key, prefix, remove_source
    )
  })
}

const delete_prop_comments = (target, key) => {
  const slots = read_comment_slots(target)
  if (!slots) {
    return
  }

  PROP_SYMBOL_PREFIXES.forEach(prefix => {
    const slot_name = prefix + COLON + key
    if (slots.has(slot_name)) {
      delete target[Symbol.for(slot_name)]
    }
  })
}

const assign_non_prop_comments = (target, source) => {
  NON_PROP_SYMBOL_KEYS.forEach(key => {
    if (!Object.hasOwn(source, key)) {
      return
    }

    const comments = source[key]
    if (comments) {
      define(target, key, clone_comments(comments))
    }
  })
}

// Assign keys, comments, and raw string literals
const assign = (target, source, keys) => {
  keys.forEach(key => {
    if (typeof key !== 'string' && typeof key !== 'number') {
      return
    }

    if (!Object.hasOwn(source, key)) {
      return
    }

    set_property(target, key, source[key])
    copy_comments(target, source, key, key)
    copy_raw_string_literal(target, source, key, key)
  })

  return target
}

const is_comment_symbol = subject => {
  const key = Symbol.keyFor(subject)
  return is_string(key)
    && (
      NON_PROP_SYMBOL_PREFIXES.includes(key)
      || PROP_SYMBOL_PREFIXES.some(prefix => key.indexOf(prefix + COLON) === 0)
    )
}

const remove_blank_line_tokens = comments => {
  let write = 0
  let removed = false

  comments.forEach(comment => {
    if (comment && comment.type === 'BlankLine') {
      removed = true
      return
    }

    comments[write ++] = comment
  })

  comments.length = write

  return removed
}

const remove_blank_lines_from_prop = (target, prop) => {
  if (!Object.hasOwn(target, prop)) {
    return
  }

  const comments = target[prop]
  if (!Array.isArray(comments) || !remove_blank_line_tokens(comments)) {
    return
  }

  if (!comments.length) {
    delete target[prop]
  }
}

// Iterative + cycle-safe blank-line removal
const remove_blank_lines_deep = root => {
  const seen = new WeakSet()
  const stack = [root]

  while (stack.length) {
    const target = stack.pop()
    if (seen.has(target)) {
      continue
    }
    seen.add(target)

    Object.getOwnPropertySymbols(target).forEach(prop => {
      if (is_comment_symbol(prop)) {
        remove_blank_lines_from_prop(target, prop)
      }
    })

    Object.keys(target).forEach(key => {
      const value = target[key]
      if (is_object(value) && !seen.has(value)) {
        stack.push(value)
      }
    })
  }
}

const is_raw_json = typeof JSON.isRawJSON === 'function'
  // For backward compatibility,
  // since JSON.isRawJSON is not supported in node < 21
  ? JSON.isRawJSON
  // istanbul ignore next
  : () => false

module.exports = {
  PROP_SYMBOL_PREFIXES,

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
  EMPTY,

  UNDEFINED,
  TOP_LEVEL_RAW_KEY,

  symbol,
  define,
  set_property,
  read_comment_slots,
  copy_comments,
  delete_prop_comments,
  assign_non_prop_comments,

  is_string,
  is_number,
  is_object,

  is_raw_json,
  set_raw_string_literal,
  get_raw_string_literal,
  delete_raw_string_literal,
  copy_raw_string_literal,
  get_raw_string_literal_map,

  /**
   * Assign properties and comments from source to target object.
   *
   * @param {Object} target The target object to assign properties and comments
   *   to.
   * @param {Object} [source] The source object to copy properties and comments
   *   from.
   * @param {Array<string|number>} [keys] Optional array of keys to assign. If
   *   not provided, all keys and non-property comments are assigned. If empty
   *   array, only non-property comments are assigned.
   * @returns {Object} The target object with assigned properties and comments.
   *
   * @throws {TypeError} If target is not an object or keys is not array or
   *   undefined.
   *
   * @example
   * const source = parse('{\n  "a": 1, // comment a\n  "b": 2 // comment b\n}')
   * const target = {}
   *
   * // Copy all properties and comments
   * assign(target, source)
   *
   * // Copy only specific properties and their comments
   * assign(target, source, ['a'])
   *
   * // Copy only non-property comments
   * assign(target, source, [])
   */
  assign (target, source, keys) {
    if (!is_object(target)) {
      throw new TypeError('Cannot convert undefined or null to object')
    }

    if (!is_object(source)) {
      return target
    }

    if (keys === UNDEFINED) {
      // Copy all comments from source to target, including:
      // - non-property comments
      // - property comments

      keys = Object.keys(source)
      // We assign non-property comments
      // if argument `keys` is not specified
      assign_non_prop_comments(target, source)
    } else if (!Array.isArray(keys)) {
      throw new TypeError('keys must be array or undefined')
    } else if (keys.length === 0) {
      // Copy all non-property comments from source to target

      // Or argument `keys` is an empty array
      assign_non_prop_comments(target, source)
    }

    // Copy specified property comments from source to target
    return assign(target, source, keys)
  },

  /**
   * Move comments from one location to another within objects.
   *
   * @param {Object} source The source object containing comments to move.
   * @param {Object|null|undefined} target The target object to move comments
   *   to. Pass `null` or `undefined` to move within `source`.
   * @param {Object} from The source comment location.
   * @param {string} from.where The comment position (e.g., 'before',
   *   'after', 'before-all', etc.).
   * @param {string|number} [from.key] The property key for property-specific
   *   comments. Omit for non-property comments.
   * @param {Object} to The target comment location.
   * @param {string} to.where The comment position (e.g., 'before',
   *   'after', 'before-all', etc.).
   * @param {string|number} [to.key] The property key for property-specific
   *   comments. Omit for non-property comments.
   * @param {boolean} [override=false] Whether to override existing comments at
   *   the target location. If false, comments will be appended.
   *
   * @throws {TypeError} If source is not an object.
   * @throws {RangeError} If where parameter is invalid or incompatible with key.
   *
   * @example
   * const obj = parse('{\n  "a": 1 // comment on a\n}')
   *
   * // Move comment from after 'a' to before 'a'
   * moveComments(obj, obj,
   *   { where: 'after', key: 'a' },
   *   { where: 'before', key: 'a' }
   * )
   */
  moveComments (source, target, {
    where: from_where,
    key: from_key
  }, {
    where: to_where,
    key: to_key
  }, override = false) {
    if (!is_object(source)) {
      throw new TypeError('source must be an object')
    }

    if (target === UNDEFINED || target === null) {
      target = source
    }

    if (!is_object(target)) {
      // No target to move to
      return
    }

    const from_prop = symbol_checked(from_where, from_key)
    const to_prop = symbol_checked(to_where, to_key)

    if (!Object.hasOwn(source, from_prop)) {
      return
    }

    const source_comments = source[from_prop]
    delete source[from_prop]

    if (override || !Object.hasOwn(target, to_prop) || !Array.isArray(target[to_prop])) {
      // Override, or target has no existing comment array
      define(target, to_prop, source_comments)
      return
    }

    target[to_prop].push(...source_comments)
  },

  /**
   * Remove comments from a specific location within an object.
   *
   * @param {Object} target The target object to remove comments from.
   * @param {Object} location The comment location to remove.
   * @param {string} location.where The comment position (e.g., 'before',
   *   'after', 'before-all', etc.).
   * @param {string|number} [location.key] The property key for
   *   property-specific comments. Omit for non-property comments.
   *
   * @throws {TypeError} If target is not an object.
   * @throws {RangeError} If where parameter is invalid or incompatible with key.
   *
   * @example
   * const obj = parse('{\n  "a": 1 // comment on a\n}')
   *
   * // Remove comment after 'a'
   * removeComments(obj, { where: 'after', key: 'a' })
   */
  removeComments (target, {
    where,
    key
  }) {
    if (!is_object(target)) {
      throw new TypeError('target must be an object')
    }

    const prop = symbol_checked(where, key)
    if (!Object.hasOwn(target, prop)) {
      return
    }

    delete target[prop]
  },

  /**
   * Remove blank lines from a specific location or recursively from an object.
   *
   * @param {Object} target The target object to remove blank lines from.
   * @param {Object} [location] The comment location to remove blank lines from.
   * @param {string} location.where The comment position (e.g., 'before',
   *   'after', 'before-all', etc.).
   * @param {string|number} [location.key] The property key for
   *   property-specific comments. Omit for non-property comments.
   *
   * @throws {TypeError} If target is not an object.
   * @throws {RangeError} If where parameter is invalid or incompatible with key.
   */
  removeBlankLines (target, location) {
    if (!is_object(target)) {
      throw new TypeError('target must be an object')
    }

    if (location === UNDEFINED) {
      remove_blank_lines_deep(target)
      return
    }

    const {
      where,
      key
    } = location

    const prop = symbol_checked(where, key)
    remove_blank_lines_from_prop(target, prop)
  }
}
