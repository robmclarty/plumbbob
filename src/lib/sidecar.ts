// The .plumbbob/ sidecar: plumbbob's control directory beside the code. Control
// state lives in flat files (bare numbers, plain path lists, one-line markers) so
// shell hooks can read it with a grep and no markdown parsing. Functional and
// procedural, node builtins only.
//
// Two planes share the directory: the tracked ARTIFACT plane (settings.json and
// each build's `builds/<slug>/` folder: intent, build-log, checkpoints, report,
// and the `reach.json` atis answered into when it is on PATH),
// which rides its branch into the PR, and the git-ignored CONTROL plane, which
// stays per-worktree and never commits. Every control file only the CLI and the
// hooks touch (STATE, the turn ledger, the relay record, and each build's
// in-flight markers) lives in one folder, `.state/`, a build's markers at
// `.state/builds/<slug>/`; the files a person reads or edits (the personal
// settings overlay, the detail file) stay where a person looks.
//
// STATE is the session sentinel AND the active-build cursor: its EXISTENCE means
// "a session is active", and its CONTENT names the build that session is on: the
// two reinforce each other (a session is always on some build; the cursor is
// meaningless without a session). Content is empty under --local / no build.
// hasSession stays existence-only; activeBuild reads the content. Homing the
// cursor here (not in settings.local.json) keeps that overlay purely
// human-owned (check/auto): the tool only ever reads it, never rewrites it. The
// phase the dashboard shows (DESIGN/BUILD/SPIKE) is derived, not stored: BUILD ⇔
// a STEP is in flight, SPIKE ⇔ the SPIKE marker is present, otherwise DESIGN.

import { existsSync, readdirSync, readFileSync, writeFileSync, appendFileSync, rmSync, mkdirSync, renameSync, linkSync, lstatSync, unlinkSync, realpathSync, copyFileSync, constants } from 'node:fs'
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { currentBranch, findRepoRoot, ignoredPaths, isCommit, isIgnored, isTracked, trackedPaths } from './git.ts'

/**
 * The sidecar folder's name, repo-relative. The one place the name is spelled;
 * a caller that compares or stages a repo-relative path reads it from here.
 */
export const DIRNAME = '.plumbbob'

/**
 * The variable that moves the state's root out of the work tree. A driver
 * exports it on the process, so the shim's calls, the model's session and the
 * hooks all read the same value; there is no flag, since no later verb could
 * find what a flag set.
 */
export const STATE_DIR_ENV = 'PLUMBBOB_STATE_DIR'

/** The variable's value as given, or null when it is unset or blank. */
function stateDirGiven(): string | null {
  const value = process.env[STATE_DIR_ENV]
  return value === undefined || value.trim() === '' ? null : value
}

/**
 * Whether the state's root has moved: the variable is set. A session under a
 * moved root is a local one, writes no ignore file and no settings, and is
 * found from the variable rather than by walking up the tree.
 */
export function stateMoved(): boolean {
  return stateDirGiven() !== null
}

/**
 * Where the session's state lives: `<root>/.plumbbob`, or the directory the
 * variable names, a relative value resolved against the repo root.
 *
 * Every control and build path is built on this one function, so moving the
 * state is a change here and nowhere else. A value inside the work tree is
 * refused before any verb runs (`stateDirProblem`).
 */
export function sidecarRoot(root: string): string {
  const given = stateDirGiven()
  return given === null ? join(root, DIRNAME) : resolve(root, given)
}

/**
 * The repo's own sidecar folder: `<root>/.plumbbob`, which holds the team's
 * settings and project agents.
 *
 * It stays in the repo when the state moves, because the check command and
 * the agents are the team's and belong to the code, not to one task's session.
 */
export function repoSidecar(root: string): string {
  return join(root, DIRNAME)
}

/**
 * How a path under the state is named where a person or an agent reads it:
 * repo-relative by default, and under a moved root the variable's value as
 * given joined to the path inside it. A file outside the repo has no relative
 * form from it, and an absolute path differs between a container and its
 * host, so the value given is the one view the reader shares with whoever ran
 * the verb. Forward slashes, the way a link writes one.
 */
export function shownPath(root: string, path: string): string {
  const given = stateDirGiven()
  if (given !== null) {
    const inside = relative(sidecarRoot(root), path)
    if (inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) {
      return posix.join(toPosix(given), toPosix(inside))
    }
  }
  return toPosix(relative(root, path))
}

/** The state's folder as `shownPath` names it: `.plumbbob` by default, the variable's value as given when the root has moved. */
export function shownState(root: string): string {
  return shownPath(root, sidecarRoot(root))
}

/** The folder that holds the build folders, as `shownPath` names it. */
export function shownBuilds(root: string): string {
  return shownPath(root, join(sidecarRoot(root), 'builds'))
}

/** A path with forward slashes. */
function toPosix(path: string): string {
  return path.split(sep).join('/')
}

/**
 * A path with every symlink on the way resolved, whether or not it exists:
 * the nearest ancestor that exists is resolved and the missing tail put back.
 */
function realPath(path: string): string {
  let at = path
  for (;;) {
    try {
      return join(realpathSync(at), relative(at, path))
    } catch {
      const up = dirname(at)
      if (up === at) return path
      at = up
    }
  }
}

/**
 * Why the state under a moved root may not be used from this repo, or null
 * when it may (and always when the root has not moved).
 *
 * `inside`: the variable names a folder inside the work tree, which reopens
 * the question of who ignores it. `baseline`: the session there recorded a
 * baseline commit this repo does not hold, so it is another repo's. `branch`:
 * the session was started on a branch other than the one this worktree is on,
 * since worktrees of one repo hold each other's baselines; a detached `HEAD`
 * on either side names no branch, and the baseline alone decides.
 */
export type StateDirProblem =
  | { readonly kind: 'inside'; readonly dir: string }
  | { readonly kind: 'baseline'; readonly dir: string; readonly baseline: string }
  | { readonly kind: 'branch'; readonly dir: string; readonly recorded: string; readonly here: string }

/**
 * The first reason the moved state may not be used here, or null. Costs no
 * filesystem or git call when the root has not moved.
 */
export function stateDirProblem(root: string): StateDirProblem | null {
  if (!stateMoved()) return null
  const dir = sidecarRoot(root)
  if (stateDirInside(root)) return { kind: 'inside', dir }
  if (!hasSession(root)) return null
  const baseline = recordedBaseline(root)
  if (baseline !== null && !isCommit(root, baseline)) return { kind: 'baseline', dir, baseline }
  const recorded = readBranch(root)
  const here = recorded === null ? null : currentBranch(root)
  if (recorded !== null && here !== null && recorded !== here) return { kind: 'branch', dir, recorded, here }
  return null
}

/**
 * Whether a moved root sits inside the work tree, the repo root itself
 * included, with symlinks resolved on both sides. Filesystem only, so the
 * hooks can ask it without a git call.
 */
function stateDirInside(root: string): boolean {
  if (!stateMoved()) return false
  const real = realPath(sidecarRoot(root))
  const top = realPath(root)
  return real === top || real.startsWith(`${top}${sep}`)
}

/** The baseline commit the session's record names, or null when it names none. */
function recordedBaseline(root: string): string | null {
  try {
    const line = readFileSync(checkpointsPath(root), 'utf8')
      .split('\n')
      .find((l) => l.startsWith('baseline '))
    const sha = line?.slice('baseline '.length).trim() ?? ''
    return sha.length > 0 ? sha : null
  } catch {
    return null
  }
}

/**
 * BRANCH: the branch `HEAD` named when `start` opened the session, a marker of
 * its own so no other file's format changes. Absent when `HEAD` was detached.
 */
export function branchPath(root: string): string {
  return join(controlDir(root), 'BRANCH')
}

/**
 * Record the branch the session opens on, or clear an older record when
 * `HEAD` is detached, so a branch a finished session left cannot speak for
 * this one.
 */
export function recordBranch(root: string, branch: string | null): void {
  if (branch === null) {
    rmSync(branchPath(root), { force: true })
  } else {
    writeControl(branchPath(root), `${branch}\n`)
  }
}

/** The branch the session opened on, or null when none was recorded. */
function readBranch(root: string): string | null {
  try {
    const name = readFileSync(branchPath(root), 'utf8').trim()
    return name.length > 0 ? name : null
  } catch {
    return null
  }
}

/**
 * The tracked artifact plane's root: `.plumbbob/builds/`, one folder per build.
 *
 * Each build owns a self-contained `builds/<slug>/` folder that rides its branch
 * into the PR; intent.md, build-log.md, checkpoints, and report.md live inside it.
 * The build's in-flight markers live apart, under `markerDir`.
 */
function buildsDir(root: string): string {
  return join(sidecarRoot(root), 'builds')
}

/**
 * One build's folder: `.plumbbob/builds/<slug>`.
 */
export function buildDir(root: string, slug: string): string {
  return join(buildsDir(root), slug)
}

// The folder a `--local` session keeps its record in, beside `builds/`.
const LOCAL_DIRNAME = 'local'

/**
 * A `--local` session's record: `.plumbbob/local/`, the same files a build's
 * folder holds, kept out of git by one ignore line. A session is local because
 * this folder holds its record while the cursor names no build, so a local
 * session never resolves to a tracked build beside it, even the only one.
 */
export function localDir(root: string): string {
  return join(sidecarRoot(root), LOCAL_DIRNAME)
}

/**
 * Whether `local/` already holds a record: the plan or the checkpoints ledger
 * of an earlier `--local` session, open or finished.
 */
export function localRecordExists(root: string): boolean {
  return holdsRecord(localDir(root))
}

/** Whether `dir` holds a build record: its plan or its checkpoints ledger. */
function holdsRecord(dir: string): boolean {
  return existsSync(join(dir, 'intent.md')) || existsSync(join(dir, 'checkpoints'))
}

