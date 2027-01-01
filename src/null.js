/**
 * A boxed wrapper for top-level `null` values so that comments can be
 * attached as symbol properties while both `JSON.stringify()` and
 * `comment-json`'s `stringify()` serialize it back to `null`.
 */
class CommentNull {
  // eslint-disable-next-line class-methods-use-this
  toJSON () {
    return null
  }

  // eslint-disable-next-line class-methods-use-this
  valueOf () {
    return null
  }

  // eslint-disable-next-line class-methods-use-this
  toString () {
    return 'null'
  }
}

module.exports = {
  CommentNull
}
