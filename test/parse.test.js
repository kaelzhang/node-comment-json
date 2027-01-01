// eslint-disable-next-line import/no-unresolved
const {default: test} = require('ava')

const parser = require('..')

const cases = [
  {
    d: '#21: introduce `after:prop` symbol',
    s: `{
  "foo": "bar" /* after value:foo */, // after:foo
  "bar": "baz" // after:baz
}`,
    o: '{"foo":"bar","bar":"baz"}',
    e (t, obj) {
      t.is(obj[Symbol.for('after-value:foo')][0].value, ' after value:foo ')
      t.is(obj[Symbol.for('after:foo')][0].value, ' after:foo')
      t.is(obj[Symbol.for('after:bar')][0].value, ' after:baz')
    }
  },
  {
    d: '#21: introduce `after:prop` symbol: array',
    s: `[
  1 /* after value:0 */, // after:0
  2 // after:1
]`,
    o: '[1,2]',
    e (t, obj) {
      t.is(obj[Symbol.for('after-value:0')][0].value, ' after value:0 ')
      t.is(obj[Symbol.for('after:0')][0].value, ' after:0')
      t.is(obj[Symbol.for('after:1')][0].value, ' after:1')
    }
  },
  {
    d: 'empty object',
    s: `
{
  // comment
}
`,
    o: '{}',
    e (t, obj) {
      t.is(obj[Symbol.for('before')][0].value, ' comment')
    }
  },
  {
    d: 'empty array',
    s: `
[
  // comment
]
`,
    o: '[]',
    e (t, obj) {
      t.is(obj[Symbol.for('before')][0].value, ' comment')
    }
  },
  {
    d: '#17: after-comma comment, with trailing comma',
    s: `//top
{
  "foo": "bar", // after comma foo
  "bar": "baz", // after comma bar
}`,
    o: '{"foo":"bar","bar":"baz"}',
    e (t, obj) {
      t.is(obj.foo, 'bar')
      t.is(obj[Symbol.for('after:foo')][0].value, ' after comma foo')
      t.is(obj[Symbol.for('after:bar')][0].value, ' after comma bar')
    }
  },
  {
    d: '#8: object with trailing comma',
    s: `//top
{
  "foo": "bar",
  // after
}`,
    o: '{"foo":"bar"}',
    e (t, obj) {
      t.is(obj.foo, 'bar')
      t.is(obj[Symbol.for('after:foo')][0].value, ' after')
    }
  },
  {
    d: '#8: array with trailing comma',
    s: `//top
[1,]`,
    o: '[1]',
    e (t, obj) {
      t.is(Number(obj[0]), 1)
      t.is(obj[Symbol.for('before-all')][0].value, 'top')
    }
  },
  {
    d: 'object with comments after and below a trailing comma',
    s: `{
  "foo": "bar", /* after comma */
  // before close
}`,
    o: '{"foo":"bar"}',
    e (t, obj) {
      t.deepEqual(
        obj[Symbol.for('after:foo')].map(({value}) => value),
        [' after comma ', ' before close']
      )
    }
  },
  {
    d: 'array with comments after and below a trailing comma',
    s: `[
  1, /* after comma */
  // before close
]`,
    o: '[1]',
    e (t, obj) {
      t.deepEqual(
        obj[Symbol.for('after:0')].map(({value}) => value),
        [' after comma ', ' before close']
      )
    }
  },
  {
    d: 'comment at the top',
    s: '//top\n{"a":1}',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      t.is(obj[Symbol.for('before-all')][0].value, 'top')
    }
  },
  {
    d: 'multiple comments at the top, both line and block',
    s: '//top\n/*abc*/{"a":1}',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)

      const [c1, c2] = obj[Symbol.for('before-all')]
      t.is(c1.value, 'top')
      t.is(c1.type, 'LineComment')
      t.is(c2.value, 'abc')
      t.is(c2.type, 'BlockComment')
    }
  },
  {
    d: 'comment at the bottom',
    s: '{"a":1}\n//bot',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      const [c] = obj[Symbol.for('after-all')]
      t.is(c.value, 'bot')
    }
  },
  {
    d: 'multiple comments at the bottom, both line and block',
    s: '{"a":1}\n//top\n/*abc*/',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      const [c1, c2] = obj[Symbol.for('after-all')]
      t.is(c1.value, 'top')
      t.is(c2.value, 'abc')
    }
  },
  {
    d: 'comment for properties',
    s: '{//a\n"a":1}',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      const [c] = obj[Symbol.for('before:a')]
      t.is(c.value, 'a')
      t.is(c.inline, true)
    }
  },
  {
    d: 'comment for properties, multiple at the top',
    s: '{//a\n/*b*/"a":1}',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      const [c1, c2] = obj[Symbol.for('before:a')]
      t.is(c1.value, 'a')
      t.is(c1.inline, true)
      t.is(c2.value, 'b')
      t.is(c2.inline, false)
    }
  },
  {
    d: 'comment for properties, both top and right',
    s: '{//a\n"a":1//b\n}',
    o: '{"a":1}',
    e (t, obj) {
      t.is(obj.a, 1)
      const [c] = obj[Symbol.for('after:a')]
      t.is(c.value, 'b')
      t.is(c.inline, true)
    }
  },
  {
    // #8
    d: 'support negative numbers',
    s: '{//a\n"a": -1}',
    o: '{"a": -1}',
    e (t, obj) {
      t.is(obj.a, - 1)
    }
  },
  {
    d: 'inline comment after prop',
    s: `{
"a" /* a */: 1
    }`,
    o: '{"a":1}',
    e (t, obj) {
      const [c] = obj[Symbol.for('after-prop:a')]
      t.is(c.value, ' a ')
      t.is(c.inline, true)
    }
  },
  {
    d: 'inline comment after comma',
    s: `{
      "a": 1, // a
      "b": 2
    }`,
    o: '{"a":1,"b":2}',
    e (t, obj) {
      t.is(obj.a, 1)
      t.is(obj.b, 2)
      const [c] = obj[Symbol.for('after:a')]
      t.is(c.value, ' a')
      t.is(c.inline, true)
    }
  },
  {
    d: 'array',
    s: `{
      "a": /*a*/ [ // b
        //c
        1 /*m*/ , // d
        // e
        2
        // n
      ] /*
g*/ //g2
      //h
      ,
      "b" /*i*/
      // j
        :
        // k
        1
    } // f
    //l`,
    o: `{
      "a": [1, 2],
      "b": 1
    }`,
    e (t, obj) {
      t.is(obj.a[0], 1)
      t.is(obj.a[1], 2)

      const [g, g2, h] = obj[Symbol.for('after-value:a')]

      t.deepEqual(g, {
        type: 'BlockComment',
        value: '\ng',
        inline: true,
        loc: {
          start: {
            line: 8,
            column: 8
          },
          end: {
            line: 9,
            column: 3
          }
        }
      })
      t.deepEqual(g2, {
        type: 'LineComment',
        value: 'g2',
        inline: true,
        loc: {
          start: {
            line: 9,
            column: 4
          },
          end: {
            line: 9,
            column: 8
          }
        }
      })
      t.deepEqual(h, {
        type: 'LineComment',
        value: 'h',
        inline: false,
        loc: {
          start: {
            line: 10,
            column: 6
          },
          end: {
            line: 10,
            column: 9
          }
        },
      })

      const [i, j] = obj[Symbol.for('after-prop:b')]
      t.is(i.value, 'i')
      t.is(i.inline, true)
      t.is(j.value, ' j')

      const [k] = obj[Symbol.for('after-colon:b')]
      t.is(k.value, ' k')

      const [b, c] = obj.a[Symbol.for('before:0')]
      t.is(b.value, ' b')
      t.is(c.value, 'c')

      const [d] = obj.a[Symbol.for('after:0')]
      t.is(d.value, ' d')

      const [e] = obj.a[Symbol.for('before:1')]
      t.is(e.value, ' e')

      const [n] = obj.a[Symbol.for('after:1')]
      t.is(n.value, ' n')

      const [m] = obj.a[Symbol.for('after-value:0')]
      t.is(m.value, 'm')

      const [f, l] = obj[Symbol.for('after-all')]
      t.is(f.value, ' f')
      t.is(f.inline, true)
      t.is(l.value, 'l')
      t.is(l.inline, false)
    }
  },
  {
    d: 'reviver for BigInt',
    s: `{
  // big int
  "a":9007199254740999
}`,
    o: '{"a":9007199254740999}',
    r: (k, v, {source}) => /^[0-9]+$/.test(source) ? BigInt(source) : v,
    e (t, obj) {
      // eslint-disable-next-line
      t.is(obj.a, 9007199254740999n)

      const [comment] = obj[Symbol.for('before:a')]

      t.is(comment.value, ' big int')
      t.is(comment.inline, false)
      t.is(comment.type, 'LineComment')
    }
  }
]