// The folder inside `local/` that finished local records are filed under.
const DONE_DIRNAME = 'done'

/**
 * File a finished `--local` session's record away: every entry of `local/`
 * but the `done/` folder itself moves into `local/done/<name>/`, so the next
 * local start finds `local/` empty and the finished record keeps a folder of
 * its own, under the one ignore line `local/` already has.
 *
 * `name` is the folder's name as the caller derived it; a folder of that name
 * already there gets `-2`, `-3` and so on, since a finished record is never
 * filed over another. Each entry moves only where nothing is, and one that
 * will not move stays in `local/`, where the next local start refuses over
 * it. Returns the folder the record went to, or null when `local/` holds no
 * record to file (a record an older plumbbob left flat at the sidecar's top
 * is `doctor --migrate`'s to move first).
 */
export function fileLocalRecord(root: string, name: string): string | null {
  const local = localDir(root)
  if (!holdsRecord(local)) return null
  const done = join(local, DONE_DIRNAME)
  let folder = join(done, name)
  for (let n = 2; existsSync(folder); n += 1) folder = join(done, `${name}-${n}`)
  let entries: ReadonlyArray<string>
  try {
    entries = readdirSync(local).filter((entry) => entry !== DONE_DIRNAME)
  } catch {
    return null
  }
  let moved = false
  for (const entry of entries) {
    if (moveIfAbsent(join(local, entry), join(folder, entry))) moved = true
  }
  return moved ? folder : null
}

/**
 * A `YYYY-MM-DD-<slug>` name from a build's title (local time), or `''` when
 * the title holds no letter or digit.
 *
 * The date prefix makes a plain lexical sort chronological: `start` names a
 * build's folder this way, and `finish` names the folder a local record is
 * filed under the same way.
 */
export function datedSlug(title: string): string {
  const base = slugify(title)
  if (base.length === 0) return ''
  return `${today()}-${base}`
}

