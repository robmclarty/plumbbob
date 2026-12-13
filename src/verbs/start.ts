// `plumbbob start "<title>"`: open a session: scaffold the sidecar (the
// `.plumbbob/` tree of build artifacts and control files), record the baseline
// commit, and point the session at a new build. Refuses on a dirty tree (a
// clean baseline is the contract; `--allow-dirty` overrides), an existing
// session, or a non-git directory.

import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { detectGate } from '../lib/check.ts'
import { readTemplate, stampTemplate } from '../lib/templates.ts'
import { currentBranch, hasCommit, headSha, isDirtyBeyond } from '../lib/git.ts'
import {
  findRoot,
  IGNORE_FILE,
  repoSidecar,
  shownBuilds,
  shownState,
  sidecarRoot,
  buildDir,
  localDir,
  localRecordExists,
  listBuilds,
  slugify,
  beginSession,
  hasSession,
  writeIgnores,
  LOCAL_IGNORE_LINE,
  buildDirIgnoreLine,
  buildFolderIgnored,
  planCommitted,
  activeBuild,
  setGrant,
  seedTurn,
  stampTick,
  recordBranch,
  shownPath,
  stateMoved,
} from '../lib/sidecar.ts'
import { SETTINGS_SCAFFOLD, scaffoldSettings } from '../lib/settings.ts'
import { markPlan } from '../lib/planmark.ts'
import { advisory, ending, notice, printEnding, transition } from '../lib/notice.ts'

/**
 * Human-readable echo of the default check gate, stamped into the templates'
 * {{CHECK}} line.
 *
 * The gate is checkride unless a `check` setting overrides it, so settings.json
 * seeds with no `check` key at all; absence IS the default; this line says
 * that in prose where the templates need it.
 */
const CHECK_ECHO = `checkride (set a "check" key in ${SETTINGS_SCAFFOLD} to override)`

/**
 * Open a session: validate the repo, scaffold the build folder, record the
 * baseline commit.
 *
 * Refuses without a title, outside a git repo, on a commitless repo, when a
 * session is already active, and on a dirty tree (`--allow-dirty` records the
 * current HEAD anyway, with a data-loss warning). The default layout is a
 * tracked `.plumbbob/builds/<slug>/` folder that rides the branch into the PR;
 * `--local` keeps the record in an untracked `.plumbbob/local/` for repos that
 * won't carry tool folders, and leaves every tracked build beside it alone. Ends with a plan-time probe of the check gate so an unconfigured
 * repo hears about it while the human is still deciding.
 */