cases.forEach(c => {
  const tt = c.only
    ? test.only
    : test

  // - d: description
  // - r: reviver
  // - s: source
  // - o: equivalent JSON string of s with comments removed
  // - e: the expect function to test the result
  tt(c.d, t => {
    c.e(
      t,
      c.r
        // reviver
        ? parser.parse(c.s, c.r)
        : parser.parse(c.s))
  })

  tt(`${c.d}, removes comments`, t => {
    c.r
      ? t.deepEqual(parser.parse(c.s, c.r, true), parser.parse(c.o, c.r))
      : t.deepEqual(parser.parse(c.s, null, true), parser.parse(c.o))
  })
})

const invalid = [
  ['{', 1, 1, false],
  ['}', 1, 0],
  ['[', 1, 1],
  ['', 1, 0],
  ['{a:1}', 1, 1, false],
  ['{"a":a}', 1, 5],
  ['{"a":undefined}', 1, 5]
]

const removes_position = s => s.replace(/\s+in JSON at position.+$/, '')

// ECMA262 does not define the standard of error messages.
// However, we throw error messages the same as JSON.parse()
invalid.forEach(([i, line, col, test_message = true]) => {
  test(`error message:\`${i}\``, t => {
    let error
    let err

    try {
      parser.parse(i)
    } catch (e) {
      error = e
    }

    try {
      JSON.parse(i)
    } catch (e) {
      err = e
    }

    t.is(!!(err && error), true)

    if (test_message) {
      t.is(error.message, removes_position(err.message))
    }

    if (line !== undefined && col !== undefined) {
      t.is(error.line, line)
      t.is(error.column, col)
    }
  })
})

