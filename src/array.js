const {
  PROP_SYMBOL_PREFIXES,
  COLON,
  UNDEFINED,

  symbol,
  define,
  is_object,
  is_string,
  set_raw_string_literal,
  delete_raw_string_literal,
  get_raw_string_literal_map
} = require('./common')

const NON_NEGATIVE_INT = /^(0|[1-9][0-9]*)$/

const to_integer_or_infinity = value => {
  const num = Number(value)
  if (Number.isNaN(num) || num === 0) {
    return 0
  }
  if (!Number.isFinite(num)) {
    return num
  }
  return Math.trunc(num)
}

const to_length = value => {
  const len = to_integer_or_infinity(value)
  if (len <= 0) {
    return 0
  }
  return Math.min(len, Number.MAX_SAFE_INTEGER)
}

const clamp_index = (value, length) => {
  const relative = to_integer_or_infinity(value)
  if (relative === - Infinity) {
    return 0
  }
  if (relative < 0) {
    return Math.max(length + relative, 0)
  }
  return Math.min(relative, length)
}

const is_concat_spreadable = item => {
  if (!is_object(item)) {
    return false
  }

  const spreadable = item[Symbol.isConcatSpreadable]
  if (spreadable !== UNDEFINED) {
    return Boolean(spreadable)
  }

  return Array.isArray(item)
}

// Extract only the indexed comment slots and raw string literals that actually
// exist on `array` (O(present metadata), zero `Symbol.for()` calls for missing
// indexes).
const extract_indexed_metadata = array => {
  const comments = []
  const symbols = Object.getOwnPropertySymbols(array)

  for (const sym of symbols) {
    const key = Symbol.keyFor(sym)
    if (!is_string(key)) {
      continue
    }

    const sep = key.indexOf(COLON)
    if (sep <= 0) {
      continue
    }

    const prefix = key.slice(0, sep)
    if (!PROP_SYMBOL_PREFIXES.includes(prefix)) {
      continue
    }

    const raw_index = key.slice(sep + 1)
    if (!NON_NEGATIVE_INT.test(raw_index)) {
      continue
    }

    comments.push({
      sym,
      prefix,
      index: Number(raw_index),
      value: array[sym]
    })
  }

  const raws = []
  const raw_map = get_raw_string_literal_map(array)
  if (raw_map) {
    raw_map.forEach((raw, key) => {
      if (is_string(key) && NON_NEGATIVE_INT.test(key)) {
        raws.push({
          index: Number(key),
          raw
        })
      }
    })
  }

  return {comments, raws}
}

const copy_range_metadata = (target, source, start, end, offset) => {
  const {comments, raws} = extract_indexed_metadata(source)

  for (const entry of comments) {
    if (entry.index >= start && entry.index < end) {
      define(
        target,
        symbol(entry.prefix, entry.index + offset),
        Array.isArray(entry.value) ? entry.value.slice() : entry.value
      )
    }
  }

  for (const entry of raws) {
    if (entry.index >= start && entry.index < end) {
      set_raw_string_literal(target, entry.index + offset, entry.raw)
    }
  }
}

const remove_index_metadata = (array, target_index) => {
  const {comments, raws} = extract_indexed_metadata(array)

  for (const entry of comments) {
    if (entry.index === target_index) {
      delete array[entry.sym]
    }
  }

  for (const entry of raws) {
    if (entry.index === target_index) {
      delete_raw_string_literal(array, entry.index)
    }
  }
}

const remap_in_place = (array, map_index) => {
  const {comments, raws} = extract_indexed_metadata(array)

  for (const entry of comments) {
    delete array[entry.sym]
  }
  for (const entry of raws) {
    delete_raw_string_literal(array, entry.index)
  }

  for (const entry of comments) {
    const next_index = map_index(entry.index)
    if (next_index >= 0) {
      define(array, symbol(entry.prefix, next_index), entry.value)
    }
  }

  for (const entry of raws) {
    const next_index = map_index(entry.index)
    if (next_index >= 0) {
      set_raw_string_literal(array, next_index, entry.raw)
    }
  }
}

/**
 * An Array subclass that preserves comments and raw string literals when array
 * operations are performed.
 *
 * @extends Array
 */
