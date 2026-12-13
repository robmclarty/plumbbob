// `plumbbob setup`: get a repo ready for its first build by adding only what is
// missing: the `.plumbbob/` sidecar folder, an empty tracked settings.json, and
// the sidecar's own untracked ignore file, which keeps the machine's folder
// (STATE, TURN, PROMPT, RELAY and the rest) and a person's own files out of
// git. It opens no session and records no baseline; that is `start`, which the
// plan skill runs next. Every write is additive: a folder or a settings file
// already present is left alone, and the ignore lines already present are not
// written twice, so a second run adds nothing and says so.

import { existsSync, mkdirSync } from 'node:fs'
import { hasCommit } from '../lib/git.ts'
import { advisory, ending, notice, printEnding, transition } from '../lib/notice.ts'
import { scaffoldSettings } from '../lib/settings.ts'
import { findRoot, buildFolderIgnored, DIRNAME, shownBuilds, shownState, sidecarRoot, unignoredControl, writeIgnores } from '../lib/sidecar.ts'
import { blanketExcluded, inspectLegacy } from './doctor.ts'

/**
 * A build slug that names no real build, for probing whether git would ignore
 * a build folder before any build exists.
 */
const PROBE_SLUG = 'example'

/**
 * Add whatever this repo still lacks for a first build, and report what was
 * added.
 *
 * Refuses outside a git repo (the ignores and the baseline both need one) and
 * over a legacy flat sidecar, whose `config` the migration still has to carry
 * into settings.json; a scaffold written first would make the migration skip
 * it. A clone whose info/exclude still carries the blanket `.plumbbob/` line
 * an earlier `start --local` wrote is told that the line hides its build
 * folders, and which verb takes it out; setup leaves it alone. A repo
 * that tracks the sidecar's ignore file keeps it untouched, and an advisory
 * names what it leaves uncovered. A repo with no commits yet is set up all the
 * same, with an advisory, since `start` needs a baseline commit to record.
 */
export function setup(cwd: string): number {
  const root = findRoot(cwd)
  if (root === null) {
    process.stderr.write(
      notice({
        fact: 'not a git repository',
        detail: ['plumbbob keeps its control files out of git through it'],
        remedy: 'git init, then plumbbob setup',
      }),
    )
    return 1
  }
  if (inspectLegacy(root) !== null) {
    process.stderr.write(
      notice({
        fact: 'a legacy flat sidecar is here',
        detail: ['the pre-builds/ layout'],
        remedy: 'plumbbob doctor --migrate moves it into builds/, then plumbbob setup',
      }),
    )
    return 1
  }

  // What this run added, named short so the lead line fits its 80 columns
  // whole; the first item carries the verb for the rest.
  const added: string[] = []
  if (!existsSync(sidecarRoot(root))) {
    mkdirSync(sidecarRoot(root), { recursive: true })
    added.push(`${shownState(root)}/`)
  }
  if (scaffoldSettings(root)) {
    added.push('settings.json')
  }
  const ignored = writeIgnores(root).length
  if (ignored > 0) {
    added.push(`${ignored} ignore line${ignored === 1 ? '' : 's'}`)
  }
  const detail = added.map((item, i) => (i === 0 ? `added ${item}` : item))

  printEnding(root, {
    tier: 'driver',
    render: 'setup',
    text: ending({
      lead: transition({
        label: 'Setup',
        fact: added.length === 0 ? 'already in place, nothing added' : 'ready to plan',
        detail,
        remedy: '/plumbbob:plan frames the first build',
      }),
      advisories: setupAdvisories(root),
    }),
  })
  return 0
}

/**
 * What still stands between this repo and a first build once setup has added
 * all it can, in the order a person would meet it.
 *
 * A control file git still does not ignore is one the setup could not cover:
 * it is tracked already, a negated pattern brings it back, or the repo tracks
 * the sidecar's ignore file and that file lacks the line. The blanket line an
 * earlier `--local` start left in info/exclude hides every build folder, and
 * `doctor --migrate` removes it. A sidecar git ignores whole by the repo's own
 * rules means build folders cannot ride the branch, which `start` warns about
 * too. A repo
 * with no commits has nothing for `start` to record as its baseline.
 */
function setupAdvisories(root: string): ReadonlyArray<string> {
  const advisories: string[] = []
  const unignored = unignoredControl(root)
  if (unignored.length > 0) {
    advisories.push(
      advisory({
        fact: `git still sees ${unignored.length} control file${unignored.length === 1 ? '' : 's'}`,
        detail: unignored,
        remedy: 'plumbbob doctor names the lines a tracked ignore file lacks; untrack a file with git rm --cached',
      }),
    )
  }
  if (blanketExcluded(root)) {
    advisories.push(
      advisory({
        fact: `the shared info/exclude ignores ${DIRNAME}/ whole`,
        detail: ['an earlier --local start wrote the line', 'it hides build folders in every checkout'],
        remedy: 'plumbbob doctor --migrate removes that one line',
      }),
    )
  } else if (buildFolderIgnored(root, PROBE_SLUG)) {
    advisories.push(
      advisory({
        fact: `this repo gitignores ${shownState(root)}/`,
        detail: ['build folders cannot ride the branch', 'plan and finish commits will be record-only'],
        remedy: `unignore ${shownBuilds(root)}/ to keep the record in the tree`,
      }),
    )
  }
  if (!hasCommit(root)) {
    advisories.push(
      advisory({
        fact: 'this repository has no commits yet',
        remedy: 'make an initial commit, so start can record a baseline',
      }),
    )
  }
  return advisories
}
