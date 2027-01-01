// eslint-disable-next-line import/no-unresolved
const {default: test} = require('ava')
const {resolve} = require('test-fixture')()
const fs = require('fs')

const {parse, stringify, assign} = require('..')
const {
  set_raw_string_literal,
  get_raw_string_literal
} = require('../src/common')

const SUBJECTS = [
  'abc',
  '\u00ad\u0600',
  1,
  true,
  false,
  null,
  undefined,
  [],
  {},
  {a: 1, b: null},
  ['abc', 1, {a: 1, b: undefined}],
  [undefined, 1, 'abc'],
  {
    a: undefined,
    b: false,
    c: [1, '1'],
    d: 'bar',
    e: {
      f: 2
    }
  },
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  {
    toJSON () {
      return {
        foo: 1
      }
    }
  },
  '"',
  {
    foo: '"',
    bar: '\b'
  },
  {
    // eslint-disable-next-line no-new-wrappers
    a: new Boolean(false),
    // eslint-disable-next-line no-new-wrappers
    b: [new Number(1), new String('foo')]
  }
]

const REPLACERS = [
  null,
  ['a'],
  (key, value) => {
    if (typeof value === 'string') {
      return undefined
    }

    return value
  }
]

const SPACES = [
  1,
  2,
  '  ',
  '1'
]

const each = (subjects, replacers, spaces, iterator) => {
  subjects.forEach((subject, i) => {
    replacers.forEach((replacer, ii) => {
      spaces.forEach((space, iii) => {
        const desc = [subject, replacer, space]
        .map(s =>
          typeof s === 'function'
            ? 'replacer'
            : JSON.stringify(s, replacer)
        )
        .join(', ')

        // prevent title duplication
        iterator(subject, replacer, space, desc, `${i}+${ii}+${iii}`)
      })
    })
  })
}

const run = (subjects, replacers, spaces) => {
  each(subjects, replacers, spaces, (subject, replacer, space, desc, i) => {
    test(`${i}: stringify: ${desc}`, t => {
      const compare = [
        JSON.stringify(subject, replacer, space),
        stringify(subject, replacer, space)
      ]

      t.is(...compare)
    })
  })
}

run(SUBJECTS, REPLACERS, SPACES)

const SUBJECTS_WITH_BIGINT = [
  // eslint-disable-next-line no-loss-of-precision
  BigInt(9007199254740993),
  9007199254740993n,
  {
    a: 9007199254740993n
  },
  [9007199254740993n]
]

run(SUBJECTS_WITH_BIGINT, [
  (key, value) => {
    if (typeof value === 'bigint') {
      return JSON.rawJSON(String(value))
    }

    return value
  }
], SPACES)

const OLD_CASES = [
  'block-comment',
  'deep',
  'duplex',
  'indent',
  'simple',
  'single-right',
  'single-top'
]

OLD_CASES.forEach(name => {
  [
    '  ',
    2,
    3,
    null
  ].forEach(space => {
    const s = typeof space === 'string'
      ? space.length
      : space

    const filename = resolve(`${name}-null-${s}.json`)

    test(`${name}, space: ${s} (${space}): ${filename}`, t => {
      const file = resolve(filename)
      const content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()
      const parsed = parse(content)

      const str = stringify(parsed, null, space)

      t.is(str, content)
    })
  })
})

test('bun-derived fixture should round-trip with preserved blank lines', t => {
  const file = resolve('bun-derived-2.json')
  const content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()

  t.is(stringify(parse(content), null, 2), content)
})

test('preserve blank lines between array items with comments', t => {
  const content = `{
  "extends": [
    // base config
    "base",

    // node config
    "node"
  ]
}`

  const parsed = parse(content)
  const output = stringify(parsed, null, 2)

  t.is(output, content)
})

test('preserve blank lines between commented items with trailing commas', t => {
  const input = `{
  "foo": [
    // bar
    "bar",

    // baz
    "baz",
  ],
}`

  const expected = `{
  "foo": [
    // bar
    "bar",

    // baz
    "baz"
  ]
}`

  const parsed = parse(input)
  const output = stringify(parsed, null, 2)

  t.is(output, expected)
})

test('preserve blank lines after before comments', t => {
  const content = `{
  // before a

  "a": 1
}`

  const parsed = parse(content)
  const output = stringify(parsed, null, 2)

  t.is(output, content)
})

test('preserve blank line after inline block comment following a comma', t => {
  const content = `{
  "a": 1, /* x */

  "b": 2
}`

  t.is(stringify(parse(content), null, 2), content)
})

