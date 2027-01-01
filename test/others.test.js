// eslint-disable-next-line import/no-unresolved
const {default: test} = require('ava')

const {parse, stringify, assign} = require('..')

test('#33: assign: should ignore symbol keys', t => {
  const str = `{
    // a
    "a": 1
  }`

  const parsed = parse(str)

  const obj = {}
  const key = Symbol.for('before:a')

  t.is(Object.hasOwn(parsed, key), true)

  assign(obj, parsed, [key])

  t.is(obj[key])
})

test('#17: has trailing comma and comment after comma', t => {
  const str = `{
  "b": [
    1,
  ],
  "a": 1, // a
}`

  t.is(stringify(parse(str), null, 2), `{
  "b": [
    1
  ],
  "a": 1 // a
}`)
})

test('#17: insert key between a and b', t => {
  const str = `{
  "a": 1, // a
  "b": 2, // b
}`
  const parsed = parse(str)
  const obj = {}
  assign(obj, parsed, ['a'])
  obj.c = 3
  assign(obj, parsed, ['b'])

  t.is(stringify(obj, null, 2), `{
  "a": 1, // a
  "c": 3,
  "b": 2 // b
}`)
})

test('#22: stringify parsed primitive', t => {
  const CASES = [
    ['1 /* comment */', '1'],
    ['// comment\n1', '1'],
    ['true // comment', 'true'],
    ['"1" // comment', '"1"']
  ]

  for (const [str, str2] of CASES) {
    t.is(
      stringify(parse(str), null, 2),
      str,
      `${str} with space`
    )

    t.is(
      stringify(parse(str)),
      str2,
      `${str} with no space`
    )
  }
})

test('#21: comma placement', t => {
  const parsed = parse(`{
  "foo": "bar" // comment
}`
  )

  parsed.bar = 'baz'

  t.is(stringify(parsed, null, 2), `{
  "foo": "bar", // comment
  "bar": "baz"
}`)
})

test('#18', t => {
  const parsed = parse(`{
  // b
  "b": 2,
  // a
  "a": 1
}`
  )

  const sorted = assign({}, parsed, Object.keys(parsed).sort())

  t.is(stringify(sorted, null, 2), `{
  // a
  "a": 1,
  // b
  "b": 2
}`)
})

test('#26: non-property comments', t => {
  const str = `// before all
{
  // a
  "a": 1
}
// after all`

  const parsed = parse(str)

  t.is(
    stringify(
      assign(
        {},
        parsed,
      ),
      null,
      2
    ),
    str,
    'should assign non-property comments if no keys'
  )

  t.is(
    stringify(
      assign(
        {
          a: 1
        },
        parsed,
        []
      ),
      null,
      2
    ),
    `// before all
{
  "a": 1
}
// after all`,
    'should assign non-property comments if keys is an empty array'
  )

  t.is(
    stringify(
      assign(
        {},
        parsed,
        ['a']
      ),
      null,
      2
    ),
    `{
  // a
  "a": 1
}`)
})

test('assign: should keep `__proto__` as a normal property', t => {
  const code = `{
  // comment
  "__proto__": {
    "admin": true
  }
}`
  const parsed = parse(code)
  const target = assign({}, parsed)

  t.is(Object.getPrototypeOf(target), Object.prototype)
  t.deepEqual(Object.keys(target), ['__proto__'])
  t.is(target.admin, undefined)
  t.is(stringify(target, null, 2), code)

  const picked = assign({}, parsed, ['__proto__'])
  t.is(Object.getPrototypeOf(picked), Object.prototype)
  t.deepEqual(Object.keys(picked), ['__proto__'])
  t.is(picked.admin, undefined)
  t.is(stringify(picked, null, 2), code)
})

test('comment helpers support key 0 and empty-string key ""', t => {
  const {moveComments, removeComments, removeBlankLines} = require('..')

  const arr = parse('[\n  // zero\n  0,\n  // one\n  1\n]')
  removeComments(arr, {where: 'before', key: 0})
  t.is(stringify(arr, null, 2), '[\n  0,\n  // one\n  1\n]')

  const arr2 = parse('[\n  0,\n  // one\n  1\n]')
  moveComments(arr2, arr2, {where: 'before', key: 1}, {where: 'before', key: 0})
  t.is(stringify(arr2, null, 2), '[\n  // one\n  0,\n  1\n]')

  const obj = parse('{\n  // empty\n  "": 1\n}')
  removeComments(obj, {where: 'before', key: ''})
  t.is(stringify(obj, null, 2), '{\n  "": 1\n}')

  const arrBlank = parse('[\n\n  0\n]')
  removeBlankLines(arrBlank, {where: 'before', key: 0})
  t.is(stringify(arrBlank, null, 2), '[\n  0\n]')

  // Symbol key throws RangeError (not TypeError from template interpolation)
  t.throws(
    () => removeComments({}, {where: 'before', key: Symbol('x')}),
    {instanceOf: RangeError}
  )
})

test('assign clones comment arrays, copies raw string literals, and ignores inherited symbols', t => {
  const {removeBlankLines} = require('..')
  const src = parse('{\n  // c\n\n  "a": "\\u00A0"\n}')
  const dst = assign({}, src)

  // Mutating dst must not mutate src
  removeBlankLines(dst)
  t.is(stringify(src, null, 2), '{\n  // c\n\n  "a": "\\u00A0"\n}')
  t.is(stringify(dst, null, 2), '{\n  // c\n  "a": "\\u00A0"\n}')

  // Prototype-inherited comments must not leak into assign()
  const parent = parse('// inherited\n{\n  "x": 1\n}')
  const child = Object.create(parent)
  child.y = 2
  t.is(stringify(assign({}, child), null, 2), '{\n  "y": 2\n}')
})

test('removeBlankLines handles circular references without stack overflow', t => {
  const {removeBlankLines} = require('..')
  const obj = parse('{\n  // c\n\n  "a": 1\n}')
  obj.self = obj
  const shared = parse('{\n  // s\n\n  "x": 1\n}')
  obj.left = shared
  obj.right = shared
  t.notThrows(() => removeBlankLines(obj))
  delete obj.self
  delete obj.left
  delete obj.right
  t.is(stringify(obj, null, 2), '{\n  // c\n  "a": 1\n}')
  t.is(stringify(shared, null, 2), '{\n  // s\n  "x": 1\n}')
})

test('assign handles non-array comment slots and falsy non-property slots', t => {
  const src = {a: 1}
  Object.defineProperty(src, Symbol.for('before:a'), {
    value: null,
    writable: true,
    configurable: true
  })
  Object.defineProperty(src, Symbol.for('before-all'), {
    value: null,
    writable: true,
    configurable: true
  })

  const dst = assign({}, src)
  t.is(dst[Symbol.for('before:a')], null)
  t.false(Object.hasOwn(dst, Symbol.for('before-all')))
})

test('moveComments does not treat falsy primitives as source and preserves comments on non-array target slot', t => {
  const {moveComments} = require('..')
  const src = parse('{\n  // c\n  "a": 1\n}')
  moveComments(src, false, {where: 'before', key: 'a'}, {where: 'after', key: 'a'})
  t.true(Object.hasOwn(src, Symbol.for('before:a')))
  t.false(Object.hasOwn(src, Symbol.for('after:a')))

  const dst = {}
  Object.defineProperty(dst, Symbol.for('before:b'), {
    value: undefined,
    writable: true,
    configurable: true
  })
  moveComments(src, dst, {where: 'before', key: 'a'}, {where: 'before', key: 'b'})
  t.is(dst[Symbol.for('before:b')][0].value, ' c')
})