test('reviver', t => {
  t.is(
    parser.parse('{"p": 5}', (key, value) =>
      typeof value === 'number'
        ? value * 2 // return value * 2 for numbers
        : value     // return everything else unchanged
    ).p,
    10
  )
})

test('special: null', t => {
  const result = parser.parse('// abc\nnull')

  t.true(result instanceof parser.CommentNull)
  t.is(result.valueOf(), null)
  t.is(String(result), 'null')
  t.is(result[Symbol.for('before-all')][0].value, ' abc')
  t.is(JSON.stringify(result), 'null')
  t.is(parser.stringify(result), 'null')
  t.is(parser.stringify(result, null, 2), '// abc\nnull')
  t.is(
    parser.stringify({a: result}, null, 2),
    '{\n  "a": null\n}'
  )

  // with reviver
  const result2 = parser.parse('// abc\nnull', (k, v) => v)
  t.true(result2 instanceof parser.CommentNull)
  t.is(result2[Symbol.for('before-all')][0].value, ' abc')

  // with no_comments: true
  t.is(parser.parse('// abc\nnull', null, true), null)
})

test('special: 1', t => {
  const result = parser.parse(`//abc\n1`)

  t.is(Number(result), 1)
  t.is(result[Symbol.for('before-all')][0].value, 'abc')

  // with reviver
  const result2 = parser.parse(`//abc\n1`, (k, v) => v)

  t.is(Number(result2), 1)
  t.is(result2[Symbol.for('before-all')][0].value, 'abc')
})

