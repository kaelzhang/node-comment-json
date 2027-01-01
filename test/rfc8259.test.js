// eslint-disable-next-line import/no-unresolved
const {default: test} = require('ava')
const {parse, stringify, tokenize} = require('..')

test('RFC 8259: valid string escapes, embedded NUL, and lone surrogates match JSON.parse', t => {
  const cases = [
    '"\\"\\\\\\/\\b\\f\\n\\r\\t"',
    '"\\u0000"',
    '"a\\u0000b"',
    '"\\u0041\\u0061\\u00ff\\u00FF"',
    '"\\uD83D\\uDE00"',
    '"\\uD800"',
    '"\\uDC00"',
    '"\\uD800a\\uDC00"',
    '"\u2028\u2029"'
  ]

  for (const raw of cases) {
    const parsed = parse(raw, null, true)
    const native = JSON.parse(raw)
    t.is(parsed, native, `mismatch for ${raw}`)
  }
})

test('RFC 8259: reject all unescaped control characters U+0000..U+001F inside strings', t => {
  for (let code = 0x00; code < 0x20; code ++) {
    const input = `"a${String.fromCharCode(code)}b"`
    t.throws(() => JSON.parse(input), {instanceOf: SyntaxError})
    t.throws(() => parse(input), {instanceOf: SyntaxError})
  }
})

test('RFC 8259: reject invalid string escapes and unterminated strings', t => {
  const invalid = [
    '"\\x41"',
    '"\\\'"',
    '"\\0"',
    '"\\a"',
    '"\\v"',
    '"\\u123"',
    '"\\u123G"',
    '"\\u12"',
    '"\\u12',
    '"unterminated',
    '"trailing backslash\\',
    '\'single quoted\''
  ]

  for (const input of invalid) {
    t.throws(() => JSON.parse(input), {instanceOf: SyntaxError})
    t.throws(() => parse(input), {instanceOf: SyntaxError})
  }
})

test('RFC 8259: valid and invalid number grammar matches JSON.parse', t => {
  const valid = [
    '0',
    '-0',
    '123',
    '-123',
    '0.5',
    '-0.5',
    '1e10',
    '1E+10',
    '1e-10',
    '0.123e+2'
  ]

  for (const raw of valid) {
    t.is(parse(raw, null, true), JSON.parse(raw))
  }

  const invalid = [
    '01',
    '-01',
    '.5',
    '1.',
    '+1',
    '0x10',
    '1e',
    '1e+',
    '1e-',
    '1ea',
    '-',
    '- 1',
    '-/* comment */1',
    'NaN',
    'Infinity',
    '-Infinity',
    '1.a'
  ]

  for (const input of invalid) {
    t.throws(() => parse(input), {instanceOf: SyntaxError}, `should reject ${input}`)
  }
})

test('RFC 8259: reject non-RFC whitespace and malformed comments', t => {
  const invalid = [
    '\uFEFF{}',
    '\u00A0{}',
    '\v{}',
    '\f{}',
    '\u2028{}',
    '/* unclosed comment',
    '/ invalid slash',
    '/',
    '// only comment',
    '1 2',
    '{"a" 1}',
    '[1 2]'
  ]

  for (const input of invalid) {
    t.throws(() => parse(input), {instanceOf: SyntaxError}, `should reject ${JSON.stringify(input)}`)
  }
})

test('tokenize: validates input type and tracks CRLF / CR / multiline block comment locations', t => {
  t.throws(() => tokenize(null), {instanceOf: TypeError})
  t.throws(() => tokenize(123), {instanceOf: TypeError})

  const tokens = tokenize('{\r\n  /* line1\r\n  line2\r  line3 */\r\n  "a": true\r\n}')
  const block = tokens.find(tok => tok.type === 'BlockComment')
  t.deepEqual(block.loc, {
    start: {line: 2, column: 2},
    end: {line: 4, column: 10}
  })

  const key = tokens.find(tok => tok.type === 'String')
  t.deepEqual(key.loc, {
    start: {line: 5, column: 2},
    end: {line: 5, column: 5}
  })
})

test('security: deeply nested arrays and objects do not overflow the call stack', t => {
  const arrayDepth = 10000
  const deepArray = `${'['.repeat(arrayDepth)}1${']'.repeat(arrayDepth)}`
  let current = parse(deepArray, null, true)
  for (let i = 0; i < arrayDepth; i ++) {
    const [next] = current
    current = next
  }
  t.is(current, 1)

  const objectDepth = 5000
  const deepObject = `${'{"a":'.repeat(objectDepth)}42${'}'.repeat(objectDepth)}`
  let obj = parse(deepObject, null, true)
  for (let i = 0; i < objectDepth; i ++) {
    obj = obj.a
  }
  t.is(obj, 42)
})

test('reentrancy: calling parse() inside a reviver does not corrupt outer parse state', t => {
  const outer = `{
  // outer comment
  "a": 1,
  "b": 2
}`
  const inner = `{
  // inner comment
  "x": 10
}`

  const result = parse(outer, (key, value) => {
    if (key === 'a') {
      const nested = parse(inner)
      t.is(nested.x, 10)
      t.is(nested[Symbol.for('before:x')][0].value, ' inner comment')
      return value + nested.x
    }
    return value
  })

  t.is(result.a, 11)
  t.is(result.b, 2)
  t.is(result[Symbol.for('before:a')][0].value, ' outer comment')
  t.is(stringify(result, null, 2), `{
  // outer comment
  "a": 11,
  "b": 2
}`)
})

test('error recovery: failed parse leaves no leaked state for subsequent calls', t => {
  t.throws(() => parse('{"broken":'), {instanceOf: SyntaxError})
  t.throws(() => parse('{"bad": "\\x00"}'), {instanceOf: SyntaxError})

  const ok = parse('{\n  // ok\n  "a": 1\n}')
  t.is(ok.a, 1)
  t.is(ok[Symbol.for('before:a')][0].value, ' ok')
})
