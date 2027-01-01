#!/usr/bin/env node

// The compatibility gate.
//
//   node compat                      check the baselines for package.json
//   node compat --release-tag X.Y.Z  also verify the release tag
//
// A promise of compatibility with a released version means one thing: code
//   written against that version keeps working. The honest way to check it is
//   to take that version's own test suite -- the contract it shipped -- and
//   run it against the current `src/` library. If the old tests still pass,
//   the current code still honours what that version guaranteed. If one fails,
//   a guarantee may have been broken and a major version bump is required.
//
// Which versions are checked: everything in `compat/config.js`, plus the
//   highest stable tag in the candidate's major at or below its version,
//   excluding tags that point to HEAD.
//
// Exit codes: 0 all suites passed, 1 a suite failed, 2 an invalid candidate
//   or a baseline could not be checked out or run.

const fs = require('fs')
const os = require('os')
const path = require('path')
const {execFileSync, spawnSync} = require('child_process')

const ROOT = path.join(__dirname, '..')

const configured = require('./config')

const git = args => execFileSync('git', args, {
  cwd: ROOT,
  maxBuffer: 1 << 26,
  // Capture stderr rather than let it through -- `worktree add` narrates
  //   itself there, and a real failure still arrives on the thrown error.
  stdio: ['ignore', 'pipe', 'pipe']
}).toString()

const STABLE_VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/

const resolveTag = version => {
  const ref = `refs/tags/${version}`
  try {
    return git(['rev-parse', '--verify', `${ref}^{commit}`]).trim()
  } catch (error) {
    throw new Error(`cannot resolve ${ref} to a commit`)
  }
}

const compareVersions = (left, right) => {
  for (let index = 0; index < left.length; index ++) {
    // With no leading zeros, digit count takes precedence over digit order.
    const lengthDifference = left[index].length - right[index].length
    if (lengthDifference) {
      return lengthDifference
    }
    if (left[index] !== right[index]) {
      return left[index] < right[index] ? - 1 : 1
    }
  }
  return 0
}

const selectBaselines = argv => {
  const candidate = require('../package.json').version
  if (typeof candidate !== 'string' || !STABLE_VERSION.test(candidate)) {
    throw new Error(`package.json version must be a stable X.Y.Z: ${candidate}`)
  }

  const head = git(['rev-parse', '--verify', 'HEAD']).trim()
  const releaseOption = argv.indexOf('--release-tag')
  if (releaseOption >= 0) {
    const tag = argv[releaseOption + 1]
    if (!tag || !STABLE_VERSION.test(tag)) {
      throw new Error(`--release-tag requires a stable X.Y.Z tag: ${tag || '(missing)'}`)
    }
    if (tag !== candidate) {
      throw new Error(`release tag ${tag} does not match package.json version ${candidate}`)
    }
    if (resolveTag(tag) !== head) {
      throw new Error(`refs/tags/${tag} does not point to HEAD (${head})`)
    }
  }

  const parts = candidate.split('.')
  const tags = git([
    'for-each-ref', '--format=%(refname:strip=2)', `refs/tags/${parts[0]}.*`
  ]).trim().split('\n')
  const baselines = new Map(configured.map(version => [version, 'promised version']))
  const latest = tags
  .filter(tag => STABLE_VERSION.test(tag))
  .map(tag => ({tag, parts: tag.split('.')}))
  .filter(release => compareVersions(release.parts, parts) <= 0)
  .sort((left, right) => compareVersions(right.parts, left.parts))
  .find(release => {
    try {
      return resolveTag(release.tag) !== head
    } catch (error) {
      throw new Error(`baseline ${release.tag}: could not check out or run -- ${error.message}`)
    }
  })

  if (latest) {
    baselines.set(latest.tag, baselines.has(latest.tag)
      ? 'promised version and latest release in the same major'
      : 'latest release in the same major')
  }
  return baselines
}

const AVA = path.join(ROOT, 'node_modules', 'ava', 'entrypoints', 'cli.js')

