// The released versions this working tree promises to stay compatible with.
//
// `node compat` checks each one by running that version's own test suite
//   against the current `src/` directory. The tests are the contract -- what
//   a version tested is what it guaranteed -- so passing them means the
//   current code still honours everything that version promised.
//
// To promise compatibility further back, add an older tag. When you
//   deliberately introduce a breaking change, drop the versions whose
//   contract you are ending and bump the major version in `package.json`.
//
// The gate also automatically checks the highest stable tag in the
//   candidate's major at or below its version, excluding tags that point to
//   HEAD.
module.exports = []
