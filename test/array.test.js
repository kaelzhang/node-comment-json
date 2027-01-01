// eslint-disable-next-line import/no-unresolved
const {default: test} = require('ava')
const {
  parse, stringify, assign, CommentArray
} = require('..')

const st = o => stringify(o, null, 2)

const a1 = `[
  // 0
  0,
  // 1
  1,
  // 2
  2
]`

const a2 = `[
  // 1
  1,
  // 2
  2
]`

const a3 = `[
  // 0
  0
]`

const texpect = (
  t,
  // cleaned parsed
  ret,
  // stringified value from parsed
  str,
  // parsed value
  r,
  // real return value
  rr
) => {
  if (typeof ret === 'object' && ret !== null) {
    t.deepEqual(r, ret)
  } else {
    t.is(r, ret)
  }

  if (typeof rr === 'string') {
    t.is(rr, str)
  } else {
    t.is(st(rr), str)
  }
}

const slice = (ret, str) =>
  (t, r, _, __, rr) => texpect(t, ret, str, r, rr)

const unshift = (ret, str) =>
  (t, r, s) => texpect(t, ret, str, r, s)

const CASES = [
  [
    // title
    'splice(0, 1)',
    // input array
    a1,
    // run
    array => array.splice(0, 1),
    // expect function or expected value of the result array
    [0],
    // expected stringified string
    a2
  ],
  [
    'splice(0)',
    a1,
    array => array.splice(0),
    [0, 1, 2],
    '[]'
  ],
  [
    'splice(- 3, 1)',
    a1,
    array => array.splice(- 3, 1),
    [0],
    a2
  ],
  [
    '#16: splice(1, 0, 3)',
    a1,
    array => array.splice(1, 0, 3),
    [],
    `[
  // 0
  0,
  3,
  // 1
  1,
  // 2
  2
]`
  ],
  [
    'invalid: splice(0, undefined)',
    a1,
    array => array.splice(0, undefined),
    [],
    a1
  ],
  [
    'slice(0)',
    a1,
    array => array.slice(0),
    [0, 1, 2],
    a1
  ],
  [
    'slice(-1)',
    a1,
    array => array.slice(- 1),
    slice(
      // cleaned object after parsed and sliced
      [2],
      // parse, slice and then stringify
      `[
  // 2
  2
]`)
  ],
  [
    'slice(3)',
    a1,
    array => array.slice(3),
    slice([], '[]')
  ],
  [
    'slice(undefined, undefined)',
    a1,
    array => array.slice(),
    slice([0, 1, 2], a1)
  ],
  [
    'slice(0, - 2)',
    a1,
    array => array.slice(0, - 2),
    slice([0], a3)
  ],
  [
    'slice(0, 1)',
    a1,
    array => array.slice(0, 1),
    slice([0], a3)
  ],
  [
    'slice(0, 1), no mess',
    `[
  // 0
  0,
  1 // 1
]`,
    array => array.slice(0, 1),
    slice([0], `[
  // 0
  0
]`)
  ],
  [
    'unshift()',
    a1,
    array => array.unshift(),
    unshift(3, a1)
  ],
  [
    'unshift(- 1)',
    a1,
    array => array.unshift(- 1),
    unshift(4, `[
  -1,
  // 0
  0,
  // 1
  1,
  // 2
  2
]`)
  ],
  [
    'shift',
    a1,
    array => array.shift(),
    unshift(0, `[
  // 1
  1,
  // 2
  2
]`)
  ],
  [
    'shift, no mess',
    `[
  // 0
  0,
  1 /* 1 */,
  2 // 2
]`,
    array => array.shift(),
    unshift(0, `[
  1 /* 1 */,
  2 // 2
]`)
  ],
  [
    'reverse',
    a1,
    array => array.reverse(),
    unshift([2, 1, 0], `[
  // 2
  2,
  // 1
  1,
  // 0
  0
]`)
  ],
  [
    'reverse, no mess',
    `[
  0, // 0
  // 1
  1,
  // 2
  2
]`,
    array => array.reverse(),
    unshift([2, 1, 0], `[
  // 2
  2,
  // 1
  1,
  0 // 0
]`)
  ],
  [
    'pop',
    a1,
    array => array.pop(),
    unshift(2, `[
  // 0
  0,
  // 1
  1
]`)
  ],
  [
    'sort, default lex sort',
    `[
  // before c
  "c",
  "a", // after a
  "b" /* after b value */,
  "d"
]`,
    array => array.sort(),
    unshift(['a', 'b', 'c', 'd'], `[
  "a", // after a
  "b" /* after b value */,
  // before c
  "c",
  "d"
]`)
  ],
  [
    'sort, with `compareFunction`',
    `[
  // before c
  "c",
  "a", // after a
  "b" /* after b value */,
  // before d
  "d"
]`,
    array => {
      array.sort(
        (a, b) => a > b
          ? - 1
          : 1
      )
      return array
    },
    unshift(['d', 'c', 'b', 'a'], `[
  // before d
  "d",
  // before c
  "c",
  "b" /* after b value */,
  "a" // after a
]`)
  ],
]