/** Today's date as `YYYY-MM-DD`, local time. */
export function today(): string {
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * The record files a `--local` session wrote flat at the sidecar's top before
 * it had a folder of its own: the names `doctor --migrate` moves into
 * `local/`. The spike reports and the evidence folder go with them, read from
 * the listing.
 */
const FLAT_RECORD_FILES: ReadonlyArray<string> = [
  'intent.md',
  'build-log.md',
  'checkpoints',
  'research.md',
  'plan.json',
  'stats.json',
  'report.md',
  'reach.json',
  'harness.json',
  'evidence',
]

/**
 * The record files sitting flat at the sidecar's top, by name, in the order
 * they move: what an old `--local` session (or the layout from before
 * `builds/`) left there. Empty when none is there.
 */
export function flatRecord(root: string): ReadonlyArray<string> {
  let top: ReadonlyArray<string>
  try {
    top = readdirSync(sidecarRoot(root))
  } catch {
    return []
  }
  const spikes = top.filter((name) => /^spike-\d\d-.+\.md$/.test(name)).sort()
  return [...FLAT_RECORD_FILES.filter((name) => top.includes(name)), ...spikes]
}

/**
 * Move an old `--local` session's flat record into `local/`: each file to the
 * same name there, only when nothing is there yet. Returns the names that
 * moved; a name whose destination is taken stays where it is, so nothing is
 * overwritten and nothing is lost. `doctor --migrate` calls it; no read path
 * does, since a flat record reads in place until then.
 */
export function moveFlatRecord(root: string): ReadonlyArray<string> {
  const moved: string[] = []
  for (const name of flatRecord(root)) {
    if (moveIfAbsent(join(sidecarRoot(root), name), join(localDir(root), name))) moved.push(name)
  }
  return moved
}

// The machine's folder inside the sidecar. Spelled with a leading dot, not
// `state`, because `STATE` already sits beside it and macOS folds case.
const CONTROL_DIRNAME = '.state'

/**
 * The machine's folder: `.plumbbob/.state`, where every file only the CLI and
 * the hooks touch lives, sorted there by who reads it. The session's own files
 * sit at its top; each build's in-flight markers sit under `builds/<slug>/`.
 */
export function controlDir(root: string): string {
  return join(sidecarRoot(root), CONTROL_DIRNAME)
}

/**
 * Where plumbbob keeps the output of the check runs it makes itself:
 * `.state/check/`, beside the session's other machine files and covered by
 * the same ignore line. The built-in gate, the summary recorded for a
 * configured command, and the proof run all write here; the `.check/` folder
 * at the repo root belongs to the repo's own check tool.
 */
export function checkOutDir(root: string): string {
  return join(controlDir(root), 'check')
}

/**
 * Where a build's in-flight markers live: `.state/builds/<slug>/` for the
 * resolved build, else `.state/` itself, which covers the `--local` layout and
 * any no-cursor, no-build repo.
 *
 * `slug` follows the same resolution as the record's paths: omit it and the
 * build resolves from the cursor and the sole-build rule, pass `null` for no
 * build.
 */
export function markerDir(root: string, slug?: string | null): string {
  const resolved = slug === undefined ? activeBuild(root) : slug
  return resolved === null ? controlDir(root) : join(controlDir(root), 'builds', resolved)
}

/**
 * Write one control file, making its folder first: a build's marker folder
 * under `.state/` exists only once something has been written there.
 */
export function writeControl(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

// The session's own control files, at the top of `.state/`.
const SESSION_FILES: ReadonlyArray<string> = ['STATE', 'TURN', 'GRANT', 'RUN', 'PROMPT', 'INVOKED', 'RELAY']

// A build's in-flight markers, under `.state/builds/<slug>/`, or at the top of
// `.state/` when no build is named.
const MARKER_FILES: ReadonlyArray<string> = ['STEP', 'SEAM', 'SPIKE', 'TICK', 'PAUSE', 'STOP', 'MARK', 'BASE', 'handoff.json']

/**
 * Move a sidecar written in the old layout into `.state/`: each control file
 * at the sidecar's top and each marker in every build folder goes to its new
 * path, but only when nothing is there yet. The first verb to run does it.
 *
 * Nothing is overwritten and nothing is deleted: a file
 * whose destination already exists stays where it is, and a move that fails
 * leaves its file in place. Every verb runs this where it finds its root, so
 * the pass must be cheap: one directory listing of the sidecar answers whether
 * there is anything to do. The build folders are walked only when the top holds
 * an old control file, or when `builds/` sits there with no `.state/` beside
 * it yet; the pass then makes `.state/`, an empty folder git never sees, so
 * the walk is not repeated. A detail file left flat at the top goes into the
 * folder of the record it was written for (`moveFlatDetail`). Idempotent: a
 * second pass finds nothing to move. Returns whether the pass had anything to
 * do, so a caller that may run git can write the ignore file that covers
 * `.state/` in the same pass; a flat detail file that has nowhere to go is
 * not something to do.
 */
export function migrateLayout(root: string): boolean {
  let top: ReadonlyArray<string>
  try {
    top = readdirSync(sidecarRoot(root))
  } catch {
    return false
  }
  const flat = [...SESSION_FILES, ...MARKER_FILES].filter((name) => top.includes(name))
  const buildsUnmoved = top.includes('builds') && !top.includes(CONTROL_DIRNAME)
  const flatDetail = top.includes(DETAIL_FILE)
  if (flat.length === 0 && !buildsUnmoved && !flatDetail) return false
  if (flat.length === 0 && !buildsUnmoved) return moveFlatDetail(root)
  for (const name of flat) {
    moveIfAbsent(join(sidecarRoot(root), name), join(controlDir(root), name))
  }
  for (const slug of listBuilds(root)) {
    for (const name of MARKER_FILES) {
      moveIfAbsent(join(buildDir(root, slug), name), join(controlDir(root), 'builds', slug, name))
    }
  }
  try {
    mkdirSync(controlDir(root), { recursive: true })
  } catch {
    // A read-only tree: the next verb walks again, and still moves nothing.
  }
  // After the cursor has moved, since the cursor says whose the file is.
  if (flatDetail) moveFlatDetail(root)
  return true
}

// The detail file's name, in a build's folder and, left by an earlier
// plumbbob, flat at the sidecar's top.
const DETAIL_FILE = 'detail.md'

/**
 * Move a detail file an earlier plumbbob left flat at the sidecar's top into
 * the folder of the record it was written for: the build the cursor names, or
 * the local record of a `--local` session. It moves only into a folder that is
 * there and only when that folder holds no detail file yet; with no session to
 * say whose it is, it stays where it is. Returns whether it moved.
 */
function moveFlatDetail(root: string): boolean {
  const from = join(sidecarRoot(root), DETAIL_FILE)
  const cursor = readCursor(root)
  if (cursor === null && !localSession(root)) return false
  const to = detailPath(root, cursor)
  if (to === from || !existsSync(dirname(to))) return false
  return moveIfAbsent(from, to)
}

/**
 * The control files still at their old paths, repo-relative: each one a file
 * of the same name already holds the new path for, which `migrateLayout`
 * leaves where it is. They mean two layouts are live on one repo, most often
 * an older plumbbob on another host that opened a session the old way; this
 * CLI reads `.state/` and nothing merges them.
 */
export function controlInBothLayouts(root: string): ReadonlyArray<string> {
  const both = (from: string, to: string): boolean => existsSync(from) && existsSync(to)
  const found = [...SESSION_FILES, ...MARKER_FILES]
    .filter((name) => both(join(sidecarRoot(root), name), join(controlDir(root), name)))
    .map((name) => shownPath(root, join(sidecarRoot(root), name)))
  for (const slug of listBuilds(root)) {
    for (const name of MARKER_FILES) {
      if (both(join(buildDir(root, slug), name), join(controlDir(root), 'builds', slug, name))) {
        found.push(shownPath(root, join(buildDir(root, slug), name)))
      }
    }
  }
  // A detail file written flat after the move, by a model on older skill
  // text, beside the copy in the build's folder that this CLI reads.
  const flatDetail = join(sidecarRoot(root), DETAIL_FILE)
  const builtDetail = detailPath(root)
  if (builtDetail !== flatDetail && both(flatDetail, builtDetail)) found.push(shownPath(root, flatDetail))
  return found
}

/**
 * Move `from` to `to` when `from` is there and `to` is not, and return whether
 * it moved. Best-effort: a move that throws leaves the file where it was,
 * which a later pass retries.
 *
 * A file takes its destination atomically: it is linked there, which fails
 * when anything is already at that name, and only then unlinked from its old
 * path, so a file written to the destination after a check and before the
 * move is never replaced, as a rename would replace it. Where the filesystem
 * refuses a hard link, the file is copied instead, by a copy that likewise
 * fails when anything is at the destination. A folder is renamed, which can
 * replace an empty folder at most and fails over a full one or a file.
 */
export function moveIfAbsent(from: string, to: string): boolean {
  try {
    const folder = lstatSync(from).isDirectory()
    mkdirSync(dirname(to), { recursive: true })
    if (folder) {
      if (existsSync(to)) return false
      renameSync(from, to)
    } else {
      placeAbsent(from, to)
      unlinkSync(from)
    }
    return true
  } catch {
    // The file stays at its old path, or at both if only the unlink failed;
    // nothing is lost.
    return false
  }
}

/**
 * Put a copy of the file `from` at `to`, throwing when anything is already
 * there: a hard link, or a copy made exclusively where the filesystem refuses
 * links. A link refused because the name is taken is not retried as a copy.
 */
function placeAbsent(from: string, to: string): void {
  try {
    linkSync(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw error
    copyFileSync(from, to, constants.COPYFILE_EXCL)
  }
}

/**
 * The repo root above `cwd`, with its sidecar moved to the current layout
 * first, or null outside a git repo.
 *
 * The verbs that find their root through git call this in place of
 * `findRepoRoot`, so the first verb to run after an upgrade moves the
 * session's control files before it reads one, and writes the ignore file
 * that keeps the moved files out of `git status`. The old `info/exclude`
 * lines name the old paths, so without it a repo at rest would read as dirty
 * to `start` the moment its leftovers moved.
 */
export function findRoot(cwd: string): string | null {
  const root = findRepoRoot(cwd)
  if (root === null) return null
  const moved = migrateLayout(root)
  // A flat detail file keeps its ignore line for as long as it is there, not
  // only on the pass that moved something: one written after the move would
  // otherwise ride the next step commit.
  const flatDetail = existsSync(join(sidecarRoot(root), DETAIL_FILE))
  if (moved || flatDetail || controlUncovered(root)) writeIgnores(root, flatDetail ? [FLAT_DETAIL_LINE] : [])
  return root
}

/**
 * Whether the machine's folder is there with no ignore line for it yet: the
 * state a git-free hook leaves when it is the first to run after an upgrade,
 * since it moves the files and may not write the ignore file. Read from the
 * file's text alone, so the usual case, a file that already holds the line,
 * costs one read and no git call. Never under a moved root, where nothing is
 * written.
 */
function controlUncovered(root: string): boolean {
  if (stateMoved() || !existsSync(controlDir(root))) return false
  return absentLines(readIgnores(root), [CONTROL_LINE]).length > 0
}

/**
 * Derive a filesystem-safe slug from a build title.
 *
 * Lowercased, every run of non-alphanumerics collapsed to a single hyphen,
 * trimmed of leading/trailing hyphens. The CLI stays dumb and explicit:
 * collision handling belongs to the caller (`start` refuses an existing slug
 * rather than silently suffixing `-2`, and prepends the `YYYY-MM-DD-` date that
 * keeps `listBuilds`' lexical sort chronological). A title with no alphanumerics
 * yields `''`, which the caller must reject or override.
 */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * The Conventional-Commit scope for a build: its slug with the `YYYY-MM-DD-`
 * date prefix `start` prepends stripped off.
 *
 * `2026-07-18-escape-hatch` yields the human-meaningful `escape-hatch`. Null
 * when no build resolves (`--local`, or a slug that is nothing but a date); the
 * caller then omits the `(scope)` segment, which Conventional Commits permit.
 */
export function buildScope(slug: string | null): string | null {
  if (slug === null) {
    return null
  }
  const stripped = slug.replace(/^\d{4}-\d{2}-\d{2}-/, '')
  return stripped.length > 0 ? stripped : null
}

/**
 * Existing build slugs: the directory names under `builds/`, sorted.
 *
 * Empty when `builds/` is absent (a `--local` repo, or before the first tracked
 * `start`).
 */
export function listBuilds(root: string): ReadonlyArray<string> {
  try {
    return readdirSync(buildsDir(root), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

/**
 * Resolve which build a verb acts on: an explicit `--build <slug>` flag → the
 * cursor in STATE → null for an open session whose record is local → the sole
 * build in `builds/` → null (the caller then refuses with a hint).
 *
 * One-active-per-worktree holds by construction: the cursor is STATE's
 * single-line content, so it can never point at two builds.
 */
export function activeBuild(root: string, flag?: string): string | null {
  if (flag !== undefined && flag.length > 0) return flag
  const cursor = readCursor(root)
  if (cursor !== null) return cursor
  // A local session is on no build: it never borrows a tracked build beside
  // it. With no session open the sole build still answers.
  if (localSession(root)) return null
  const builds = listBuilds(root)
  return builds.length === 1 ? (builds[0] ?? null) : null
}

/**
 * Whether the open session is a local one: its cursor names no build and its
 * record sits in `local/`, or flat at the sidecar's top where an older
 * plumbbob put it. A verb that would ask which build to act on reads the
 * local record instead.
 */
export function localSession(root: string): boolean {
  return hasSession(root) && readCursor(root) === null && (holdsRecord(localDir(root)) || holdsRecord(sidecarRoot(root)))
}

/**
 * STATE's content (the active-build cursor) or null when it names no build.
 *
 * Empty means "no build" (--local, or a session whose cursor is unset), so
 * activeBuild falls through to the local record, then the sole-build rule. The literal value `active`
 * is reserved and reads as unset: a legacy STATE layout wrote it as a bare
 * sentinel (the cursor lived elsewhere then), and treating it as a cursor would
 * send the tool chasing a build named "active". No derived slug collides with it
 * (they carry a YYYY-MM-DD- prefix).
 */
function readCursor(root: string): string | null {
  let content: string
  try {
    content = readFileSync(statePath(root), 'utf8').trim()
  } catch {
    return null
  }
  return content.length > 0 && content !== 'active' ? content : null
}

/**
 * The build a verb should act on, plus its argv with the `--build <slug>` pair
 * stripped.
 *
 * Every verb resolves through this: an explicit `--build <slug>` wins, else the
 * cursor / sole-build fallback of `activeBuild`. `rest` matters because the slug
 * is a bare token: scanning positionals on the raw argv would let it masquerade
 * as a step number or a spike slug, so callers scan `rest` instead.
 */
export function resolveBuild(
  root: string,
  args: ReadonlyArray<string>,
): { readonly build: string | null; readonly rest: ReadonlyArray<string> } {
  const i = args.indexOf('--build')
  if (i === -1) return { build: activeBuild(root), rest: args }
  return { build: activeBuild(root, args[i + 1]), rest: [...args.slice(0, i), ...args.slice(i + 2)] }
}

/**
 * The STATE file: session sentinel and active-build cursor in one.
 */
export function statePath(root: string): string {
  return join(controlDir(root), 'STATE')
}

/**
 * Where a build's record lives: the `builds/<slug>/` folder for the resolved
 * build, else the local record's folder.
 *
 * `slug` is the value the verb already resolved via `resolveBuild`/`activeBuild`;
 * omit it and the dir resolves from the cursor (the default the
 * executor-agnostic path reads lean on). A `null` slug names `local/`, which
 * covers the `--local` layout and any no-cursor/no-build repo, so the path
 * reads stay stable even before a record exists or when a "no active session"
 * guard is about to fire. The one exception is a record an older plumbbob
 * left flat at the sidecar's top with nothing in `local/`: it is read where
 * it is, so a session caught mid-step by the upgrade keeps working until
 * `doctor --migrate` moves it.
 */
function artifactDir(root: string, slug?: string | null): string {
  const resolved = slug === undefined ? activeBuild(root) : slug
  if (resolved !== null) return buildDir(root, resolved)
  const local = localDir(root)
  return !holdsRecord(local) && holdsRecord(sidecarRoot(root)) ? sidecarRoot(root) : local
}

/**
 * The resolved build's artifact folder: the `builds/<slug>/` dir for the active
 * build, or `local/` under `--local`/no-cursor.
 *
 * Public so the plan-approval commit can stage exactly this build's scaffold and
 * nothing else; `slug` follows the same resolution as the path helpers above.
 */
export function buildFolder(root: string, slug?: string | null): string {
  return artifactDir(root, slug)
}

/**
 * Whether git ignores the build's record here: the probe `checkpoint --plan`
 * acts on, since an ignored record lands its plan commit record-only.
 *
 * A build's folder is probed as a folder, which a build kept local after it
 * opened has its own ignore line for. A `--local` session's record is probed
 * through its `intent.md`, since `local/` may not exist yet for git to call a
 * folder, and a record an older plumbbob left flat at the sidecar's top can
 * only be probed file by file. A repo whose own ignore rules cover
 * `.plumbbob/`, or the blanket line an earlier `--local` start wrote to
 * info/exclude, reads as ignored either way.
 *
 * Best-effort: a probe that throws (a fatal `git check-ignore`) reads as not
 * ignored, so a caller only warning about it stays quiet rather than crashing.
 * Under a moved root the record is outside the tree and always reads as
 * ignored.
 */
export function buildFolderIgnored(root: string, slug?: string | null): boolean {
  // Under a moved root the record sits outside the tree, where git never sees
  // it: record-only, like any local session.
  if (stateMoved()) return true
  const resolved = slug === undefined ? activeBuild(root) : slug
  const folder = artifactDir(root, resolved)
  try {
    return isIgnored(root, resolved === null ? join(folder, 'intent.md') : folder)
  } catch {
    return false
  }
}

/**
 * Whether the build's plan has landed: a `plan <sha>` line in its checkpoints
 * ledger, which only `checkpoint --plan` writes. A missing ledger reads as not
 * landed.
 */
export function planCommitted(root: string, slug?: string | null): boolean {
  try {
    return readFileSync(checkpointsPath(root, slug), 'utf8')
      .split('\n')
      .some((line) => line.startsWith('plan '))
  } catch {
    return false
  }
}

/**
 * The SPIKE marker: a single-purpose presence flag, like SEAM/STEP.
 *
 * Written by `spike` on open, removed on `spike done`. Its existence is the one
 * signal the dashboard and the spike gates read to know "a spike is active".
 */
export function spikePath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'SPIKE')
}

/**
 * SEAM: the in-flight step's edit grant: a plain list of the paths the step may
 * touch, one per line, so the hooks read it with a grep and no markdown parsing.
 */
export function seamPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'SEAM')
}

/**
 * Remove the SEAM marker: `abandon` drops the in-flight step's edit grant, the
 * same clear `checkpoint` and `revert` do inline. Homed here so a verb not
 * sanctioned to delete on its own can still return to the boundary; absent is a
 * no-op.
 */
export function clearSeam(root: string, slug?: string | null): void {
  rmSync(seamPath(root, slug), { force: true })
}

/**
 * STEP: the number of the step in flight, a bare number in a flat file.
 */
export function stepPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'STEP')
}