// Adapt older CJS `const test = require('ava')` test files in the throwaway
//   worktree so they can run under AVA >= 6 (ESM default export).
const adaptAvaImport = testDir => {
  const entries = fs.readdirSync(testDir)
  entries
  .filter(name => name.endsWith('.test.js'))
  .forEach(name => {
    const file = path.join(testDir, name)
    const content = fs.readFileSync(file, 'utf8')
    const updated = content.replace(
      /\bconst\s+test\s*=\s*require\((['"])ava\1\)/g,
      'const {default: test} = require($1ava$1)'
    )
    if (updated !== content) {
      fs.writeFileSync(file, updated, 'utf8')
    }
  })
}

// Run one version's suite against the working tree's `src/` library.
// @returns {{ok: boolean, output: string}}
const checkVersion = version => {
  const commit = resolveTag(version)
  const worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'comment-json-compat-'))

  // A fresh checkout of the tag, detached so nothing touches a branch.
  try {
    git(['worktree', 'add', '--detach', worktree, commit])
  } catch (error) {
    fs.rmSync(worktree, {recursive: true, force: true})
    throw error
  }

  try {
    const targetSrc = path.join(worktree, 'src')
    fs.rmSync(targetSrc, {recursive: true, force: true})
    fs.cpSync(path.join(ROOT, 'src'), targetSrc, {recursive: true})

    adaptAvaImport(path.join(worktree, 'test'))

    // ava and the test helpers live in the working tree's node_modules; the
    //   worktree has none of its own.
    fs.symlinkSync(
      path.join(ROOT, 'node_modules'),
      path.join(worktree, 'node_modules'),
      'junction'
    )

    const result = spawnSync(
      process.execPath,
      [AVA, '--timeout=10s'],
      {
        cwd: worktree,
        encoding: 'utf8',
        maxBuffer: 1 << 26,
        env: Object.assign({}, process.env, {
          NODE_DEBUG: 'comment-json'
        })
      }
    )

    if (result.error) {
      throw result.error
    }

    if (result.status !== 0 && result.status !== 1) {
      throw new Error(`ava exited with ${result.signal || result.status}`)
    }

    return {
      ok: result.status === 0,
      output: `${result.stdout || ''}${result.stderr || ''}`
    }
  } finally {
    git(['worktree', 'remove', '--force', worktree])
  }
}

const main = argv => {
  let baselines
  try {
    baselines = selectBaselines(argv)
  } catch (error) {
    process.stderr.write(`compat: ${error.message}\n`)
    return 2
  }

  process.stdout.write('compat: selected baselines\n')
  if (!baselines.size) {
    process.stdout.write('  (none)\n')
    return 0
  }

  baselines.forEach((reason, version) => {
    process.stdout.write(`  ${version}: ${reason}\n`)
  })

  if (!fs.existsSync(AVA)) {
    process.stderr.write(
      'ava is not installed -- the gate runs each version\'s test suite, so '
      + 'it needs the dev dependencies (`npm install`)\n'
    )
    return 2
  }

  const broken = []
  let unavailable = false

  Array.from(baselines.keys()).forEach(version => {
    let result
    try {
      result = checkVersion(version)
    } catch (error) {
      process.stderr.write(`  ${version}: could not check out or run -- ${error.message}\n`)
      unavailable = true
      return
    }

    process.stdout.write(`  ${version}: ${result.ok ? 'ok' : 'tests FAILED'}\n`)

    if (!result.ok) {
      broken.push(version)
      const lines = result.output
      .split('\n')
      .filter(line => !/^\s*✔/.test(line))
      const detail = lines.join('\n').trim()
      if (detail) {
        detail
        .split('\n')
        .forEach(line => process.stdout.write(`    ${line}\n`))
      }
    }
  })

  if (broken.length) {
    process.stdout.write(
      `\nThe working tree breaks the test suite of ${broken.join(', ')}.\n`
    )
  }

  if (unavailable) {
    return 2
  }
  return broken.length ? 1 : 0
}

/* istanbul ignore next */
if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}

module.exports = {main}