test('special: "foo"', t => {
  const result = parser.parse(`//abc\n"foo"`)

  t.is(String(result), 'foo')
  t.is(result[Symbol.for('before-all')][0].value, 'abc')
})

test('special: true', t => {
  const result = parser.parse(`//abc\ntrue`)

  t.true(Boolean(result))
  t.is(result[Symbol.for('before-all')][0].value, 'abc')
})

test('#20: Object.keys', t => {
  const content = `{
  // comment
  "foo": "bar"
}`

  const parsed = parser.parse(content)

  t.deepEqual(Object.keys(parsed), ['foo'])
})

test('parse should emit BlankLine tokens after comments', t => {
  const parsed = parser.parse(`{
  // before a

  "a": 1
}`)

  t.deepEqual(parsed[Symbol.for('before:a')], [
    {
      type: 'LineComment',
      value: ' before a',
      inline: false,
      loc: {
        start: {
          line: 2,
          column: 2
        },
        end: {
          line: 2,
          column: 13
        }
      }
    },
    {
      type: 'BlankLine',
      inline: false
    }
  ])
})

test('parse should emit BlankLine-only slots', t => {
  const parsed = parser.parse(`{
  "a": 1,

  "b": 2
}`)

  t.deepEqual(parsed[Symbol.for('before:b')], [
    {
      type: 'BlankLine',
      inline: false
    }
  ])
})

test('parse(true) should remove comments but keep blank lines', t => {
  const parsed = parser.parse(`{
  // before a

  "a": 1
}`, null, true)

  t.deepEqual(parsed[Symbol.for('before:a')], [
    {
      type: 'BlankLine',
      inline: false
    }
  ])
})

test('parse({ no_comments: true }) should remove comments but keep blank lines', t => {
  const parsed = parser.parse(`{
  // before a

  "a": 1
}`, null, {no_comments: true})

  t.deepEqual(parsed[Symbol.for('before:a')], [
    {
      type: 'BlankLine',
      inline: false
    }
  ])
})

test('parse({ no_blank_lines: true }) should keep comments but remove BlankLine tokens', t => {
  const parsed = parser.parse(`{
  // before a

  "a": 1
}`, null, {no_blank_lines: true})

  t.deepEqual(parsed[Symbol.for('before:a')], [
    {
      type: 'LineComment',
      value: ' before a',
      inline: false,
      loc: {
        start: {
          line: 2,
          column: 2
        },
        end: {
          line: 2,
          column: 13
        }
      }
    }
  ])
})

test('parse({ no_comments: true, no_blank_lines: true }) should remove both', t => {
  const parsed = parser.parse(`{
  // before a

  "a": 1
}`, null, {
    no_comments: true,
    no_blank_lines: true
  })

  t.deepEqual(parsed, {a: 1})
})

for (const code of [
  '{"a":}',
  '{"a":,"b":1}',
  '[,]',
  '[1,,2]',
  '[-]'
]) {
  test(`missing value: ${code}`, t => {
    t.throws(() => JSON.parse(code), {instanceOf: SyntaxError})
    t.throws(() => parser.parse(code), {
      instanceOf: SyntaxError,
      message: /^Unexpected token/
    })
  })
}
test('should keep `__proto__` as a normal property', t => {
  const code = `{
  // comment
  "__proto__": {
    "a": 1
  }
}`
  const parsed = parser.parse(code)

  t.is(Object.getPrototypeOf(parsed), Object.prototype)
  t.deepEqual(Object.keys(parsed), ['__proto__'])
  t.is(parsed.a, undefined)
  t.is(parser.stringify(parsed, null, 2), code)
})