/**
 * Remove the STEP marker alongside SEAM, dropping the build back to the DESIGN
 * boundary; absent is a no-op.
 */
export function clearStep(root: string, slug?: string | null): void {
  rmSync(stepPath(root, slug), { force: true })
}

/**
 * PAUSE: which card the human has already read, so a later `handoff` prints
 * the one line that points back at it instead of the card. It holds a step
 * number once that step's pause card has shown (`2`), or `landed 2` once the
 * boundary step 2 landed on has shown, `landed 2 answered` when that landing
 * answered step 2's pause card.
 *
 * It records that a card showed, never what the card said: a later turn that
 * changes the work is the model's reply, and the card comes back only on
 * request (D110 (reply-after-the-card)). The one thing it keeps of the card
 * is the plan it showed as edited, `2 plan:<hash>`, so a plan edited after
 * the card showed brings the card back with its `plan` row.
 *
 * Before the plan is decided it may hold `plan <hash>`: the plan card has
 * shown and waits for its reply, which a fresh session can only learn from
 * here, and the hash is the plan it showed, so a plan edited since is not
 * approved unread (D171 (plan-reply-on-disk)). `readPause` reads that as no
 * pause.
 */
export function pausePath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'PAUSE')
}

/**
 * A PAUSE stamp: a step whose pause card has shown, or the step whose landing's
 * boundary has. A landing that answered its own pause card, already shown, is
 * `answered`, so a stop card that follows it prints short
 * (D119 (short-stop-after-a-halt)).
 */
export type PauseStamp = {
  readonly kind: 'pause' | 'landed'
  readonly step: number
  readonly answered?: true
  // On a pause whose card showed a plan edit: the hash of the plan it showed.
  readonly plan?: string
}

/**
 * The card PAUSE says has shown, or null when the file is absent or does not
 * parse. A stamp written before D110 (reply-after-the-card) holds a step
 * number and a hash, and reads as that step's pause.
 */
export function readPause(root: string, slug?: string | null): PauseStamp | null {
  try {
    const m = /^(landed )?(\d+)(?:\s+(\S+))?/.exec(readFileSync(pausePath(root, slug), 'utf8').trim())
    if (m === null) {
      return null
    }
    const stamp = { kind: m[1] === undefined ? ('pause' as const) : ('landed' as const), step: Number(m[2]) }
    if (stamp.kind === 'pause') {
      const plan = /^plan:([0-9a-f]+)$/.exec(m[3] ?? '')?.[1]
      return plan === undefined ? stamp : { ...stamp, plan }
    }
    return m[3] === 'answered' ? { ...stamp, answered: true } : stamp
  } catch {
    return null
  }
}

/**
 * Record that a card has shown. Best-effort: a failed write costs one more
 * full card on a later turn, never this turn's output or its exit code.
 */
