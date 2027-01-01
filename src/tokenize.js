// Zero-dependency RFC 8259 + JSONC tokenizer inspired by V8's json-parser
// and yyjson (ASCII classification table + fast-path slice scanning).

const CHAR_FLAGS = new Uint8Array(128)

const FLAG_WS = 1
const FLAG_DIGIT = 2
const FLAG_HEX = 4
const FLAG_PUNCT = 8
const FLAG_STRING_SPECIAL = 16
const FLAG_ESCAPE = 32

// Whitespace per RFC 8259: space, tab, LF, CR
CHAR_FLAGS[0x20] |= FLAG_WS
CHAR_FLAGS[0x09] |= FLAG_WS
CHAR_FLAGS[0x0A] |= FLAG_WS
CHAR_FLAGS[0x0D] |= FLAG_WS

// Digits 0-9
for (let c = 0x30; c <= 0x39; c ++) {
  CHAR_FLAGS[c] |= FLAG_DIGIT | FLAG_HEX
}

// Hex letters A-F, a-f
for (let c = 0x41; c <= 0x46; c ++) {
  CHAR_FLAGS[c] |= FLAG_HEX
}
for (let c = 0x61; c <= 0x66; c ++) {
  CHAR_FLAGS[c] |= FLAG_HEX
}

// Structural punctuators: { } [ ] : ,
CHAR_FLAGS[0x7B] |= FLAG_PUNCT
CHAR_FLAGS[0x7D] |= FLAG_PUNCT
CHAR_FLAGS[0x5B] |= FLAG_PUNCT
CHAR_FLAGS[0x5D] |= FLAG_PUNCT
CHAR_FLAGS[0x3A] |= FLAG_PUNCT
CHAR_FLAGS[0x2C] |= FLAG_PUNCT

// Control characters U+0000..U+001F (forbidden unescaped in JSON strings)
for (let c = 0x00; c < 0x20; c ++) {
  CHAR_FLAGS[c] |= FLAG_STRING_SPECIAL
}
// '"' and '\'
CHAR_FLAGS[0x22] |= FLAG_STRING_SPECIAL | FLAG_ESCAPE
CHAR_FLAGS[0x5C] |= FLAG_STRING_SPECIAL | FLAG_ESCAPE

// Remaining RFC 8259 escape characters: / b f n r t u
CHAR_FLAGS[0x2F] |= FLAG_ESCAPE
CHAR_FLAGS[0x62] |= FLAG_ESCAPE
CHAR_FLAGS[0x66] |= FLAG_ESCAPE
CHAR_FLAGS[0x6E] |= FLAG_ESCAPE
CHAR_FLAGS[0x72] |= FLAG_ESCAPE
CHAR_FLAGS[0x74] |= FLAG_ESCAPE
CHAR_FLAGS[0x75] |= FLAG_ESCAPE

const is_digit = c => c < 128 && (CHAR_FLAGS[c] & FLAG_DIGIT) !== 0
const is_hex = c => c < 128 && (CHAR_FLAGS[c] & FLAG_HEX) !== 0
const is_newline = c => c === 0x0A || c === 0x0D
const is_line_terminator = c => c === 0x0A || c === 0x0D || c === 0x2028 || c === 0x2029

const MAX_ERROR_PREVIEW = 64

const preview_code = code => code.length > MAX_ERROR_PREVIEW
  ? `${code.slice(0, MAX_ERROR_PREVIEW)}...`
  : code

const create_syntax_error = (message, line, column) => {
  const error = new SyntaxError(message)
  error.line = line
  error.column = column
  return error
}

const unexpected_token = (code, char, line, column) => create_syntax_error(
  `Unexpected token '${char}', "${preview_code(code)}" is not valid JSON`,
  line,
  column
)

const unexpected_end = (line, column) => create_syntax_error(
  'Unexpected end of JSON input',
  line,
  column
)

/**
 * Tokenize a JSON / JSONC string into an array of tokens with source locations.
 *
 * Strictly enforces RFC 8259 string, escape, control-character, and number
 * grammar while supporting `//` line comments and `/* ... *\/` block comments.
 *
 * @param {string} code The JSON string with optional comments to tokenize.
 * @returns {Array<object>} Array of token objects with type, value, and loc.
 */