test('should keep `__proto__` with primitive, null, duplicate, nested, and reviver values', t => {
  for (const raw of ['{"__proto__":1}', '{"__proto__":null}']) {
    const parsed = parser.parse(raw)
    const native = JSON.parse(raw)

    t.is(Object.getPrototypeOf(parsed), Object.prototype)
    t.deepEqual(Object.keys(parsed), ['__proto__'])
    t.deepEqual(parsed, native)
    t.is(parser.stringify(parsed), raw)
    t.is(parser.stringify(parsed, null, 2), JSON.stringify(native, null, 2))
  }

  const duplicated = parser.parse('{"__proto__": {"a": 1}, "__proto__": {"b": 2}}')
  t.is(Object.getPrototypeOf(duplicated), Object.prototype)
  t.deepEqual(Object.keys(duplicated), ['__proto__'])
  t.is(duplicated.a, undefined)
  t.is(duplicated.b, undefined)
  t.deepEqual(
    Object.getOwnPropertyDescriptor(duplicated, '__proto__').value,
    {b: 2}
  )

  const nested = parser.parse(
    '{"nested": {"__proto__": {"x": 1}}}',
    (k, v) => k === 'x' ? v + 1 : v
  )
  t.is(Object.getPrototypeOf(nested.nested), Object.prototype)
  t.deepEqual(Object.keys(nested.nested), ['__proto__'])
  t.is(nested.nested.x, undefined)
  t.deepEqual(
    Object.getOwnPropertyDescriptor(nested.nested, '__proto__').value,
    {x: 2}
  )
})

test('parse should accept raw U+2028 and U+2029 inside strings, like JSON.parse', t => {
  const L = '\u2028'
  const P = '\u2029'
  const text = `{
  "title": "Line${L}Separator", // comment
  "quote": "a\\"${P}b",
  "list": [
    "${L}${P}",
    "x"
  ] /* after ${L} */
}`

  const obj = parser.parse(text)
  t.deepEqual(
    JSON.parse(JSON.stringify(obj)),
    JSON.parse(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))
  )
  t.is(obj.title, `Line${L}Separator`)
  t.is(obj[Symbol.for('after:title')][0].value, ' comment')
  t.is(obj[Symbol.for('after:list')][0].value, ` after ${L} `)
  t.is(parser.stringify(obj, null, 2), text)
})

test('tokenize should keep raw U+2028 in strings and accurate locations across edge cases', t => {
  const L = '\u2028'
  const tokens = parser.tokenize(`["${L}${L}", 1]`)

  t.deepEqual(
    tokens.map(({type, value, loc}) => [
      type,
      value,
      loc.start.column,
      loc.end.column
    ]),
    [
      ['Punctuator', '[', 0, 1],
      ['String', `"${L}${L}"`, 1, 5],
      ['Punctuator', ',', 5, 6],
      ['Numeric', '1', 7, 8],
      ['Punctuator', ']', 8, 9]
    ]
  )

  // Adjacent block comments followed by a string containing U+2028
  const adjacent = parser.parse(`/* a *//* b */ "${L}"`)
  t.is(adjacent.valueOf(), L)

  // Multiline block comment starting on the same line after a U+2028 string
  const multiline = parser.tokenize(`"${L}" /* first\nsecond */`)
  t.deepEqual(
    multiline[1].loc,
    {
      start: {
        line: 1,
        column: 4
      },
      end: {
        line: 2,
        column: 9
      }
    }
  )
})

test('reviver follows ECMA-262: this binding, undefined deletion, top-level undefined, non-function', t => {
  // Non-function reviver is ignored like JSON.parse
  t.deepEqual(parser.parse('{"a": 1}', 123), {a: 1})

  // Top-level returning undefined returns undefined (not {})
  t.is(parser.parse('{}', () => undefined), undefined)
  t.is(parser.parse('1', () => undefined), undefined)

  // Property returning undefined deletes the property and its comments
  const filtered = parser.parse(
    '{\n  // drop\n  "a": 1,\n  "b": 2\n}',
    (k, v) => k === 'a' ? undefined : v
  )
  t.false('a' in filtered)
  t.deepEqual(filtered, {b: 2})
  t.is(parser.stringify(filtered, null, 2), '{\n  "b": 2\n}')

  // Array element returning undefined creates a hole without shrinking length
  const arr = parser.parse('[1, 2]', (k, v) => k === '0' ? undefined : v)
  t.is(arr.length, 2)
  t.false(0 in arr)
  t.is(arr[1], 2)

  // `this` is bound to holder (never leaks Parser instance) and array keys are strings
  const seenKeys = []
  const withThis = parser.parse('{"a": 1, "b": 2, "c": [10]}', function rev (k, v) {
    seenKeys.push([k, typeof k])
    if (k === 'a') {
      return this.b + v
    }
    return v
  })
  t.is(withThis.a, 3)
  t.true(seenKeys.some(([k, tk]) => k === '0' && tk === 'string'))

  // Frozen / non-extensible reviver return value with top-level comments does not throw
  const frozen = parser.parse('// c\n{}', (k, v) => k === '' ? Object.freeze(v) : v)
  t.true(Object.isFrozen(frozen))
})