test('preserve blank line after inline line comment following a comma', t => {
  const content = `{
  "a": 1, // x

  "b": 2
}`

  t.is(stringify(parse(content), null, 2), content)
})

test('preserve blank line after inline block comment in arrays', t => {
  const content = `[
  1, /* x */

  2
]`

  t.is(stringify(parse(content), null, 2), content)
})

test('keep line break after inline block comment', t => {
  const content = `{
  "a": 1, /* x */
  // y
  "b": 2, /* z */

  /* w */
  "c": 3
}`

  t.is(stringify(parse(content), null, 2), content)
})

test('preserve blank lines around a comment after an inline comment', t => {
  const content = `{
  "a": 1, /* x */

  // w

  "b": 2
}`

  t.is(stringify(parse(content), null, 2), content)
})

test('keep line break after inline block comment in arrays', t => {
  const content = `[
  1, /* x */
  // y
  2
]`

  t.is(stringify(parse(content), null, 2), content)
})

test('preserve blank line before a comment after an inline line comment', t => {
  const content = `[
  1, // x

  // w
  2
]`

  t.is(stringify(parse(content), null, 2), content)
})

test('keep a comment on its own line after an inline block comment', t => {
  const content = `{
  "a": 1, /* x */
  /* w */
  "b": 2
}`

  t.is(stringify(parse(content), null, 2), content)
})

test('keep a whitespace-only line inside a block comment', t => {
  const content = '{\n  /*\n   * a\n   \n   */\n  "a": 1\n}'

  t.is(stringify(parse(content), null, 2), content)
})

test('indent the first property after comments merged by assign', t => {
  const obj = parse(`{
  "x": {
    /* c */
  }
}`)

  assign(obj.x, parse(`{


  "a": 1
}`))

  t.is(stringify(obj, null, 2), `{
  "x": {
    /* c */


    "a": 1
  }
}`)
})

test('start a new line after a line comment', t => {
  const obj = parse(`{
  "a": 1,
  "b": 2
}`)

  obj[Symbol.for('after:a')] = [{
    type: 'LineComment',
    value: ' x',
    inline: true
  }]
  obj[Symbol.for('before:b')] = [{
    type: 'BlockComment',
    value: ' y ',
    inline: true
  }]

  t.is(stringify(obj, null, 2), `{
  "a": 1, // x
  /* y */
  "b": 2
}`)
})

test('render explicit BlankLine tokens between comments', t => {
  const comments = [
    {
      type: 'LineComment',
      value: ' first',
      inline: false
    },
    {
      type: 'BlankLine',
      inline: false
    },
    {
      type: 'LineComment',
      value: ' second',
      inline: false
    }
  ]

  const obj = {
    a: 1
  }

  Object.defineProperty(obj, Symbol.for('before:a'), {
    value: comments,
    writable: true,
    configurable: true
  })

  const output = stringify(obj, null, 2)

  t.is(output, `{
  // first

  // second
  "a": 1
}`)
})

test('render blank-line-only slots without indentation whitespace', t => {
  const comments = [
    {
      type: 'BlankLine',
      inline: false
    }
  ]

  const obj = {
    a: 1
  }

  Object.defineProperty(obj, Symbol.for('before:a'), {
    value: comments,
    writable: true,
    configurable: true
  })

  const output = stringify(obj, null, 2)

  t.is(output, `{

  "a": 1
}`)
})

test('render explicit BlankLine tokens before closing brackets', t => {
  const comments = [
    {
      type: 'BlankLine',
      inline: false
    }
  ]

  const obj = {a: 1}

  Object.defineProperty(obj, Symbol.for('after'), {
    value: comments,
    writable: true,
    configurable: true
  })

  const output = stringify(obj, null, 2)

  t.is(output, `{
  "a": 1

}`)
})

test('render explicit BlankLine tokens mixed with inline comments', t => {
  const comments = [
    {
      type: 'BlockComment',
      value: ' first ',
      inline: true
    },
    {
      type: 'BlankLine',
      inline: false
    }
  ]

  const obj = {
    a: 1,
    b: 2
  }

  Object.defineProperty(obj, Symbol.for('after:a'), {
    value: comments,
    writable: true,
    configurable: true
  })

  const output = stringify(obj, null, 2)

  t.is(output, `{
  "a": 1, /* first */

  "b": 2
}`)
})