const tokenize_with_meta = code => {
  if (typeof code !== 'string') {
    throw new TypeError('Input must be a string')
  }

  const tokens = []
  const {length} = code
  let i = 0
  let line = 1
  let line_start = 0

  const advance_newline = ch => {
    i ++
    if (ch === 0x0D && i < length && code.charCodeAt(i) === 0x0A) {
      i ++
    }
    line ++
    line_start = i
  }

  while (i < length) {
    const ch = code.charCodeAt(i)

    // Fast-path whitespace per RFC 8259: space, tab, LF, CR
    if (ch === 0x20 || ch === 0x09) {
      i ++
      continue
    }

    if (ch === 0x0A || ch === 0x0D) {
      advance_newline(ch)
      continue
    }

    const start = i
    const start_line = line
    const start_col = i - line_start

    // Structural punctuators: { } [ ] : ,
    if (ch < 128 && (CHAR_FLAGS[ch] & FLAG_PUNCT) !== 0) {
      i ++
      tokens.push({
        type: 'Punctuator',
        value: code[start],
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    // String literal (RFC 8259 Section 7)
    if (ch === 0x22) {
      i ++
      let closed = false

      while (i < length) {
        const c = code.charCodeAt(i)

        // Fast path: non-ASCII (including raw U+2028/U+2029 and surrogates)
        // or safe ASCII characters
        if (c >= 128 || (CHAR_FLAGS[c] & FLAG_STRING_SPECIAL) === 0) {
          i ++
          continue
        }

        if (c === 0x22) {
          i ++
          closed = true
          break
        }

        if (c === 0x5C) {
          i ++
          if (i >= length) {
            throw unexpected_end(line, i - line_start)
          }

          const esc = code.charCodeAt(i)
          if (esc >= 128 || (CHAR_FLAGS[esc] & FLAG_ESCAPE) === 0) {
            throw create_syntax_error(
              `Bad escaped character in JSON at line ${line} column ${i - line_start}`,
              line,
              i - line_start
            )
          }

          i ++

          if (esc === 0x75) {
            // \uXXXX: exactly 4 hexadecimal digits required
            for (let k = 0; k < 4; k ++) {
              if (i >= length) {
                throw unexpected_end(line, i - line_start)
              }

              const hex = code.charCodeAt(i)
              if (!is_hex(hex)) {
                throw create_syntax_error(
                  `Bad Unicode escape in JSON at line ${line} column ${i - line_start}`,
                  line,
                  i - line_start
                )
              }

              i ++
            }
          }

          continue
        }

        // Unescaped control character U+0000..U+001F
        throw create_syntax_error(
          `Bad control character in string literal in JSON at line ${line} column ${i - line_start}`,
          line,
          i - line_start
        )
      }

      if (!closed) {
        throw unexpected_end(line, i - line_start)
      }

      tokens.push({
        type: 'String',
        value: code.slice(start, i),
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    // Comments: // or /* ... */
    if (ch === 0x2F) {
      const next_ch = i + 1 < length ? code.charCodeAt(i + 1) : - 1

      if (next_ch === 0x2F) {
        i += 2
        const content_start = i
        while (i < length && !is_newline(code.charCodeAt(i))) {
          i ++
        }

        tokens.push({
          type: 'LineComment',
          value: code.slice(content_start, i),
          loc: {
            start: {line: start_line, column: start_col},
            end: {line, column: i - line_start}
          }
        })
        continue
      }

      if (next_ch === 0x2A) {
        i += 2
        const content_start = i
        let closed = false

        while (i < length) {
          const c = code.charCodeAt(i)
          if (c === 0x2A && i + 1 < length && code.charCodeAt(i + 1) === 0x2F) {
            const content_end = i
            i += 2
            closed = true
            tokens.push({
              type: 'BlockComment',
              value: code.slice(content_start, content_end),
              loc: {
                start: {line: start_line, column: start_col},
                end: {line, column: i - line_start}
              }
            })
            break
          }

          if (is_line_terminator(c)) {
            advance_newline(c)
          } else {
            i ++
          }
        }

        if (!closed) {
          throw unexpected_end(line, i - line_start)
        }

        continue
      }

      throw unexpected_token(code, '/', start_line, start_col)
    }

    // Number literal (RFC 8259 Section 6):
    // -?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?
    if (ch === 0x2D || is_digit(ch)) {
      if (ch === 0x2D) {
        i ++
        if (i >= length || !is_digit(code.charCodeAt(i))) {
          throw unexpected_token(code, '-', start_line, start_col)
        }
      }

      if (code.charCodeAt(i) === 0x30) {
        i ++
        if (i < length && is_digit(code.charCodeAt(i))) {
          throw unexpected_token(code, code[i], line, i - line_start)
        }
      } else {
        while (i < length && is_digit(code.charCodeAt(i))) {
          i ++
        }
      }

      // Fraction
      if (i < length && code.charCodeAt(i) === 0x2E) {
        i ++
        if (i >= length) {
          throw unexpected_end(line, i - line_start)
        }
        if (!is_digit(code.charCodeAt(i))) {
          throw unexpected_token(code, code[i], line, i - line_start)
        }
        while (i < length && is_digit(code.charCodeAt(i))) {
          i ++
        }
      }

      // Exponent
      if (i < length) {
        const e = code.charCodeAt(i)
        if (e === 0x65 || e === 0x45) {
          i ++
          if (i < length) {
            const sign = code.charCodeAt(i)
            if (sign === 0x2B || sign === 0x2D) {
              i ++
            }
          }
          if (i >= length) {
            throw unexpected_end(line, i - line_start)
          }
          if (!is_digit(code.charCodeAt(i))) {
            throw unexpected_token(code, code[i], line, i - line_start)
          }
          while (i < length && is_digit(code.charCodeAt(i))) {
            i ++
          }
        }
      }

      tokens.push({
        type: 'Numeric',
        value: code.slice(start, i),
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    // Literals: true, false, null
    if (ch === 0x74 && code.startsWith('true', i)) {
      i += 4
      tokens.push({
        type: 'Boolean',
        value: 'true',
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    if (ch === 0x66 && code.startsWith('false', i)) {
      i += 5
      tokens.push({
        type: 'Boolean',
        value: 'false',
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    if (ch === 0x6E && code.startsWith('null', i)) {
      i += 4
      tokens.push({
        type: 'Null',
        value: 'null',
        loc: {
          start: {line: start_line, column: start_col},
          end: {line, column: i - line_start}
        }
      })
      continue
    }

    throw unexpected_token(code, code[start], start_line, start_col)
  }

  return {
    tokens,
    line_count: line
  }
}

const tokenize = code => tokenize_with_meta(code).tokens

module.exports = {
  tokenize,
  tokenize_with_meta,
  preview_code
}