CASES.forEach(([d, a, run, e, s]) => {
  test(d, t => {
    const parsed = parse(a)
    const ret = run(parsed)

    const expect = typeof e === 'function'
      ? e
      : (tt, r, str) => {
        tt.deepEqual(r, e)
        tt.is(str, s)
      }

    expect(
      t,
      // Cleaned return value
      Array.isArray(ret)
        // clean ret
        ? [...ret]
        : ret,
      // Stringified
      st(parsed),
      parsed,
      ret
    )
  })
})

test('assign', t => {
  const str = `{
  // a
  "a": 1,
  // b
  "b": 2
}`

  const parsed = parse(str)

  t.is(st(assign({}, parsed)), str)
  t.is(st(assign({})), '{}')

  t.is(st(assign({}, parsed, ['a', 'c'])), `{
  // a
  "a": 1
}`)

  t.throws(() => assign({}, parsed, false), {
    message: /keys/
  })
  t.throws(() => assign(), {
    message: /convert/
  })
})

test('concat', t => {
  const parsed1 = parse(`[
  // foo
  "foo"
]`)

  const parsed2 = parse(`[
  // bar
  "bar",
  // baz,
  "baz"
]`)

  const concated = parsed1.concat(
    parsed2,
    'qux'
  )

  t.is(stringify(concated, null, 2), `[
  // foo
  "foo",
  // bar
  "bar",
  // baz,
  "baz",
  "qux"
]`)

  t.is(stringify(new CommentArray().concat()), '[]')
})

test('CommentArray.splice edge cases: in-place replace, zombies, return comments, clamped args', t => {
  // offset === 0 (in-place replacement) must not wipe following comments
  const s1 = parse('[\n  // 0\n  0,\n  // 1\n  1,\n  // 2\n  2\n]')
  const removed = s1.splice(0, 1, 99)
  t.is(stringify(s1, null, 2), '[\n  99,\n  // 1\n  1,\n  // 2\n  2\n]')
  t.is(stringify(removed, null, 2), '[\n  // 0\n  0\n]')

  // Truncation must clear deleted comments so push() does not resurrect them
  const s2 = parse('[\n  // 0\n  0,\n  // 1\n  1,\n  // 2\n  2\n]')
  s2.splice(1)
  s2.push(99)
  t.is(stringify(s2, null, 2), '[\n  // 0\n  0,\n  99\n]')

  // Deleting an annotated item before an unannotated item must not leak comment
  const s3 = parse('[\n  // 0\n  "a",\n  "b",\n  // 2\n  "c"\n]')
  s3.splice(0, 1)
  t.is(stringify(s3, null, 2), '[\n  "b",\n  // 2\n  "c"\n]')

  // Clamped / non-integer / negative / undefined arguments
  const a4 = parse('[\n  // 0\n  0,\n  // 1\n  1\n]')
  a4.splice(0, undefined, 'x')
  t.is(stringify(a4, null, 2), '[\n  "x",\n  // 0\n  0,\n  // 1\n  1\n]')

  const a5 = parse('[\n  // 0\n  0,\n  // 1\n  1\n]')
  a5.splice(1, - 5, 'y')
  t.is(stringify(a5, null, 2), '[\n  // 0\n  0,\n  "y",\n  // 1\n  1\n]')

  const a6 = parse('[\n  // 0\n  0,\n  // 1\n  1\n]')
  a6.splice(- 100, 1)
  t.is(stringify(a6, null, 2), '[\n  // 1\n  1\n]')
})

test('CommentArray.slice edge cases: Infinity, negative overflow, NaN, string args', t => {
  const arr = parse('[\n  // 0\n  0,\n  // 1\n  1\n]')
  const expected = '[\n  // 0\n  0,\n  // 1\n  1\n]'

  t.is(stringify(arr.slice(0, Infinity), null, 2), expected)
  t.is(stringify(arr.slice(- 100), null, 2), expected)
  t.is(stringify(arr.slice(NaN), null, 2), expected)
  t.is(stringify(arr.slice('0', '2'), null, 2), expected)
})