test('render BlankLine tokens before inline comments', t => {
  const comments = [
    {
      type: 'BlankLine',
      inline: false
    },
    {
      type: 'BlockComment',
      value: ' second ',
      inline: true
    }
  ]

  const obj = {
    a: 1,
    b: 2
  }

  Object.defineProperty(obj, Symbol.for('after:a'), {
    value: comments,
    writable: true,
    configurable: true
  })

  const output = stringify(obj, null, 2)

  t.is(output, `{
  "a": 1,
  /* second */
  "b": 2
}`)
})

test('ignore blank-line-only before-all slots when stringifying root output', t => {
  const obj = {
    a: 1
  }

  Object.defineProperty(obj, Symbol.for('before-all'), {
    value: [
      {
        type: 'BlankLine',
        inline: false
      }
    ],
    writable: true,
    configurable: true
  })

  t.is(stringify(obj, null, 2), `{
  "a": 1
}`)
})

test('escape control characters same as JSON.stringify', t => {
  for (let i = 0; i <= 0x1f; i ++) {
    const char = String.fromCharCode(i)
    t.is(stringify(char, null, 2), JSON.stringify(char, null, 2))
  }
})

test('escape vertical tab as unicode', t => {
  t.is(JSON.stringify('\x0B', null, 4), '"\\u000b"')
  t.is(stringify('\x0B', null, 4), '"\\u000b"')
})

test('#29, stringify should keep problematic unicode as escapes in workspace-like JSONC', t => {
  const input = `{
  "settings": {
    "highlight-bad-chars.additionalUnicodeChars": [
      "\\u0008", // BACKSPACE
      "\\u3000", // IDEOGRAPHIC SPACE
      "\\u00A0", // NO-BREAK SPACE
      "\\u200E", // LEFT-TO-RIGHT MARK
      "\\u200F", // RIGHT-TO-LEFT MARK
      "\\u309A", // 半濁点
      "\\u3099" // 濁点
    ]
  }
}`

  const output = stringify(parse(input), null, 2)

  const expectedEscapes = [
    '\\u0008',
    '\\u3000',
    '\\u00A0',
    '\\u200E',
    '\\u200F',
    '\\u309A',
    '\\u3099'
  ]

  expectedEscapes.forEach(escape => {
    t.true(output.includes(`"${escape}"`))
  })
})

test('stringify should fallback to native escaping when string value changed', t => {
  const parsed = parse('{"a":"\\\\u00A0"}')

  parsed.a = '\x0B'

  t.is(stringify(parsed, null, 2), `{
  "a": "\\u000b"
}`)
})

test('raw string literal helpers should ignore invalid host and key', t => {
  const {
    delete_raw_string_literal,
    get_raw_string_literal_map
  } = require('../src/common')

  set_raw_string_literal(null, 'a', '"foo"')
  set_raw_string_literal({}, null, '"foo"')
  set_raw_string_literal({}, 'a', null)

  t.is(get_raw_string_literal(null, 'a'), undefined)
  t.is(get_raw_string_literal({}, null), undefined)
  t.is(get_raw_string_literal_map(null), null)

  delete_raw_string_literal(null, 'a')
  delete_raw_string_literal({}, null)

  const holder = {}
  set_raw_string_literal(holder, 0, '"bar"')

  t.is(get_raw_string_literal(holder, 0), '"bar"')
  t.is(get_raw_string_literal(holder, '0'), '"bar"')
})

test('should stringify a parsed primitive that is used as a property', t => {
  const parsed = parse('{"a": false}')
  parsed.a = parse('true')

  t.is(stringify(parsed, null, 2), '{\n  "a": true\n}')
})

test('should apply replacer to top-level boxed primitive', t => {
  const parsed = parse('1 // comment')

  t.is(
    stringify(parsed, (k, v) => Number(v) + 1, 2),
    '2 // comment'
  )
})

test('stringify returns undefined when top-level replacer or toJSON returns undefined', t => {
  t.is(stringify({a: 1}, () => undefined, 2), undefined)
  t.is(stringify(parse('1 // c'), () => undefined, 2), undefined)
  t.is(stringify(parse('// h\nnull // t'), () => undefined, 2), undefined)
  t.is(stringify({toJSON () { return undefined }}, null, 2), undefined)
})

test('stringify is reentrant and exception-safe (no global state leakage)', t => {
  const obj = {
    a: {
      toJSON () {
        stringify({x: 1}, null, 4)
        return 1
      }
    },
    b: {c: 2}
  }
  t.is(
    stringify(obj, (k, v) => k === 'c' ? 99 : v, 2),
    '{\n  "a": 1,\n  "b": {\n    "c": 99\n  }\n}'
  )

  const bad = {
    toJSON () {
      throw new Error('boom')
    }
  }
  const obj2 = {
    a: {
      toJSON () {
        try {
          stringify(bad, (k, v) => k === 'c' ? 'LEAKED' : v, 6)
        } catch (e) {
          // ignore
        }
        return 1
      }
    },
    b: {c: 2}
  }
  t.is(
    stringify(obj2, null, 2),
    '{\n  "a": 1,\n  "b": {\n    "c": 2\n  }\n}'
  )
})

