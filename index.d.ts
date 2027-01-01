// Type definitions for comment-json
// Project: https://github.com/kaelzhang/node-comment-json

declare const commentSymbol: unique symbol

// Define comment prefix constants first to avoid magic strings
declare const PREFIX_BEFORE: 'before'
declare const PREFIX_AFTER_PROP: 'after-prop'
declare const PREFIX_AFTER_COLON: 'after-colon'
declare const PREFIX_AFTER_VALUE: 'after-value'
declare const PREFIX_AFTER: 'after'
declare const PREFIX_BEFORE_ALL: 'before-all'
declare const PREFIX_AFTER_ALL: 'after-all'

// Export the constants
export {
  PREFIX_BEFORE,
  PREFIX_AFTER_PROP,
  PREFIX_AFTER_COLON,
  PREFIX_AFTER_VALUE,
  PREFIX_AFTER,
  PREFIX_BEFORE_ALL,
  PREFIX_AFTER_ALL
}

// Use the constant types to build CommentPrefix
export type PropertyCommentPrefix = typeof PREFIX_BEFORE
  | typeof PREFIX_AFTER_PROP
  | typeof PREFIX_AFTER_COLON
  | typeof PREFIX_AFTER_VALUE
  | typeof PREFIX_AFTER

export type NonPropertyCommentPrefix = typeof PREFIX_BEFORE
  | typeof PREFIX_AFTER
  | typeof PREFIX_BEFORE_ALL
  | typeof PREFIX_AFTER_ALL

export type CommentPrefix = PropertyCommentPrefix | NonPropertyCommentPrefix

export type CommentDescriptor = `${PropertyCommentPrefix}:${string}`
  | NonPropertyCommentPrefix

export type CommentSymbol = typeof commentSymbol

export class CommentArray<TValue> extends Array<TValue> {
  [commentSymbol]: CommentToken[]
  slice(start?: number, end?: number): CommentArray<TValue>
  splice(start: number, deleteCount?: number): CommentArray<TValue>
  splice(start: number, deleteCount: number, ...items: TValue[]): CommentArray<TValue>
  concat(...items: ConcatArray<TValue>[]): CommentArray<TValue>
  concat(...items: (TValue | ConcatArray<TValue>)[]): CommentArray<TValue>
}

export class CommentNull {
  [commentSymbol]: CommentToken[]
  toJSON(): null
  valueOf(): null
  toString(): string
}

export type CommentJSONValue = number
  | string
  | null
  | boolean
  | Number
  | String
  | Boolean
  | CommentNull
  | CommentArray<CommentJSONValue>
  | CommentObject

export interface CommentObject {
  [key: string]: CommentJSONValue
  [commentSymbol]: CommentToken[]
}

export interface BlankLineToken {
  type: 'BlankLine'
  inline: false
}

export interface CommentLineToken {
  type: 'BlockComment' | 'LineComment'
  /** The content of the comment, including whitespaces and line breaks */
  value: string
  /**
   * If the start location is the same line as the previous token,
   * then `inline` is `true`
   */
  inline: boolean
  /* But pay attention that, locations will NOT be maintained when stringified */
  loc: CommentLocation
}

export type CommentToken = BlankLineToken | CommentLineToken

export interface CommentLocation {
  /** The start location begins at the `//` or `/*` symbol */
  start: Location
  // The end location of multi-line comment ends at the `*/` symbol
  end: Location
}

export interface Location {
  line: number
  column: number
}

export type Reviver = (
  k: string,
  v: unknown,
  context?: { source?: string }
) => unknown

export interface ParseOptions {
  no_comments?: boolean
  no_blank_lines?: boolean
}

/**
 * Converts a JavaScript Object Notation (JSON) string with comments into a
 * JavaScript value.
 * @param json A valid JSON/JSONC string.
 * @param reviver A function that transforms the results (follows ECMA-262).
 * @param options Pass `true` (shorthand for `{ no_comments: true }`) or an
 *   options object `{ no_comments, no_blank_lines }`. Pass
 *   `{ no_comments: true, no_blank_lines: true }` for a clean object with no
 *   comment or blank-line symbols.
 */
export function parse(
  json: string,
  reviver?: Reviver | null,
  options?: boolean | ParseOptions
): CommentJSONValue

/**
 * Typed parse helper for consumers who know the expected JSON schema.
 *
 * @example
 * interface ExtensionsJson {
 *   recommendations: string[]
 * }
 *
 * const extensions = parse<ExtensionsJson>(jsonText)
 */
export function parse<T>(
  json: string,
  reviver?: Reviver | null,
  options?: boolean | ParseOptions
): T

/**
 * Converts a JavaScript value to a JavaScript Object Notation (JSON) string.
 * Returns `undefined` at runtime when the top-level value is not serializable
 * (matching `JSON.stringify`'s `lib.es5.d.ts` return type).
 * @param value A JavaScript value, usually an object or array, to be converted.
 * @param replacer A function that transforms the results or an array of strings and numbers that acts as an approved list for selecting the object properties that will be stringified.
 * @param space Adds indentation, white space, and line break characters to the return-value JSON text to make it easier to read.
 */
export function stringify(
  value: unknown,
  replacer?: (
    (key: string, value: unknown) => unknown
  ) | Array<number | string> | null,
  space?: string | number
): string

export type TokenType = 'Punctuator'
  | 'String'
  | 'Numeric'
  | 'Boolean'
  | 'Null'
  | 'LineComment'
  | 'BlockComment'

export interface Token {
  type: TokenType
  value: string
  loc: CommentLocation
}

export function tokenize(input: string): Token[]

/**
 * Assign properties and comments from source to target
 * @param target The target object to assign to
 * @param source The source object to assign from
 * @param keys Optional array of keys to assign. If not provided, all keys and non-property comments are assigned
 * @returns The target object
 */
export function assign<TTarget, TSource = unknown>(
  target: TTarget,
  source?: TSource,
  // Although it actually accepts more key types and filters then,
  // we set the type of `keys` stricter
  keys?: readonly (number | string)[]
): TTarget

export type PropertyCommentPosition = {
  where: PropertyCommentPrefix
  key: string | number
}

export type NonPropertyCommentPosition = {
  where: NonPropertyCommentPrefix
  key?: undefined
}

export type CommentPosition = PropertyCommentPosition | NonPropertyCommentPosition

/**
 * Move comments from one location to another
 * @param source The source object containing comments
 * @param target The target object to move comments to (pass `null` or `undefined` to move within `source`)
 * @param from The source comment location
 * @param to The target comment location
 * @param override Whether to override existing comments at the target location
 */
export function moveComments(
  source: object,
  target: object | null | undefined,
  from: CommentPosition,
  to: CommentPosition,
  override?: boolean
): void

/**
 * Remove comments from a specific location
 * @param target The target object to remove comments from
 * @param location The comment location to remove
 */
export function removeComments(
  target: object,
  location: CommentPosition
): void

/**
 * Remove blank lines from all comment positions recursively.
 * @param target The target object to remove blank lines from
 */
export function removeBlankLines(
  target: object
): void

/**
 * Remove blank lines from a specific location.
 * @param target The target object to remove blank lines from
 * @param location The comment location to remove blank lines from
 */
export function removeBlankLines(
  target: object,
  location: CommentPosition
): void