test('parse handles CR line counts, U+2028 in line comments, non-string errors, and long error previews', t => {
  // Pure CR file preserves trailing blank line in after-all
  const cr = parser.parse('{\r  "a": 1\r}\r\r')
  t.deepEqual(cr[Symbol.for('after-all')], [{type: 'BlankLine', inline: false}])

  // U+2028 inside a line comment does not cause a stray SyntaxError
  const u2028Comment = parser.parse('// hi\u2028still comment\n{"a": 1}')
  t.is(u2028Comment.a, 1)

  // Non-string input throws consistent TypeError
  t.throws(() => parser.parse(null), {instanceOf: TypeError, message: 'Input must be a string'})
  t.throws(() => parser.parse(123), {instanceOf: TypeError, message: 'Input must be a string'})

  // Huge invalid input truncates error preview instead of embedding the full string
  const huge = `{"a": "${'x'.repeat(5000)}" @}`
  const err = t.throws(() => parser.parse(huge), {instanceOf: SyntaxError})
  t.true(err.message.length < 200)

  // Duplicate key overwriting string with non-string clears stale raw string literal
  const dup = parser.parse('{"a": "\\u00A0", "a": 1}')
  dup.a = '\u00A0'
  t.is(parser.stringify(dup, null, 2), '{\n  "a": "\u00A0"\n}')

  // Duplicate key overwriting string with object/array also clears stale raw string literal
  const dupObj = parser.parse('{"a": "\\u0061", "a": {}}')
  dupObj.a = 'a'
  t.is(parser.stringify(dupObj, null, 2), '{\n  "a": "a"\n}')
})

test('reviver live sibling mutations, SameValue context.source, and writeback match JSON.parse', t => {
  // Sibling value modified: sees new value, no stale context.source
  const r1 = parser.parse('{"a": 1, "b": 2}', function rev (k, v, ctx) {
    if (k === 'a') {
      this.b = 99
    }
    if (k === 'b') {
      return [v, 'source' in ctx]
    }
    return v
  })
  t.deepEqual(r1, {a: 1, b: [99, false]})

  // Sibling primitive replaced by nested object: new subtree is traversed
  const r2 = parser.parse('{"a": 1, "b": 2}', function rev (k, v) {
    if (k === 'a') {
      this.b = {nested: 42}
    }
    return k === 'nested' ? v + 1 : v
  })
  t.deepEqual(r2, {a: 1, b: {nested: 43}})

  // Deleted sibling is not resurrected
  const r3 = parser.parse('{"a": 1, "b": 2}', function rev (k, v) {
    if (k === 'a') {
      delete this.b
    }
    if (k === 'b') {
      return v === undefined ? undefined : v + 1
    }
    return v
  })
  t.deepEqual(r3, {a: 1})
  t.false('b' in r3)

  // Mutating this[key] and returning original v writes back v
  const r4 = parser.parse('{"a": 1}', function rev (k, v) {
    if (k === 'a') {
      this.a = 99
    }
    return v
  })
  t.deepEqual(r4, {a: 1})

  // -0 replaced by +0 drops context.source per Object.is (SameValue)
  const r5 = parser.parse('{"a": 1, "b": -0}', function rev (k, v, ctx) {
    if (k === 'a') {
      this.b = 0
    }
    if (k === 'b') {
      return [v, 'source' in ctx]
    }
    return v
  })
  t.deepEqual(r5, {a: 1, b: [0, false]})
})