test('stringify normalizes array replacer per ECMA-262 PropertyList', t => {
  t.is(stringify({1: 'a', 2: 'b'}, [1], 2), '{\n  "1": "a"\n}')
  // eslint-disable-next-line no-new-wrappers
  t.is(stringify({1: 'a'}, [new Number(1)], 2), '{\n  "1": "a"\n}')
  t.is(stringify({true: 1, null: 2}, [true, null, {}], 2), '{}')
  t.is(stringify({a: 1}, ['a', 'a'], 2), '{\n  "a": 1\n}')
  const sym = Symbol('a')
  t.is(stringify({[sym]: 1}, [sym], 2), '{}')
})

test('stringify aligns BigInt, circular references, function toJSON, and deep nesting', t => {
  t.throws(() => stringify({a: 1n}, null, 2), {instanceOf: TypeError})
  t.throws(() => stringify([1n], null, 2), {instanceOf: TypeError})
  // eslint-disable-next-line no-new-object
  t.throws(() => stringify(new Object(1n), null, 2), {instanceOf: TypeError})

  const cyclic = {}
  cyclic.self = cyclic
  t.throws(() => stringify(cyclic, null, 2), {
    instanceOf: TypeError,
    message: /circular/i
  })

  const fn = () => {}
  fn.toJSON = () => 42
  t.is(stringify(fn, null, 2), '42')

  // Deeply nested structures do not overflow the call stack
  const depth = 5000
  const deep = parse(`${'['.repeat(depth)}1${']'.repeat(depth)}`, null, true)
  const out = stringify(deep, null, 2)
  t.true(out.startsWith('['))
  t.true(out.endsWith(']'))
})

test('stringify normalizes space parameter per ECMA-262', t => {
  t.is(stringify({a: 1}, null, - 1), '{"a":1}')
  t.is(stringify({a: 1}, null, Infinity), JSON.stringify({a: 1}, null, Infinity))
  t.is(stringify({a: 1}, null, 20), JSON.stringify({a: 1}, null, 20))
  t.is(
    stringify({a: 1}, null, '123456789012345'),
    JSON.stringify({a: 1}, null, '123456789012345')
  )
  // eslint-disable-next-line no-new-wrappers
  t.is(stringify(parse('{\n  // c\n  "a": 1\n}'), null, new Number(2)), '{\n  // c\n  "a": 1\n}')
  // eslint-disable-next-line no-new-wrappers
  t.is(stringify(parse('{\n  // c\n  "a": 1\n}'), null, new String('  ')), '{\n  // c\n  "a": 1\n}')
  t.is(stringify({a: 1}, null, {}), '{"a":1}')
})

test('stringify fixes after-colon indent, trailing after-value comments, array key type, and tag spoofing', t => {
  const afterColon = '{\n  "a": // comment\n  1\n}'
  t.is(stringify(parse(afterColon), null, 2), afterColon)

  const afterColonNested = '{\n  "a": // comment\n  {\n    "b": 1\n  }\n}'
  t.is(stringify(parse(afterColonNested), null, 2), afterColonNested)

  const afterColonBlank = '{\n  "a":\n\n  1\n}'
  t.is(stringify(parse(afterColonBlank), null, 2), afterColonBlank)

  // Trailing after-value line comment after deleting the following key
  const o = parse('{\n  "a": 1 // av\n  ,\n  "b": 2\n}')
  delete o.b
  t.is(stringify(o, null, 2), '{\n  "a": 1 // av\n}')

  // Array replacer receives string index like native JSON.stringify
  t.is(stringify([10], (k, v) => k === '0' ? 99 : v, 2), '[\n  99\n]')

  // Symbol.toStringTag spoofing does not trick primitive unboxing
  t.is(
    stringify({[Symbol.toStringTag]: 'Number', valueOf () { return 42 }, a: 1}, null, 2),
    '{\n  "a": 1\n}'
  )

  // after-all preserves trailing whitespace inside comment text
  t.is(stringify(parse('{\n  "a": 1\n}\n// trailing   '), null, 2), '{\n  "a": 1\n}\n// trailing   ')

  // Top-level string preserves raw string literal
  t.is(stringify(parse('"\\u00A0"'), null, 2), '"\\u00A0"')
})