class CommentArray extends Array {
  /**
   * Changes the contents of an array by removing or replacing existing
   * elements and/or adding new elements in place.
   *
   * @param {...*} args Arguments passed to Array.prototype.splice
   * @returns {CommentArray} A new CommentArray containing the deleted elements
   *   with their comments preserved.
   */
  splice (...args) {
    const {length} = this
    const ret = super.splice(...args)

    if (!args.length) {
      return ret
    }

    const [begin, deleteCount, ...items] = args
    const actual_start = clamp_index(begin, length)

    let actual_delete_count
    if (args.length === 1) {
      actual_delete_count = length - actual_start
    } else {
      const dc = to_integer_or_infinity(deleteCount)
      actual_delete_count = Math.min(Math.max(dc, 0), length - actual_start)
    }

    const delete_end = actual_start + actual_delete_count
    const offset = items.length - actual_delete_count

    // Preserve deleted elements' comments on the returned CommentArray
    if (actual_delete_count > 0) {
      copy_range_metadata(ret, this, actual_start, delete_end, - actual_start)
    }

    // Atomically drop deleted range metadata and shift tail metadata
    const {comments, raws} = extract_indexed_metadata(this)

    for (const entry of comments) {
      if (entry.index >= actual_start) {
        delete this[entry.sym]
      }
    }
    for (const entry of raws) {
      if (entry.index >= actual_start) {
        delete_raw_string_literal(this, entry.index)
      }
    }

    for (const entry of comments) {
      if (entry.index >= delete_end) {
        define(this, symbol(entry.prefix, entry.index + offset), entry.value)
      }
    }
    for (const entry of raws) {
      if (entry.index >= delete_end) {
        set_raw_string_literal(this, entry.index + offset, entry.raw)
      }
    }

    return ret
  }

  /**
   * Returns a shallow copy of a portion of an array into a new CommentArray.
   *
   * @param {...*} args Arguments passed to Array.prototype.slice
   * @returns {CommentArray} A new CommentArray containing the extracted
   *   elements with their comments.
   */
  slice (...args) {
    const {length} = this
    const array = super.slice(...args)
    if (!array.length) {
      return new CommentArray()
    }

    const [begin, before] = args
    const start = begin === UNDEFINED
      ? 0
      : clamp_index(begin, length)
    const end = before === UNDEFINED
      ? length
      : clamp_index(before, length)

    if (end > start) {
      copy_range_metadata(array, this, start, end, - start)
    }

    return array
  }

  unshift (...items) {
    const ret = super.unshift(...items)
    const {length: items_length} = items

    if (items_length > 0) {
      remap_in_place(this, index => index + items_length)
    }

    return ret
  }

  shift () {
    const ret = super.shift()
    remap_in_place(this, index => index === 0 ? - 1 : index - 1)
    return ret
  }

  reverse () {
    const {length} = this
    super.reverse()
    remap_in_place(this, index => index < length ? length - index - 1 : index)
    return this
  }

  pop () {
    const ret = super.pop()
    remove_index_metadata(this, this.length)
    return ret
  }

  concat (...items) {
    const ret = super.concat(...items)
    const self_spreadable = is_concat_spreadable(this)
    let length = self_spreadable ? to_length(this.length) : 1

    if (self_spreadable) {
      copy_range_metadata(ret, this, 0, length, 0)
    }

    items.forEach(item => {
      const prev = length
      const spreadable = is_concat_spreadable(item)
      const item_length = spreadable ? to_length(item.length) : 1
      length += item_length

      if (!spreadable || !(item instanceof CommentArray)) {
        return
      }

      copy_range_metadata(ret, item, 0, item_length, prev)
    })

    return ret
  }

  sort (compare_fn) {
    if (compare_fn !== UNDEFINED && typeof compare_fn !== 'function') {
      throw new TypeError('The comparison function must be either a function or undefined')
    }

    const {length} = this
    if (length <= 1) {
      return this
    }

    // Separate defined values, `undefined` values, and sparse holes per
    // ECMA-262 Array.prototype.sort (V8's native sort is stable TimSort and
    // fully reentrant).
    const defined_items = []
    const undefined_indices = []
    const hole_indices = []

    for (let i = 0; i < length; i ++) {
      if (!(i in this)) {
        hole_indices.push(i)
      } else if (this[i] === UNDEFINED) {
        undefined_indices.push(i)
      } else {
        defined_items.push({index: i, value: this[i]})
      }
    }

    if (compare_fn) {
      defined_items.sort((a, b) => compare_fn(a.value, b.value))
    } else {
      defined_items.sort((a, b) => {
        const sa = String(a.value)
        const sb = String(b.value)
        if (sa < sb) {
          return - 1
        }
        if (sa > sb) {
          return 1
        }
        return 0
      })
    }

    const old_to_new = new Map()
    let write = 0

    for (const item of defined_items) {
      this[write] = item.value
      old_to_new.set(item.index, write)
      write ++
    }

    for (const old_index of undefined_indices) {
      this[write] = UNDEFINED
      old_to_new.set(old_index, write)
      write ++
    }

    for (const old_index of hole_indices) {
      delete this[write]
      old_to_new.set(old_index, write)
      write ++
    }

    remap_in_place(this, index => old_to_new.has(index) ? old_to_new.get(index) : index)

    return this
  }
}

module.exports = {
  CommentArray
}