export async function start(cwd: string, args: ReadonlyArray<string>): Promise<number> {
  const positionals = args.filter((a) => !a.startsWith('--'))
  const allowDirty = args.includes('--allow-dirty')
  // A session under a moved root is a local one: nothing outside the repo can
  // be tracked, so its record goes in the state dir's `local/`.
  const keepLocalAsked = args.includes('--local')
  const local = keepLocalAsked || stateMoved()
  const title = (positionals[0] ?? '').trim()
  const slug = (flagValue(args, '--slug') ?? datedSlug(title)).trim()
  // Every advisory the session accrues on its way open, collected rather than
  // printed: they belong inside the one ending below, in the order found.
  const advisories: string[] = []

  // `--local` on a session already open is the plan card's way out: keep this
  // build untracked before its plan commit lands. It needs no title.
  const open = keepLocalAsked ? findRoot(cwd) : null
  if (open !== null && hasSession(open)) {
    return keepLocal(open)
  }

  if (title.length === 0) {
    process.stderr.write(
      notice({ fact: 'start needs a title', remedy: 'plumbbob start "what you are building"' }),
    )
    return 1
  }

  const root = findRoot(cwd)
  if (root === null) {
    process.stderr.write(
      notice({
        fact: 'not a git repository',
        detail: ['plumbbob records a baseline commit'],
        remedy: 'git init, then make an initial commit',
      }),
    )
    return 1
  }
  if (!hasCommit(root)) {
    process.stderr.write(
      notice({
        fact: 'this repository has no commits yet',
        remedy: 'make an initial commit, so start can record a baseline',
      }),
    )
    return 1
  }
  if (hasSession(root)) {
    process.stderr.write(
      notice({ fact: 'a session is already active here', remedy: 'plumbbob finish to close it before starting another' }),
    )
    return 1
  }
  // Under a moved root no finish commit carries a finished record, so a
  // second start would lose it: refuse before anything is written.
  if (stateMoved() && localRecordExists(root)) {
    process.stderr.write(
      notice({
        fact: `the state dir already holds a record at ${shownPath(root, localDir(root))}/`,
        detail: ['a start there would write over it, and no finish commit carries it under a moved root'],
        remedy: 'move or remove the old record first, or point PLUMBBOB_STATE_DIR at an empty directory',
      }),
    )
    return 1
  }
  // The sidecar's ignore file comes first when the folder is already here, so
  // control files an earlier session left at rest (moved into `.state/` by
  // findRoot) read as ignored rather than as a dirty tree. The file ignores
  // itself, so it dirties nothing either.
  if (existsSync(sidecarRoot(root))) writeIgnores(root)
  // The settings scaffold `setup` leaves untracked is the same file start
  // would write next, so it does not dirty the baseline; the first step
  // commit sweeps it in as it would have anyway.
  if (isDirtyBeyond(root, [SETTINGS_SCAFFOLD])) {
    if (!allowDirty) {
      process.stderr.write(
        notice({
          fact: 'the working tree is dirty',
          remedy: 'commit or stash first, or plumbbob start --allow-dirty "<title>" to record HEAD as the baseline',
        }),
      )
      return 1
    }
    advisories.push(
      advisory({
        fact: 'recording HEAD as the baseline with a dirty tree',
        detail: ['--allow-dirty'],
        remedy: 'a later revert to baseline will DISCARD the uncommitted work',
      }),
    )
  }

  if (!local && slug.length === 0) {
    process.stderr.write(
      notice({
        fact: `could not derive a build slug from "${title}"`,
        remedy: 'pass --slug <name>, or retitle with letters or digits',
      }),
    )
    return 1
  }
  if (!local && listBuilds(root).includes(slug)) {
    process.stderr.write(
      notice({
        fact: `a build named "${slug}" already exists in ${shownBuilds(root)}/`,
        remedy: 'retitle, or pass --slug <name> to choose another',
      }),
    )
    return 1
  }

  const sha = headSha(root)

  mkdirSync(sidecarRoot(root), { recursive: true })
  // beginSession writes STATE: one file that is both the session sentinel (its
  // existence means a session is live) and the active-build cursor (its single
  // line names the build every verb acts on). Point it at this build: null
  // under --local, which has no cursor. The cursor lives in STATE, not
  // settings.local.json, so that personal overlay stays purely human-owned.
  beginSession(root, local ? null : slug)
  // The branch HEAD names, so a state dir later read from another worktree of
  // this repo, which holds the same baseline, is still told apart. A detached
  // HEAD records none and clears what an earlier session left.
  recordBranch(root, currentBranch(root))
  // Scaffold the tracked settings.json ONLY when absent, and seed it EMPTY: the
  // human owns this file once it exists, so a re-start must never touch it
  // (see scaffoldSettings). A local session seeds none: a file it wrote at
  // the sidecar's top would show in a repo that tracks the folder.
  if (!local) scaffoldSettings(root)

  // `--local` writes its record into `local/`, named explicitly rather than
  // resolved, so it can never land in a tracked build's folder, and adds the
  // one line that ignores that folder; a finished local record there is
  // written over, since its finish commit's body carries it. The default
  // plants a tracked `builds/<slug>/` folder (the build's record [intent,
  // build-log, checkpoints] rides its branch into the PR) and the ignore file
  // covers only the machine's folder and a person's own files. Either way the
  // lines go in the worktree's own file, never in the shared info/exclude, so
  // no other checkout is touched. The slug is date-prefixed when derived (see
  // datedSlug) and validated unique above; the CLI refuses a collision, never
  // auto-suffixes.
  const dir = local ? localDir(root) : buildDir(root, slug)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'checkpoints'), `baseline ${sha}\n`)
  writeFileSync(join(dir, 'intent.md'), stampBuild(readTemplate('intent.md'), title))
  writeFileSync(join(dir, 'build-log.md'), stampBuild(readTemplate('build-log.md'), title))
  writeIgnores(root, local ? [LOCAL_IGNORE_LINE] : [])
  const intentLocation = shownPath(root, join(dir, 'intent.md'))

  // The plan's entry stamp for the checkpoint latch: set TICK to the current
  // TURN, so `checkpoint --plan` only lands once the harness ledger records a
  // human turn after this moment. Skipped when TURN is absent: a hookless host
  // grows no ledger and the latch stays dormant, which also covers a first
  // session where the hook has never ticked; that one plan commit stays
  // guidance-governed, unless the host says its hook is live (seedTurn). Any
  // GRANT file lying around predates this session (a
  // legitimate one is minted by a `/build` prompt, which never runs `start`);
  // clear it so a stale grant can't self-approve this session's plan; a
  // grant's lifetime is one turn.
  setGrant(root, null)
  seedTurn(root)
  stampTick(root, local ? null : slug)
  // The plan mark starts at the scaffold: every later read of intent.md is
  // measured against the plan as the CLI last knew it sanctioned.
  markPlan(root, local ? null : slug)


  // The tracked layout plants `builds/<slug>/` to ride the branch into the PR,
  // but a repo whose own ignore file covers `.plumbbob/` overrides that, and
  // an explicit `git add` of an ignored folder is a hard error. Detect it here,
  // once, so the record-only mode (plan/finish commits land empty; their bodies
  // carry the record, the files stay untracked) is a known mode from the start
  // rather than a surprise at the first `checkpoint --plan`. A local record is
  // ignored by design, so there the probe runs the other way: a repo that
  // tracks the sidecar's ignore file keeps it untouched, and if it lacks the
  // local line git sees the record. Guidance only, and the session is already
  // open: a probe hiccup stays silent rather than half-crashing a scaffolded
  // session.
  if (local && !buildFolderIgnored(root, null)) {
    advisories.push(
      advisory({
        fact: `git sees ${shownPath(root, localDir(root))}/`,
        detail: [`the tracked ${shownPath(root, join(repoSidecar(root), IGNORE_FILE))} has no local line`, 'plumbbob never edits a tracked copy'],
        remedy: `add ${LOCAL_IGNORE_LINE} to ${shownPath(root, join(repoSidecar(root), IGNORE_FILE))} and commit it, so the local record stays out of git`,
      }),
    )
  }
  if (!local && buildFolderIgnored(root, slug)) {
    advisories.push(
      advisory({
        fact: `this repo gitignores ${shownState(root)}/`,
        detail: ['the build folder cannot ride the branch', 'plan and finish commits will be record-only'],
        remedy: `unignore ${shownBuilds(root)}/ before the first checkpoint to keep the record in the tree`,
      }),
    )
  }

  // The plan-time gate probe: if checkride sees no code checks here, say so
  // NOW (while the human is still deciding) instead of at the first
  // checkpoint, where the gate either refuses a vacuous run or, worse, greens
  // on the always-on repo checks alone. Guidance only: it never changes the
  // exit code, and a configured `check` or a probe hiccup stays silent.
  const gate = await detectGate(root)
  if (gate.configured === null && !gate.detected) {
    advisories.push(
      advisory({
        fact: 'the check gate sees no code checks in this repo',
        detail: ['checkride detected no tools', 'checkpoints gate on it and would green vacuously'],
        remedy: `add {"check": "npm test"} to ${SETTINGS_SCAFFOLD} while you are still planning`,
      }),
    )
  }

  // No pointer: the plan skill owns the turn that follows, and there is no step
  // yet to aim at, so the ending closes on the remedy line that says where to
  // frame the build.
  printEnding(root, {
    tier: 'driver',
    render: 'start',
    text: ending({
      lead: transition({
        label: 'Session',
        fact: `started "${title}"`,
        detail: [`baseline ${sha.slice(0, 9)}`],
        remedy: `frame and decide in ${intentLocation}, then build a step`,
      }),
      advisories,
    }),
  })
  return 0
}