export function writePause(root: string, slug: string | null | undefined, stamp: PauseStamp): void {
  try {
    const answered = stamp.kind === 'landed' && stamp.answered === true ? ' answered' : ''
    const plan = stamp.kind === 'pause' && stamp.plan !== undefined ? ` plan:${stamp.plan}` : ''
    writeControl(pausePath(root, slug), `${stamp.kind === 'landed' ? 'landed ' : ''}${stamp.step}${answered}${plan}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * What PAUSE keeps of a plan card: the hash of the plan it showed, the hash of
 * the detail file it showed beside it, and the hash of the plan that detail
 * was first shown under. The last two are null on a stamp an older CLI wrote,
 * which kept the plan's hash alone.
 */
export type PlanCardStamp = {
  readonly plan: string
  readonly detail: string | null
  readonly read: string | null
}

/**
 * Record that the plan card has shown while the plan waits for its approval,
 * with the hash of the plan it showed and what dates the cold read beside it.
 * Best-effort, like `writePause`: a failed write leaves the turn hook with no
 * plan beat, never this turn's output or its exit code.
 */
export function writePlanCard(root: string, slug: string | null | undefined, stamp: PlanCardStamp): void {
  try {
    const read = stamp.detail === null || stamp.read === null ? '' : ` ${stamp.detail} ${stamp.read}`
    writeControl(pausePath(root, slug), `plan ${stamp.plan}${read}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * The plan card's stamp, or null when PAUSE does not say the plan card has
 * shown: absent, unreadable, or naming a step's card.
 */
export function readPlanCard(root: string, slug?: string | null): PlanCardStamp | null {
  try {
    const found = /^plan ([0-9a-f]+)(?: ([0-9a-f]+) ([0-9a-f]+))?$/.exec(readFileSync(pausePath(root, slug), 'utf8').trim())
    return found === null ? null : { plan: found[1] ?? '', detail: found[2] ?? null, read: found[3] ?? null }
  } catch {
    return null
  }
}

/**
 * Remove the PAUSE stamp: a revert or an abandon ends the pause it recorded,
 * so the next pause renders whole. Absent is a no-op.
 */
export function clearPause(root: string, slug?: string | null): void {
  rmSync(pausePath(root, slug), { force: true })
}

/**
 * STOP: the stamp of the stop card `handoff --stop` last rendered whole, the
 * range it reviews and the TURN it printed in. While a later render names the
 * same range, handoff prints the one-line reminder, whatever changed since;
 * `plumbbob harvest` records the stop only once a card for the range has shown
 * and a human turn has read it.
 */
export function stopPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'STOP')
}

/**
 * A stop card's stamp: the range it reviews, and the turn it printed in (null
 * with no turn hook).
 */
export type StopStamp = {
  readonly range: number
  readonly turn: number | null
}

/**
 * The stamp of the stop card last rendered, or null when STOP is absent or
 * does not parse. A stamp written before D110 (reply-after-the-card) carries
 * a hash and a digest after the turn, and both are ignored.
 */
export function readStop(root: string, slug?: string | null): StopStamp | null {
  try {
    const m = /^(\d+) (\d+|-)(?:\s|$)/.exec(readFileSync(stopPath(root, slug), 'utf8').trim())
    if (m === null) return null
    return { range: Number(m[1]), turn: m[2] === '-' ? null : Number(m[2]) }
  } catch {
    return null
  }
}

/**
 * Record the stamp of the stop card just printed. Best-effort: a failed write
 * costs one more full card on a later turn, never this turn's output or its
 * exit code.
 */
export function writeStop(root: string, slug: string | null | undefined, stamp: StopStamp): void {
  try {
    writeControl(stopPath(root, slug), `${stamp.range} ${stamp.turn ?? '-'}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * Remove the STOP stamp: the stop's record ends the card it recorded. Absent
 * is a no-op.
 */
export function clearStop(root: string, slug?: string | null): void {
  rmSync(stopPath(root, slug), { force: true })
}

/**
 * The build's `checkpoints` ledger: the recorded SHAs of landed plan and step
 * commits, one line each.
 */
export function checkpointsPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'checkpoints')
}

/**
 * intent.md: the build's plan: steps, seams, decisions, proofs.
 */
export function intentPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'intent.md')
}

/**
 * build-log.md: the human-facing build ledger (the Steps mirror and the Log).
 */
export function buildLogPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'build-log.md')
}

/**
 * report.md: the close-out report, beside intent.md / build-log.md.
 *
 * The finish skill writes it and `finish` commits it with the folder; the
 * tracked build folder is the archive, so the report rides the branch into the
 * PR rather than living in some local-only copy.
 */
export function reportPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'report.md')
}

// --- Spike reports: `spike-NN-<slug>.md` files in the build folder, beside
// report.md. One per spike (an explicit `/plumbbob:spike` or a planned `spike:` step)
// so a build with several forks tells its decision history through the folder
// listing. NN is CLI-allocated (the human never numbers them), zero-padded for a
// stable sort. ---

/**
 * The existing spike-report filenames in the build folder, sorted.
 *
 * Empty when the folder is absent or holds none.
 */
export function listSpikeReports(root: string, slug?: string | null): ReadonlyArray<string> {
  try {
    return readdirSync(artifactDir(root, slug))
      .filter((name) => /^spike-\d\d-.+\.md$/.test(name))
      .sort()
  } catch {
    return []
  }
}

/**
 * The path for a NEW spike report: the next free zero-padded index and the
 * sanitized spike slug.
 *
 * One past the highest existing NN, so a gap never reallocates a number. Pure
 * allocation: the caller writes the stamped template there.
 */
export function nextSpikeReportPath(root: string, slug: string | null, spikeSlug: string): string {
  const used = listSpikeReports(root, slug).map((name) => Number(name.slice('spike-'.length, 'spike-'.length + 2)))
  const next = (used.length > 0 ? Math.max(...used) : 0) + 1
  const nn = String(next).padStart(2, '0')
  return join(artifactDir(root, slug), `spike-${nn}-${spikeSlug}.md`)
}

/**
 * handoff.json: the agent-run ledger.
 *
 * Each `agent run` appends its validated envelope here so a later invocation can
 * thread earlier results into the next call's `context[]`: the CLI itself is
 * memoryless between runs, and the file survives context-window compaction where
 * inline stdout does not. It is in-flight control state like STEP/SEAM:
 * untracked (the ignore file covers `.state/`), scoped to the current step, cleared when the step
 * checkpoints (`clearHandoff`).
 */
export function handoffPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'handoff.json')
}

/**
 * One handoff entry: the agent's name, the slot it ran in, the step number, and
 * its validated envelope: enough for a reading skill to know which earlier run
 * produced which result. `envelope` is the same object `agent run` re-emits on
 * stdout; the shape is intentionally loose here (the sidecar is a single writer
 * and never re-validates its own ledger).
 */
export type HandoffEntry = {
  readonly agent: string
  readonly mode: string
  readonly step: number
  readonly envelope: unknown
}

/**
 * Append one entry to the build's handoff.json.
 *
 * Creates the file (as a JSON array) when absent and tolerates a malformed
 * existing file by starting fresh: a corrupt ledger must never wedge a run.
 * Pretty-printed so it stays readable.
 */
export function appendHandoff(root: string, slug: string | null | undefined, entry: HandoffEntry): void {
  const path = handoffPath(root, slug)
  let entries: unknown[] = []
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    if (Array.isArray(parsed)) entries = parsed
  } catch {
    entries = []
  }
  entries.push(entry)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`)
}

/**
 * Remove the build's handoff.json: the step-scoped ledger clears when the step
 * checkpoints, the same beat that clears STEP/SEAM.
 *
 * An absent file is a no-op (`force`).
 */
export function clearHandoff(root: string, slug?: string | null): void {
  rmSync(handoffPath(root, slug), { force: true })
}

/**
 * One step's evidence folder: `builds/<slug>/evidence/<n>/`, where an agent
 * saves what it wants the person to look at (a screenshot, a trace) and names
 * it in its envelope's `evidence[]`.
 *
 * It is the one place under `.plumbbob/` an agent writes, and git never sees
 * it (the sidecar's ignore file lists it): the files stay in this worktree for as long as the
 * person keeps them, and the build log keeps each path and caption. Nothing in
 * plumbbob makes the folder or removes it; the agent makes it when it has
 * something to show.
 */
export function evidenceDir(root: string, slug: string | null | undefined, step: number): string {
  return join(artifactDir(root, slug), 'evidence', String(step))
}

/** One piece of evidence as the handoff ledger holds it: the file's repo-relative path and its caption. */
export type ShownEvidence = { readonly path: string; readonly caption: string }

/**
 * The evidence the agents run against `step` have shown so far, read from the
 * handoff ledger in the order it arrived.
 *
 * `agent run` writes only the entries it kept, so nothing is judged again
 * here. A path shown twice (an agent run again) is listed once, with the
 * caption it carried last. A ledger that is absent, malformed, or holds no
 * evidence for the step reads as none.
 */
export function readEvidence(root: string, slug: string | null | undefined, step: number): ReadonlyArray<ShownEvidence> {
  let entries: unknown
  try {
    entries = JSON.parse(readFileSync(handoffPath(root, slug), 'utf8')) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(entries)) return []
  const shown = new Map<string, ShownEvidence>()
  for (const entry of entries as ReadonlyArray<{ step?: unknown; envelope?: { evidence?: unknown } } | null>) {
    const evidence = entry?.step === step ? entry.envelope?.evidence : undefined
    if (!Array.isArray(evidence)) continue
    for (const item of evidence as ReadonlyArray<{ path?: unknown; caption?: unknown } | null>) {
      if (typeof item?.path === 'string' && typeof item.caption === 'string') {
        shown.set(item.path, { path: item.path, caption: item.caption })
      }
    }
  }
  return [...shown.values()]
}

// --- The detail plane: one `detail.md` per build, beside its `intent.md`,
// holding the in-flight step's full detail. The model overwrites it before
// every pause (the recap first, then numbered sections matching the
// highlights); checkpoint records it beneath the step's dated line in the
// build-log's Log and then clears it, so the durable archive is the tracked
// ledger and no stale detail piles up. It sits in the build's folder, ignored
// and in sight, because a person follows a link to it during the build and it
// describes that build alone: a session that moves between builds with `use`
// never reads another build's detail. ---

/**
 * detail.md: the in-flight step's full detail, in the record's folder:
 * `builds/<slug>/detail.md` for a build, `local/detail.md` for a `--local`
 * session. `slug` resolves the way the record's other paths do.
 */
export function detailPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), DETAIL_FILE)
}

/**
 * Clear detail.md once checkpoint has recorded it in the Log; absent is a
 * no-op.
 *
 * The rmSync lives here with the sidecar's other deletions, the same home
 * clearHandoff and clearTick keep.
 */
export function clearDetail(root: string, slug?: string | null): void {
  rmSync(detailPath(root, slug), { force: true })
}

// --- Per-build stats: the build's own receipt. One tracked stats.json beside
// checkpoints: it rides the branch, because the numbers are the record's
// evidence. Keyed by step number; accrued at the beats the CLI already owns
// (build stamps startedAt, checkpoint bumps/lands, revert bumps). Single-writer
// and malformed-tolerant like handoff.json: a corrupt file starts fresh, and no
// helper here may ever wedge the verb that called it. ---

export type StepStats = {
  readonly redChecks?: number
  readonly redProofs?: number
  readonly driftWarnings?: number
  readonly planEdits?: number
  readonly reverts?: number
  readonly abandons?: number
  readonly startedAt?: string
  readonly landedAt?: string
}

export type BuildStats = Readonly<Record<string, StepStats>>

/**
 * stats.json: the per-build stats receipt, beside checkpoints.
 */
export function statsPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'stats.json')
}

/**
 * The whole stats file, or {} when absent or corrupt: malformed contributes
 * nothing.
 */
export function readStats(root: string, slug?: string | null): BuildStats {
  try {
    const parsed = JSON.parse(readFileSync(statsPath(root, slug), 'utf8')) as unknown
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as BuildStats) : {}
  } catch {
    return {}
  }
}

/**
 * Increment one counter on one step.
 *
 * Best-effort by contract: a failed write is swallowed; the stats are a
 * receipt, never a gate on the verb that accrues them.
 */
export function bumpStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  key: 'redChecks' | 'redProofs' | 'driftWarnings' | 'planEdits' | 'reverts' | 'abandons',
): void {
  patchStepStat(root, slug, step, (current) => ({ [key]: (current[key] ?? 0) + 1 }))
}

/**
 * Stamp one timestamp on one step: startedAt at `build <n>`, landedAt at
 * checkpoint.
 *
 * Same best-effort contract as bumpStepStat.
 */
export function stampStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  key: 'startedAt' | 'landedAt',
  value: string,
): void {
  patchStepStat(root, slug, step, () => ({ [key]: value }))
}

/**
 * Read-modify-write one step's stats entry, swallowing any failure.
 *
 * The catch is deliberate: the stats are a receipt, and a failed write must
 * never wedge the build/checkpoint/revert verb that accrued it.
 */
function patchStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  patch: (current: StepStats) => Partial<StepStats>,
): void {
  try {
    const stats = readStats(root, slug)
    const current = stats[String(step)] ?? {}
    const next = { ...stats, [String(step)]: { ...current, ...patch(current) } }
    const path = statsPath(root, slug)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`)
  } catch {
    // Best-effort receipt: never wedge build/checkpoint/revert over it.
  }
}

/**
 * A session exists iff STATE exists, at `.state/STATE` or, in a sidecar the
 * first verb has not moved yet, at the old flat path.
 *
 * Deleting STATE (at finish) is what flips the repo back to "no session": the
 * file is the single source of truth for "is there a session". `start` calls
 * beginSession; `finish` removes the file. Existence is the whole session
 * signal; STATE's content is a separate axis (the cursor).
 */
export function hasSession(root: string): boolean {
  return existsSync(statePath(root)) || existsSync(join(sidecarRoot(root), 'STATE'))
}

/**
 * Open the session and point its cursor at `slug`.
 *
 * Null under --local / no build, which leaves STATE present but empty so
 * activeBuild resolves the local record, never a tracked build beside it. `finish` removes the file,
 * closing the session and clearing the cursor in one delete.
 */
export function beginSession(root: string, slug: string | null = null): void {
  writeCursor(root, slug)
}

/**
 * Re-point the cursor at an existing build (`use`): a plain content rewrite
 * that leaves the session sentinel (STATE's existence) intact.
 *
 * Callers guard hasSession first, so this never resurrects a finished session.
 */
export function setActiveBuild(root: string, slug: string): void {
  writeCursor(root, slug)
}

/**
 * Write STATE's content: empty for no build, else the slug plus newline.
 */
function writeCursor(root: string, slug: string | null): void {
  writeControl(statePath(root), slug === null ? '' : `${slug}\n`)
}

/**
 * True while a spike is open: the SPIKE marker exists (content is irrelevant).
 */
export function inSpike(root: string, slug?: string | null): boolean {
  return existsSync(spikePath(root, slug))
}

/**
 * Drop the SPIKE marker: existence is the whole signal.
 */
export function markSpike(root: string, slug?: string | null): void {
  writeControl(spikePath(root, slug), 'active\n')
}

/**
 * Remove the SPIKE marker (`spike done`); absent is a no-op.
 */
export function clearSpike(root: string, slug?: string | null): void {
  rmSync(spikePath(root, slug), { force: true })
}

// --- The turn ledger: the checkpoint latch's inputs. `.state/TURN` is a count
// of human prompts the model never writes, with a one-turn `.state/GRANT`
// beside it: both flat, per-worktree control (never per-build, never committed).
// `plumbbob turn` (the UserPromptSubmit hook) ticks TURN once per human prompt
// and rewrites GRANT from the literal prompt; the checkpoint latch reads them to
// refuse a land until a human turn has intervened since the step was entered.
// A background job's notice reaches the same hook and ticks neither; PROMPT,
// beside them, records the id of the last prompt the hook saw, so the hook can
// tell a notice folded into the running turn from one that starts its own.
// Kept in the sidecar so the lone GRANT `rmSync` stays where deletions of control
// state are allowed. ---

/**
 * TURN: the human-turn count the UserPromptSubmit hook maintains.
 */
export function turnPath(root: string): string {
  return join(controlDir(root), 'TURN')
}

/**
 * GRANT: the one-turn self-approval minted from the human's literal prompt.
 */
export function grantPath(root: string): string {
  return join(controlDir(root), 'GRANT')
}

/**
 * Rewrite (or clear) the one-turn GRANT: a non-null value is the minted grant
 * (`auto` | `steps <list>`), null clears it.
 *
 * The turn hook calls this on every human prompt (minted on a match, cleared
 * otherwise) so a grant lives exactly one turn by construction. Pairing the
 * write with its delete here means a grant can never half-persist, and the
 * delete lives where deletions belong.
 */
export function setGrant(root: string, grant: string | null): void {
  if (grant === null) {
    rmSync(grantPath(root), { force: true })
  } else {
    writeControl(grantPath(root), `${grant}\n`)
  }
}

/**
 * RUN: the range a `/plumbbob:run` the human typed is landing, written beside
 * GRANT by the turn hook so the checkpoint that completes the range knows a
 * run landed it. The latch never reads it.
 */
export function runPath(root: string): string {
  return join(controlDir(root), 'RUN')
}

/**
 * The range number the RUN mark names, or null when the mark is absent or
 * holds anything but a positive number.
 */
export function readRun(root: string): number | null {
  try {
    const n = Number(readFileSync(runPath(root), 'utf8').trim())
    return Number.isSafeInteger(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/**
 * Rewrite (or clear) the RUN mark: a range number marks that range's run,
 * null clears it. The turn hook calls this on every typed prompt, beside
 * `setGrant`, and the delete lives here with the grant's.
 */
export function setRun(root: string, item: number | null): void {
  if (item === null) {
    rmSync(runPath(root), { force: true })
  } else {
    writeControl(runPath(root), `${item}\n`)
  }
}

/** The skills whose typed invocation the turn hook records for `status --typed`. */
export type TypedSkill = 'build' | 'run'

/**
 * INVOKED: what the person typed after `/plumbbob:build` or `/plumbbob:run`
 * this turn, as the turn hook read it from the prompt.
 */
function invokedPath(root: string): string {
  return join(controlDir(root), 'INVOKED')
}

/**
 * Record a typed build or run with the TURN it was typed in, or clear the
 * record for any other prompt. The skills read it through `status --typed`, so
 * the person's text reaches the CLI from this file and never through a shell
 * line, where a backtick, a quote or a dollar sign in it would break the
 * command. Best-effort: a record that cannot be written costs only the
 * dashboard's repointing.
 */
export function noteInvoked(root: string, typed: { readonly skill: TypedSkill; readonly args: string } | null, turn: number): void {
  try {
    if (typed === null) {
      rmSync(invokedPath(root), { force: true })
    } else {
      writeControl(invokedPath(root), `${turn} ${typed.skill}\n${typed.args}\n`)
    }
  } catch {
    // A read-only tree: status falls back to the plan's own suggestion.
  }
}

/**
 * The text typed after a skill's command this turn, or null when the record is
 * absent, is another skill's, or was written in an earlier turn.
 */
export function readInvoked(root: string, skill: TypedSkill): string | null {
  try {
    const raw = readFileSync(invokedPath(root), 'utf8')
    const cut = raw.indexOf('\n')
    const [turn, named] = (cut === -1 ? raw : raw.slice(0, cut)).split(' ')
    if (named !== skill || Number(turn) !== readTurn(root)) return null
    return cut === -1 ? '' : raw.slice(cut + 1).trim()
  } catch {
    return null
  }
}

/**
 * PROMPT: the id of the last prompt the turn hook saw, typed or not.
 */
export function promptPath(root: string): string {
  return join(controlDir(root), 'PROMPT')
}

/**
 * The id of the last prompt the turn hook saw, or null when none is recorded.
 *
 * A notice the harness folds into a running turn arrives under that turn's id,
 * where one that starts a turn of its own arrives under a fresh one, so the
 * hook compares a notice's id against this one to tell the two apart.
 */
export function readPrompt(root: string): string | null {
  try {
    const id = readFileSync(promptPath(root), 'utf8').trim()
    return id === '' ? null : id
  } catch {
    return null
  }
}

/**
 * Record the id of the prompt the hook just saw, or clear the record when the
 * payload carried none, so a stale id can never make a later notice look as
 * though it joined the running turn.
 */
export function notePrompt(root: string, id: string | null): void {
  if (id === null) {
    rmSync(promptPath(root), { force: true })
  } else {
    writeControl(promptPath(root), `${id}\n`)
  }
}

/**
 * TICK: the per-build entry stamp: the TURN value recorded when work was
 * entered (`build <n>` for a step, `start` for the plan), cleared when
 * `checkpoint` lands.
 *
 * The checkpoint latch compares TURN against it to know whether a human turn
 * intervened across the entry→checkpoint span.
 */
export function tickPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'TICK')
}

/**
 * Stamp TICK with the current TURN.
 *
 * Stamped only when TURN holds a readable count: a host with no hooks never
 * grows a ledger, so the latch stays dormant there instead of wedging.
 */
export function stampTick(root: string, slug?: string | null): void {
  const turn = readTurn(root)
  if (turn === null) return
  writeControl(tickPath(root, slug), `${turn}\n`)
}

/**
 * Consume the entry stamp: `checkpoint` clears it when a step (or the plan)
 * lands, the same beat that clears STEP/SEAM/handoff.
 *
 * Absent is a no-op; the rmSync lives here with the sidecar's other deletions.
 */
export function clearTick(root: string, slug?: string | null): void {
  rmSync(tickPath(root, slug), { force: true })
}

// --- The plan mark: `.state/builds/<slug>/MARK`, the plan as the CLI last knew it to
// be sanctioned. A snapshot of intent.md's text under the TURN it was taken in
// and the step whose entry settled it, so a later read can say whether the
// plan changed since, show the change, and tell whether a human turn stood
// between the two. Written when a build starts, when the plan lands, after
// each of the CLI's own writes to intent.md, at a step's entry, and at a typed
// prompt, which also notes the plan the human typed over when it differs from
// the snapshot. In-flight control like TICK: untracked, per-worktree, cleared
// at finish. ---

/**
 * MARK: the plan as the CLI last knew it sanctioned, beside TICK.
 */
export function markPath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'MARK')
}

/**
 * The plan mark: the snapshot of intent.md, the turn it was taken in (null
 * with no turn hook), and the step whose entry settled it (null when a start,
 * a plan commit, a landing, or a typed prompt took it). `seen` is the hash of
 * the plan as it stood at the human's last typed prompt, kept only while that
 * plan differs from the snapshot: the edit a person has typed over.
 */
export type PlanMark = {
  readonly turn: number | null
  readonly step: number | null
  readonly text: string
  readonly seen?: string
}

/**
 * The plan mark, or null when MARK is absent or its header does not parse: a
 * build started before the mark existed has none, and a mark that cannot be
 * read is no mark.
 */
export function readMark(root: string, slug?: string | null): PlanMark | null {
  let raw: string
  try {
    raw = readFileSync(markPath(root, slug), 'utf8')
  } catch {
    return null
  }
  const m = /^turn (\d+|-)\nstep (\d+|-)\n(?:seen ([0-9a-f]+)\n)?\n/.exec(raw)
  if (m === null) return null
  return {
    turn: m[1] === '-' ? null : Number(m[1]),
    step: m[2] === '-' ? null : Number(m[2]),
    text: raw.slice(m[0].length),
    ...(m[3] === undefined ? {} : { seen: m[3] }),
  }
}

/**
 * Write the plan mark: a `turn N` line, a `step K` line, a `seen <hash>` line
 * when it carries one, a blank line, then the snapshot byte for byte.
 *
 * Best-effort: a failed write leaves the older mark, or none, and a plan that
 * then reads as edited is shown to the person rather than lost.
 */
export function writeMark(root: string, slug: string | null | undefined, mark: PlanMark): void {
  try {
    const seen = mark.seen === undefined ? '' : `seen ${mark.seen}\n`
    writeControl(markPath(root, slug), `turn ${mark.turn ?? '-'}\nstep ${mark.step ?? '-'}\n${seen}\n${mark.text}`)
  } catch {
    // A read-only tree or a vanished build folder: the verb goes on.
  }
}

/**
 * Remove the plan mark: `finish` clears it with the build's other in-flight
 * control files. Absent is a no-op.
 */
export function clearMark(root: string, slug?: string | null): void {
  rmSync(markPath(root, slug), { force: true })
}

// --- The run's plan base: `.state/builds/<slug>/BASE`, the plan as it stood when the
// human typed a grant that allows plan edits (`--plan-edits`). Its presence
// under the turn it names is the allowance; its snapshot is what the next
// card measures the run's edits against. In-flight control like MARK:
// untracked, per-worktree, dropped once a card has shown it and the human has
// typed again, and cleared at finish. ---

/**
 * BASE: the plan as it stood when a grant allowing plan edits was typed.
 */
export function basePath(root: string, slug?: string | null): string {
  return join(markerDir(root, slug), 'BASE')
}

/**
 * The run's plan base: the turn the grant was typed in, the steps that have
 * landed a plan edit under it, whether the CLI's own `order` or `defer` wrote
 * the plan during the run, whether a card has shown the run's edits, the
 * snapshot of intent.md taken at that prompt, and, once the allowance has
 * ended, the plan as it stood then, so a later edit is never read as the
 * run's.
 */
export type PlanBase = {
  readonly turn: number
  readonly steps: ReadonlyArray<number>
  readonly cli: boolean
  readonly shown: boolean
  readonly text: string
  readonly after?: string
}

/**
 * The run's plan base, or null when BASE is absent or its header does not
 * parse: no base is no allowance.
 */
export function readBase(root: string, slug?: string | null): PlanBase | null {
  let raw: string
  try {
    raw = readFileSync(basePath(root, slug), 'utf8')
  } catch {
    return null
  }
  const m = /^turn (\d+)\nsteps ([\d,]*|-)\ncli (yes|no)\nshown (yes|no)\nfrozen (\d+|-)\n\n/.exec(raw)
  if (m === null) return null
  const listed = m[2] === '-' || m[2] === '' ? [] : (m[2] ?? '').split(',').map(Number)
  const body = raw.slice(m[0].length)
  const cut = m[5] === '-' ? null : Number(m[5])
  return {
    turn: Number(m[1]),
    steps: listed,
    cli: m[3] === 'yes',
    shown: m[4] === 'yes',
    text: cut === null ? body : body.slice(0, cut),
    ...(cut === null ? {} : { after: body.slice(cut) }),
  }
}

/**
 * Write the run's plan base: a `turn N` line, a `steps` line, a `cli` line, a
 * `shown` line, a `frozen` line giving the snapshot's length when a second
 * text follows it, a blank line, then the snapshot byte for byte and the
 * frozen plan after it. Best-effort, like the mark: a failed write leaves no
 * allowance, which is the strict reading.
 */
export function writeBase(root: string, slug: string | null | undefined, base: PlanBase): void {
  try {
    const steps = base.steps.length === 0 ? '-' : base.steps.join(',')
    const frozen = base.after === undefined ? '-' : String(base.text.length)
    const head = `turn ${base.turn}\nsteps ${steps}\ncli ${base.cli ? 'yes' : 'no'}\nshown ${base.shown ? 'yes' : 'no'}\nfrozen ${frozen}\n\n`
    writeControl(basePath(root, slug), `${head}${base.text}${base.after ?? ''}`)
  } catch {
    // A read-only tree or a vanished build folder: the run stays strict.
  }
}

/**
 * Remove the run's plan base. Absent is a no-op.
 */
export function clearBase(root: string, slug?: string | null): void {
  rmSync(basePath(root, slug), { force: true })
}

/**
 * The variable `plumbbob acp` sets on the agent it runs, saying the turn hook
 * is live in that session. Only a host with the hook should hold a ledger: one
 * that never ticks would refuse every checkpoint.
 */
export const TURN_HOOK_ENV = 'PLUMBBOB_TURN_HOOK'

/**
 * Start the turn ledger at 0 when the host says its turn hook is live and no
 * ledger exists yet. Under `plumbbob acp` the prompt that opens a build runs
 * before `.plumbbob/` exists, so the hook had nothing to count, and the plan
 * card that turn prints would be written with no ledger behind it. Seeded at
 * 0, the card is recorded in this turn, the proxy can draw its buttons, and
 * the plan's commit waits for the person's next turn.
 */
export function seedTurn(root: string): void {
  if (process.env[TURN_HOOK_ENV] !== '1' || readTurn(root) !== null) return
  try {
    writeControl(turnPath(root), '0\n')
  } catch {
    // A read-only tree: the ledger stays dormant, as on a host with no hook.
  }
}

/**
 * The TURN count, or null when the ledger is absent or unreadable.
 *
 * Absence is the "dormant" signal stampTick keys off and the doctor latch probe
 * reports: never an error.
 */
export function readTurn(root: string): number | null {
  try {
    const n = Number.parseInt(readFileSync(turnPath(root), 'utf8').trim(), 10)
    return Number.isFinite(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}

// --- The relay record: `.state/RELAY`, the ending the CLI printed last, so a
// Stop hook can check that the turn closed on it. The verb that prints an
// ending records it here: it knows what it printed, where a hook scraping
// stdout would have to guess which command ran. Flat like TURN, because the
// turn it is checked against is the session's, not a build's. A later ending
// overwrites an earlier one, so a turn is judged by the last thing it printed. ---

// The tiers of docs/presentation.md, which decide how a turn has to carry an
// ending: a decision ending closes the turn, an orientation ending appears in
// it, and a driver ending is recorded only so that the last ending wins.
const RELAY_TIERS = ['decision', 'orientation', 'driver'] as const

// Which ending printed: handoff's nine forms first, then one per transition.
// It is what the check's reason names when the ending went missing.
const RELAY_RENDERS = [
  'card',
  'reminder',
  'stop',
  'stop-reminder',
  'plan',
  'boundary',
  'pointer',
  'driver',
  'harvest-card',
  'checkpoint',
  'plan-commit',
  'park',
  'defer',
  'revert',
  'abandon',
  'spike-open',
  'spike-report',
  'spike-done',
  'use',
  'order',
  'harvest',
  'finish',
  'start',
  'setup',
] as const

/** The tier an ending belongs to. */
export type RelayTier = (typeof RELAY_TIERS)[number]

/** Which ending printed. */
export type RelayRender = (typeof RELAY_RENDERS)[number]

/** One ending as a verb printed it: its tier, its render, and the text itself. */
export type Relay = {
  readonly tier: RelayTier
  readonly render: RelayRender
  // The command that prints a decision ending again, for a retry to run
  // (`plumbbob handoff --full`). A stored decision ending goes stale once the
  // model keeps working, so the retry reprints it; an orientation or driver
  // ending reports something already done, so it has none.
  readonly command?: string
  // The stop card a run's boundary still owes: set by the checkpoint that
  // completes the range a `RUN` mark names, and gone once `handoff --stop`
  // records the card in its place.
  readonly owes?: Owed
  // Exactly what went to stdout, trailing blank line included.
  readonly text: string
}

/** The stop card a boundary owes: the range and the plan's count of them, and the step whose landing completed it. */
export type Owed = { readonly range: number; readonly count: number; readonly step: number }

/**
 * A recorded ending, stamped with the TURN it printed in, and with the TURN
 * the check held open over it, once it has.
 */
export type RelayRecord = Relay & { readonly turn: number; readonly held?: number }

/**
 * RELAY: the ending the CLI printed last, at the top of `.state/`.
 */
export function relayPath(root: string): string {
  return join(controlDir(root), 'RELAY')
}

/**
 * Record an ending in RELAY, stamped with the current TURN: a header of
 * `key value` lines, a blank line, then the text exactly as it printed.
 *
 * Written only while TURN holds a count, the same dormancy `stampTick` keeps: a
 * host with no turn hook has no turn to check the ending against. Best-effort
 * by contract, since the ending has already reached stdout and a failed record
 * must not change it or the exit code.
 */
export function writeRelay(root: string, relay: Relay): void {
  const turn = readTurn(root)
  if (turn === null) return
  // A hold the check already spent on this turn survives the ending the retry
  // reprints, or a turn whose retry missed again would be held a second time.
  const held = readRelay(root)?.held === turn ? { held: turn } : {}
  try {
    writeControl(relayPath(root), formatRelay({ ...relay, turn, ...held }))
  } catch {
    // A read-only tree or a directory in the way: the ending already printed.
  }
}

/**
 * Drop the recorded ending, so the `Stop` check has nothing to judge until a
 * verb prints another.
 *
 * The turn hook calls this when a background job's notice starts a turn of its
 * own. The ending was judged when its own turn ended, and a notice leaves TURN
 * where it was, so without this the notice's turn would read as the one that
 * printed the ending and be held open for a card the human has already read.
 */
export function clearRelay(root: string): void {
  rmSync(relayPath(root), { force: true })
}

/**
 * Stamp the record with the turn the check held open over it, so the check
 * holds at most once per turn. False when the stamp could not be written, and
 * the check then holds nothing, since a hold it cannot count could repeat.
 */
export function holdRelay(root: string, record: RelayRecord): boolean {
  try {
    writeControl(relayPath(root), formatRelay({ ...record, held: record.turn }))
    return true
  } catch {
    return false
  }
}

/** A record as RELAY stores it: the header's `key value` lines, a blank line, then the text. */
function formatRelay(record: RelayRecord): string {
  const header = [`turn ${record.turn}`, `tier ${record.tier}`, `render ${record.render}`]
  if (record.command !== undefined) header.push(`command ${record.command}`)
  if (record.owes !== undefined) {
    header.push(`owes range ${record.owes.range} of ${record.owes.count} after step ${record.owes.step}`)
  }
  if (record.held !== undefined) header.push(`held ${record.held}`)
  return `${header.join('\n')}\n\n${record.text}`
}

/** The `owes` header field read back, or null when it is absent or does not parse. */
function owedOf(field: string | undefined): Owed | null {
  const m = /^range (\d+) of (\d+) after step (\d+)$/.exec(field ?? '')
  return m === null ? null : { range: Number(m[1]), count: Number(m[2]), step: Number(m[3]) }
}

/**
 * The recorded ending, or null when RELAY is absent or its header does not
 * parse: a record the check cannot read is no record.
 */
export function readRelay(root: string): RelayRecord | null {
  let raw: string
  try {
    raw = readFileSync(relayPath(root), 'utf8')
  } catch {
    return null
  }
  const split = raw.indexOf('\n\n')
  if (split === -1) return null
  const fields = new Map<string, string>()
  for (const line of raw.slice(0, split).split('\n')) {
    const space = line.indexOf(' ')
    if (space > 0) fields.set(line.slice(0, space), line.slice(space + 1))
  }
  const turn = count(fields.get('turn'))
  const tier = RELAY_TIERS.find((t) => t === fields.get('tier'))
  const render = RELAY_RENDERS.find((r) => r === fields.get('render'))
  if (turn === null || tier === undefined || render === undefined) return null
  const command = fields.get('command')
  const owes = owedOf(fields.get('owes'))
  const held = count(fields.get('held'))
  return {
    turn,
    tier,
    render,
    ...(command === undefined ? {} : { command }),
    ...(owes === null ? {} : { owes }),
    ...(held === null ? {} : { held }),
    text: raw.slice(split + 2),
  }
}

/** A header field read as a bare count, or null when it is absent or anything else. */
function count(field: string | undefined): number | null {
  return field !== undefined && /^\d+$/.test(field) ? Number(field) : null
}

/**
 * Walk up from `cwd` to the nearest ancestor with an active session (a
 * STATE file, at the new path or the old), or null when there is none. The
 * root it finds has its sidecar moved to the current layout before it returns.
 *
 * The turn hook runs on every human prompt in every repo; this is the cheap,
 * git-free probe that keeps it a silent no-op outside a live plumbbob session:
 * filesystem only, never a host sniff. A moved root cannot be reached by
 * walking up the tree, so with the variable set the state comes from it and
 * the repo root from the one git call that finds the toplevel; a value inside
 * the work tree finds no session. The baseline and branch guard is not run
 * here, since it would cost a second git call, so a session another repo or
 * worktree opened under the same root is still found.
 */
export function findSessionRoot(cwd: string): string | null {
  if (stateMoved()) {
    const root = findRepoRoot(cwd)
    return root !== null && !stateDirInside(root) && hasSession(root) ? settled(root) : null
  }
  let dir = cwd
  let parent = dirname(dir)
  while (dir !== parent) {
    if (hasSession(dir)) return settled(dir)
    dir = parent
    parent = dirname(dir)
  }
  return hasSession(dir) ? settled(dir) : null
}

/**
 * A session root with its sidecar moved to the current layout: the turn hook,
 * the relay check and the ACP proxy find their root here rather than through
 * git, so this is where their move runs.
 */
function settled(root: string): string {
  migrateLayout(root)
  return root
}

/**
 * The ignore file's name inside the sidecar. The one place in `src/` it is
 * spelled: `doctor` reads it from here to name the lines a tracked copy lacks.
 */
export const IGNORE_FILE = '.gitignore'

/**
 * The sidecar's own ignore file, `.plumbbob/.gitignore`: untracked, it lists
 * itself, so it never shows in `git status` and nothing is imposed on the repo.
 * It sits inside the worktree, so it governs that worktree alone, where a line
 * in the shared `info/exclude` governed every checkout of the repo.
 */
export function ignorePath(root: string): string {
  return join(sidecarRoot(root), IGNORE_FILE)
}

// The personal settings overlay's line: a person's file, which stays in the
// repo's own sidecar even when the state moves.
const PERSONAL_SETTINGS_LINE = '/settings.local.json'

// The machine's folder's line.
const CONTROL_LINE = `/${CONTROL_DIRNAME}/`

/**
 * The lines the ignore file carries, each anchored to the sidecar. A path a
 * person reads stays in sight on disk and out of git; the machine's folder is
 * out of both.
 */
const IGNORE_LINES: ReadonlyArray<string> = [
  // The file itself: it is never committed, so it imposes nothing on the repo.
  `/${IGNORE_FILE}`,
  // The machine's folder: every control file only the CLI and the hooks touch,
  // and the output of plumbbob's own check runs.
  CONTROL_LINE,
  // The personal settings overlay.
  PERSONAL_SETTINGS_LINE,
  // A build's detail file and the evidence an agent saved for a person: in
  // sight beside the build, never in a commit.
  '/builds/*/detail.md',
  '/builds/*/evidence/',
]

/**
 * The ignore line for a detail file left flat at the sidecar's top, by an
 * earlier plumbbob or by a model on older skill text. It is written whenever
 * such a file is there: a fresh session never writes a detail file there, so
 * a fresh ignore file carries no line for it.
 */
const FLAT_DETAIL_LINE = `/${DETAIL_FILE}`

/**
 * The one line a `--local` session adds: its record folder, which never rides
 * a commit. Only a local start writes it, so a repo that never ran one carries
 * no line for a folder it does not have.
 */
export const LOCAL_IGNORE_LINE = `/${LOCAL_DIRNAME}/`

/**
 * The ignore line that keeps one build's folder out of git, for a session kept
 * local after it opened: that build stays untracked where it is, and every
 * other build beside it stays tracked.
 */
export function buildDirIgnoreLine(slug: string): string {
  return `/builds/${slug}/`
}

/** The ignore lines the file has none of yet, read from its text, in `lines` order. */
function absentLines(text: string, lines: ReadonlyArray<string>): ReadonlyArray<string> {
  const present = new Set(text.split('\n').map((line) => line.trim()))
  return lines.filter((line) => !present.has(line))
}

/** The ignore file's text, or empty when it is absent or unreadable. */
function readIgnores(root: string): string {
  try {
    return readFileSync(ignorePath(root), 'utf8')
  } catch {
    return ''
  }
}

/** Whether the repo tracks the sidecar's ignore file, which then is the repo's own and is never written. */
export function ignoreFileTracked(root: string): boolean {
  return isTracked(root, `${DIRNAME}/${IGNORE_FILE}`)
}

/**
 * The ignore lines a tracked ignore file lacks, for `doctor` to name; none
 * when the file is untracked, since plumbbob writes that one itself.
 */
export function missingIgnores(root: string): ReadonlyArray<string> {
  return ignoreFileTracked(root) ? absentLines(readIgnores(root), IGNORE_LINES) : []
}

/**
 * Write the sidecar's ignore file: add each line it lacks, `extra` after the
 * standard ones, and return the lines added.
 *
 * It only ever appends, so a line a person added stays, and a line plumbbob
 * wrote once is never taken back. A repo that tracks the file owns it, and it
 * is left untouched: that case returns nothing, and the paths it leaves
 * uncovered are staged around (`unignoredControl`). Nothing is written to
 * `info/exclude`. Under a moved root nothing of the session's is in the tree,
 * so no file is written at all.
 */
export function writeIgnores(root: string, extra: ReadonlyArray<string> = []): ReadonlyArray<string> {
  if (stateMoved() || ignoreFileTracked(root)) return []
  const current = readIgnores(root)
  const missing = absentLines(current, [...IGNORE_LINES, ...extra])
  if (missing.length === 0) return missing
  const head = current.length === 0 ? "# plumbbob's own: this file ignores itself and never rides a commit.\n" : ''
  const prefix = current.length > 0 && !current.endsWith('\n') ? '\n' : ''
  mkdirSync(sidecarRoot(root), { recursive: true })
  appendFileSync(ignorePath(root), `${head}${prefix}${missing.join('\n')}\n`)
  return missing
}

/**
 * The plumbbob paths git does not ignore here, repo-relative, in the ignore
 * file's order: none when plumbbob's own ignore file stands.
 *
 * Read from git itself, so a repo that covers the paths its own way (its root
 * ignore file, a global excludes file) reads as covered, and a path the repo
 * brings back with a negated pattern reads as uncovered. So does a line with
 * a file git already tracks under it, since no ignore rule reaches a tracked
 * file and `git add -A` would stage its changes.
 * A build-scoped line is probed through a placeholder build folder, and a
 * folder line through a file inside it, since the paths need not exist for
 * git to answer. The ignore file's own line is left out: a tracked copy is the
 * repo's to keep. `checkpoint` and `finish` stage around what this returns,
 * and `setup` and `doctor` name it. Under a moved root the one plumbbob path
 * that can be in the tree is the personal settings overlay, so it is the only
 * one probed, and only when a person has one.
 */
export function unignoredControl(root: string): ReadonlyArray<string> {
  const lines = stateMoved() ? movedRootLines(root) : IGNORE_LINES.filter((line) => line !== `/${IGNORE_FILE}`)
  const paths = lines.map((line) => `${DIRNAME}${line}`)
  const probe = (pattern: string): string => pattern.replace('/*/', '/example/').replace(/\/$/, '/example')
  const ignored = ignoredPaths(root, paths.map(probe))
  const tracked = trackedPaths(root, paths)
  return paths.filter((pattern) => !ignored.has(probe(pattern)) || tracked.some((path) => coveredBy(pattern, path)))
}

/**
 * The ignore lines that still name a file in the tree under a moved root: the
 * personal settings overlay's, when a person keeps one in the repo's own
 * sidecar, and none otherwise.
 */
function movedRootLines(root: string): ReadonlyArray<string> {
  return existsSync(join(repoSidecar(root), PERSONAL_SETTINGS_LINE.slice(1))) ? [PERSONAL_SETTINGS_LINE] : []
}

/**
 * Whether the repo-relative `path` falls under an ignore `pattern` written the
 * way the ignore file writes them: a folder line covers everything inside it,
 * and a `*` stands for one path segment.
 */
function coveredBy(pattern: string, path: string): boolean {
  const body = pattern
    .replace(/\/$/, '')
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+')
  return new RegExp(pattern.endsWith('/') ? `^${body}/` : `^${body}$`).test(path)
}