test('CommentArray.concat edge cases: zero-arg clone and Symbol.isConcatSpreadable', t => {
  const arr = parse('[\n  // 0\n  0,\n  // 1\n  1\n]')
  t.is(stringify(arr.concat(), null, 2), '[\n  // 0\n  0,\n  // 1\n  1\n]')

  const nonSpreadable = parse('[\n  // inner\n  2\n]')
  nonSpreadable[Symbol.isConcatSpreadable] = false
  const tail = parse('[\n  // tail\n  3\n]')
  const combined = arr.concat(nonSpreadable, tail)
  t.is(
    stringify(combined, null, 2),
    '[\n  // 0\n  0,\n  // 1\n  1,\n  [\n    // inner\n    2\n  ],\n  // tail\n  3\n]'
  )

  // Self non-spreadable and custom spreadable with negative length
  const selfNonSpreadable = parse('[\n  // s0\n  1,\n  // s1\n  2\n]')
  selfNonSpreadable[Symbol.isConcatSpreadable] = false
  const c1 = selfNonSpreadable.concat(parse('[\n  // t0\n  3\n]'))
  t.is(
    stringify(c1, null, 2),
    '[\n  [\n    // s0\n    1,\n    // s1\n    2\n  ],\n  // t0\n  3\n]'
  )

  const c2 = parse('[\n  // a\n  1\n]').concat(
    {[Symbol.isConcatSpreadable]: true, length: - 1},
    parse('[\n  // b\n  2\n]')
  )
  t.is(stringify(c2, null, 2), '[\n  // a\n  1,\n  // b\n  2\n]')
})

test('CommentArray.sort: reentrancy, undefined ordering, sparse holes, invalid compareFn', t => {
  t.throws(() => new CommentArray(3, 1, 2).sort(123), {instanceOf: TypeError})

  const withUndef = new CommentArray(undefined, 'z', 'a')
  withUndef.sort()
  t.deepEqual(Array.from(withUndef), ['a', 'z', undefined])

  // Sparse hole stays at the end
  const sparse = new CommentArray(3)
  sparse[0] = 'b'
  sparse[2] = 'a'
  sparse.sort()
  t.is(sparse[0], 'a')
  t.is(sparse[1], 'b')
  t.false(2 in sparse)

  // Reentrant sort inside compareFn must not corrupt outer comment mapping
  const a = parse('[\n  // a0\n  3,\n  // a1\n  1,\n  // a2\n  2\n]')
  const b = parse('[\n  // b0\n  2,\n  // b1\n  1\n]')
  a.sort((x, y) => {
    b.sort((u, v) => u - v)
    return x - y
  })
  t.is(stringify(a, null, 2), '[\n  // a1\n  1,\n  // a2\n  2,\n  // a0\n  3\n]')
  t.is(stringify(b, null, 2), '[\n  // b1\n  1,\n  // b0\n  2\n]')
})

test('CommentArray preserves raw string literals across reverse and splice', t => {
  const arr = parse('[\n  "\\u00A0",\n  "plain"\n]')
  arr.reverse()
  t.is(stringify(arr, null, 2), '[\n  "plain",\n  "\\u00A0"\n]')

  // No-arg splice is a no-op
  t.deepEqual(Array.from(arr.splice()), [])

  // splice with raw string literals before, inside, and after deleted range
  const arr2 = parse('[\n  "\\u0061",\n  "\\u0062",\n  "\\u0063"\n]')
  const removed = arr2.splice(1, 1)
  t.is(stringify(removed, null, 2), '[\n  "\\u0062"\n]')
  t.is(stringify(arr2, null, 2), '[\n  "\\u0061",\n  "\\u0063"\n]')

  // pop and shift with raw string literals
  const arr3 = parse('[\n  "\\u0061",\n  "\\u0062"\n]')
  arr3.pop()
  t.is(stringify(arr3, null, 2), '[\n  "\\u0061"\n]')

  const arr4 = parse('[\n  "\\u0061",\n  "\\u0062"\n]')
  arr4.shift()
  t.is(stringify(arr4, null, 2), '[\n  "\\u0062"\n]')
})

test('CommentArray metadata edge cases: non-indexed symbols, -Infinity slice, equal/short sort', t => {
  const {set_raw_string_literal} = require('../src/common')

  const arr = parse('[\n  // 0\n  "a",\n  // 1\n  "a"\n]')
  arr[Symbol('local')] = 1
  arr[Symbol.for('before')] = [{type: 'LineComment', value: ' top', inline: false}]
  arr[Symbol.for('unknown:0')] = []
  arr[Symbol.for('before:notanint')] = []
  arr[Symbol.for('before:99')] = 'non-array'
  arr[Symbol.for('after:0')] = 'non-array'
  set_raw_string_literal(arr, 'nonint', '"x"')

  // slice with -Infinity and partial range (exercises non-array comment value & out-of-range skip)
  const s1 = arr.slice(- Infinity)
  t.is(s1.length, 2)
  const s2 = arr.slice(0, 1)
  t.is(s2.length, 1)

  // reverse & sort preserve out-of-bounds indexed symbols cleanly
  arr.reverse()
  arr.sort()
  t.is(arr[Symbol.for('before:99')], 'non-array')

  // sort on length <= 1
  const single = new CommentArray(1)
  t.is(single.sort(), single)
  const empty = new CommentArray()
  t.is(empty.sort(), empty)
})