/**
 * Derive a `YYYY-MM-DD-<slug>` build slug from the title (local time).
 *
 * The date prefix makes `builds/` sort chronologically under `listBuilds`'
 * plain lexical sort: ordering by construction, not by titling convention. An
 * explicit `--slug` bypasses this and stays verbatim: the CLI never rewrites
 * what the caller chose. An untitleable title yields `''` so the empty-slug
 * guard fires instead of minting a date-only slug.
 */
function datedSlug(title: string): string {
  const base = slugify(title)
  if (base.length === 0) return ''
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${base}`
}

/**
 * Keep an open session untracked: `plumbbob start --local` typed while a build
 * is open and its plan not yet committed, the way out the plan card offers
 * (D117 (publish-on-the-card)).
 *
 * It adds the build's folder to the sidecar's ignore file, so the plan and
 * finish commits land record-only and the folder never rides the branch,
 * while every other build beside it stays tracked and no other checkout is
 * touched. The folder keeps its place and its slug; only git's view of it
 * changes. Refuses once the plan has landed, since the folder is in a commit
 * by then and an ignore line cannot take it back.
 */
function keepLocal(root: string): number {
  if (planCommitted(root)) {
    process.stderr.write(
      notice({
        fact: 'this session can no longer be kept local',
        detail: ['its plan is already committed with the build folder'],
        remedy: 'plumbbob finish to close it before starting another',
      }),
    )
    return 1
  }
  const slug = activeBuild(root)
  writeIgnores(root, [slug === null ? LOCAL_IGNORE_LINE : buildDirIgnoreLine(slug)])
  printEnding(root, {
    tier: 'driver',
    render: 'start',
    text: ending({
      lead: transition({
        label: 'Session',
        fact: 'kept local',
        detail: ['the build folder is ignored in this worktree', 'the plan and finish commits land record-only'],
        remedy: 'plumbbob handoff --plan to show the plan card again',
      }),
    }),
  })
  return 0
}

/**
 * Read the value that follows a `--flag` in argv (for example `--slug my-build`), or
 * undefined when the flag is absent or trails with no value.
 */
function flagValue(args: ReadonlyArray<string>, flag: string): string | undefined {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : undefined
}

/**
 * Stamp a build template's `{{TITLE}}`/`{{CHECK}}`: the check is always the
 * echo constant, since an absent `check` setting IS the checkride default.
 */
function stampBuild(template: string, title: string): string {
  return stampTemplate(template, { TITLE: title, CHECK: CHECK_ECHO })
}
