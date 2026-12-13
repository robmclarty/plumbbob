// Thin git wrapper over `node:child_process`: the CLI stays on node builtins
// plus a small deliberate dependency allowlist, and subprocess spawning is
// centralized in files like this one. Plumbbob's git footprint is additive by
// rule: these helpers read, locate, stage, and commit forward, and reset
// `--hard` only to plumbbob's own recorded checkpoint SHAs: never a
// history-rewriting operation on anything pushed.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

/**
 * Run git in `root` and return its trimmed stdout.
 *
 * stderr is discarded and a non-zero exit throws: callers that tolerate
 * failure wrap the call in their own try/catch.
 */
function runGit(root: string, args: ReadonlyArray<string>): string {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
}

/**
 * The git toplevel for `cwd`, or null when `cwd` is not inside a git repo.
 */
export function findRepoRoot(cwd: string): string | null {
  try {
    return runGit(cwd, ['rev-parse', '--show-toplevel'])
  } catch {
    return null
  }
}

/**
 * Absolute path to a file inside the repo's *common* git dir.
 *
 * `--git-path` maps common-dir entries like `info/exclude` to the shared file
 * even from a linked worktree (whose per-worktree gitdir has no `info/` and
 * which git never reads for excludes). Plumbbob only reads that file now, for
 * the lines an earlier version wrote there. The result is relative to `root`
 * unless already absolute.
 */
export function gitPath(root: string, relative: string): string {
  const out = runGit(root, ['rev-parse', '--git-path', relative])
  return isAbsolute(out) ? out : join(root, out)
}

/**
 * The SHA of the current HEAD commit.
 */
export function headSha(root: string): string {
  return runGit(root, ['rev-parse', 'HEAD'])
}

/**
 * True when the repo has at least one commit (HEAD resolves).
 */
export function hasCommit(root: string): boolean {
  try {
    runGit(root, ['rev-parse', '--verify', 'HEAD'])
    return true
  } catch {
    return false
  }
}

/**
 * The git blob hash of a file as it stands in the working tree, in full, or
 * null when the file is absent or git cannot hash it.
 *
 * `git hash-object` names the blob a commit of the file would store, tracked
 * or not, so a lockfile edited and not yet committed already reads as moved.
 * The research stamp records these to say what the world looked like when the
 * research was done. `path` is repo-relative; the `--` guards one that opens
 * on a dash. Information, never a gate: best-effort and never throws.
 */
export function blobHash(root: string, path: string): string | null {
  try {
    const hash = runGit(root, ['hash-object', '--', path])
    return /^[0-9a-f]{40,64}$/.test(hash) ? hash : null
  } catch {
    return null
  }
}

/**
 * Dirty = any tracked change or non-ignored untracked file.
 */
export function isDirty(root: string): boolean {
  return runGit(root, ['status', '--porcelain']).length > 0
}

/**
 * Dirty the way `isDirty` reads it, except that the untracked files named in
 * `untracked` (repo-relative) do not count.
 *
 * `start` uses it to let the settings scaffold `setup` wrote stand untracked
 * beside a clean baseline, the same file `start` would write itself. Every
 * untracked file is listed one by one, so an untracked folder holding the
 * scaffold and anything else still reads as dirty.
 */
export function isDirtyBeyond(root: string, untracked: ReadonlyArray<string>): boolean {
  const allowed = new Set(untracked.map((path) => `?? ${path}`))
  return runGit(root, ['status', '--porcelain', '--untracked-files=all'])
    .split('\n')
    .some((line) => line.length > 0 && !allowed.has(line))
}

/**
 * The body line that marks a plan commit made by hand (a `chore(plan)`
 * harvest). A harvest lands between nearly every step, so counting it as
 * out-of-band would trip the advisory on routine housekeeping and stop meaning
 * anything within three steps. `status` and `handoff` both pass it to
 * `commitsSince`, which is what keeps the two counts one quantity.
 */
export const PLAN_COMMIT_MARKER = '^plumbbob plan$'

/**
 * The number of commits on HEAD not reachable from `sha`: `git rev-list
 * --count --first-parent <sha>..HEAD`.
 *
 * `status` and `handoff` both read this for their out-of-band count: one
 * neutral note when commits landed since the last checkpoint outside
 * plumbbob's ledger (out-of-band commits are surfaced, never blocked). Two
 * mechanisms keep plumbbob's own commits out of that count. A commit any
 * plumbbob verb makes is recorded in the ledger and becomes the anchor, so the
 * range starts after it. A plan commit made by hand carries
 * `PLAN_COMMIT_MARKER` on a line of its body, and both callers pass it as
 * `excluding` so the range drops it. `--first-parent` keeps the count on the
 * branch's own line: merging upstream reads as the one merge commit, not the
 * dozens it carried; those didn't land "outside the ledger" in any sense the
 * receipt should nag about. `excluding` is a commit-message pattern whose
 * matches are left out of the count.
 *
 * Best-effort and never throws: 0 when the range is empty, `sha` is unknown to
 * the repo, or HEAD is unborn: the count is informational (the human commits
 * freely), never a gate.
 */
export function commitsSince(root: string, sha: string, excluding?: string): number {
  try {
    const skip = excluding === undefined ? [] : ['--grep', excluding, '--invert-grep']
    const n = Number.parseInt(runGit(root, ['rev-list', '--count', '--first-parent', ...skip, `${sha}..HEAD`]), 10)
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

/**
 * One changed file in the step's product: its added/removed line counts, its
 * path, and whether git has never seen it before.
 */
export type NumstatEntry = {
  readonly added: number
  readonly removed: number
  readonly path: string
  readonly untracked: boolean
}

/**
 * The step's whole product, one entry per file: everything changed since HEAD,
 * staged or not, plus every non-ignored untracked file counted as all-added
 * lines.
 *
 * That universe is the one `checkpoint`'s drift warning already uses after it
 * stages, so the pause and the boundary measure the same thing. `diff HEAD`
 * (rather than a working-tree diff merged with a cached one) nets a file
 * staged and then edited again into a single row; `--no-renames` keeps a
 * staged `git mv` as two plain paths instead of one `{old => new}` arrow,
 * which is also the shape the seam row wants. A tracked path arrives as it is
 * on disk (`-z`), never in the quoted form git prints for a byte outside
 * ASCII, a double quote or a tab.
 *
 * This feeds the recap's `diff` and `seam` rows at the pause: information,
 * never a gate, so it is best-effort and never throws ([] on any failure).
 */
export function diffNumstat(root: string): ReadonlyArray<NumstatEntry> {
  return [...trackedNumstat(root), ...untrackedNumstat(root)]
}

/**
 * The tracked half of `diffNumstat`: what differs from HEAD, index included.
 */
function trackedNumstat(root: string): ReadonlyArray<NumstatEntry> {
  let out: string
  try {
    out = runGit(root, ['diff', '--numstat', '--no-renames', '-z', 'HEAD'])
  } catch {
    return []
  }
  return numstatLines(out)
}

/**
 * One commit's product, one entry per file: what it changed against its
 * parent, or against the empty tree for a root commit.
 *
 * The stop card's range readout reads this for each checkpoint the range
 * landed, where the pause reads `diffNumstat` for the working tree: a landed
 * step's work is its commit, and the tree is clean by then. `--no-renames`
 * keeps a moved file as two plain paths, the shape the seam row wants, as it
 * does at the pause. `-z` keeps each path as it is on disk: without it git
 * quotes and escapes a path holding a byte outside ASCII, a double quote or a
 * tab, and a quoted path sits under no seam and no contract entry.
 *
 * Information, never a gate: best-effort and never throws ([] for a sha the
 * repo does not know).
 */
export function commitNumstat(root: string, sha: string): ReadonlyArray<NumstatEntry> {
  let out: string
  try {
    out = runGit(root, ['diff-tree', '--no-commit-id', '--numstat', '--no-renames', '-r', '--root', '-z', sha])
  } catch {
    return []
  }
  return numstatLines(out)
}

/**
 * Whether `sha` names a commit this repo holds.
 *
 * `commitNumstat` reads [] for a commit that changed nothing and for a sha the
 * repo does not know alike, so a caller that has to tell the two apart asks
 * here first. Best-effort and never throws: false for a sha that names no
 * commit, and outside a repo.
 */
export function isCommit(root: string, sha: string): boolean {
  try {
    runGit(root, ['cat-file', '-e', `${sha}^{commit}`])
    return true
  } catch {
    return false
  }
}

/**
 * The branch `HEAD` names, short form, or null when `HEAD` is detached or
 * the name cannot be read. Never throws.
 */
export function currentBranch(root: string): string | null {
  try {
    const name = runGit(root, ['symbolic-ref', '--short', '-q', 'HEAD'])
    return name.length > 0 ? name : null
  } catch {
    return null
  }
}

/**
 * Whether `sha` is on the current branch: HEAD itself, or a commit HEAD
 * descends from.
 *
 * A commit a `revert` rewound past stays in the repo, and so stays on the
 * ledger, without being part of what the branch holds; `isCommit` is true for
 * it and this is false. Best-effort and never throws: false for a sha the
 * repo does not know, with HEAD unborn, and outside a repo.
 */
export function isAncestor(root: string, sha: string): boolean {
  try {
    runGit(root, ['merge-base', '--is-ancestor', sha, 'HEAD'])
    return true
  } catch {
    return false
  }
}

/**
 * `--numstat -z` output as entries: `-` (a binary file) counts 0, and every
 * path is one git has a blob for.
 *
 * Each record ends on a NUL and holds the two counts and the path, tabs
 * between them, so a tab inside the path is the path's own.
 */
function numstatLines(out: string): ReadonlyArray<NumstatEntry> {
  return out
    .split('\0')
    .filter((record) => record.length > 0)
    .map((record) => {
      const [added, removed, ...path] = record.split('\t')
      return { added: toCount(added), removed: toCount(removed), path: path.join('\t'), untracked: false }
    })
}

/**
 * The commits on the first-parent line from `from` (exclusive) to `to`
 * (inclusive), newest first, leaving out those whose message matches
 * `excluding`.
 *
 * The stop card counts the commits outside the ledger across a range with
 * this, the way `commitsSince` counts them since the last checkpoint: the
 * caller takes the ledger's own shas out of the list, and passes
 * `PLAN_COMMIT_MARKER` so a hand-made plan commit never reads as out-of-band.
 *
 * Best-effort and never throws: [] for an empty span or a sha the repo does
 * not know.
 */
export function commitsBetween(root: string, from: string, to: string, excluding?: string): ReadonlyArray<string> {
  try {
    const skip = excluding === undefined ? [] : ['--grep', excluding, '--invert-grep']
    const out = runGit(root, ['rev-list', '--first-parent', ...skip, `${from}..${to}`])
    return out.length === 0 ? [] : out.split('\n')
  } catch {
    return []
  }
}

/**
 * The untracked half of `diffNumstat`: every non-ignored new file, counted as
 * all-added lines.
 *
 * The count is read in node rather than spawned per file: the alternative
 * (`git diff --no-index --numstat /dev/null <path>`) exits 1 by design and
 * prints the path in rename shape, so it needs an exit-1 catch and an arrow
 * parser for every file. The trade-off, accepted: gitattributes are not
 * consulted for a file git has never seen.
 */
function untrackedNumstat(root: string): ReadonlyArray<NumstatEntry> {
  let paths: ReadonlyArray<string>
  try {
    paths = untrackedPaths(root)
  } catch {
    return []
  }
  return paths.map((path) => ({ added: addedLines(join(root, path)), removed: 0, path, untracked: true }))
}

/**
 * The line count a numstat row would carry for a whole new file: newlines, plus
 * one for an unterminated last line, the way git counts it.
 *
 * A NUL byte in the first 8000 bytes means binary, which numstat prints as `-`
 * and `toCount` reads as 0. An unreadable file counts 0 as well, and the caller
 * keeps its path either way: the seam row still has to see it.
 */
function addedLines(absolute: string): number {
  let buffer: Buffer
  try {
    buffer = readFileSync(absolute)
  } catch {
    return 0
  }
  if (buffer.subarray(0, 8000).includes(0)) {
    return 0
  }
  if (buffer.length === 0) {
    return 0
  }
  let lines = 0
  for (const byte of buffer) {
    if (byte === 0x0a) {
      lines += 1
    }
  }
  return buffer[buffer.length - 1] === 0x0a ? lines : lines + 1
}

/**
 * A numstat count field as a number: `-` (a binary file) and anything else
 * unparseable read as 0.
 */
function toCount(field: string | undefined): number {
  const n = Number.parseInt(field ?? '', 10)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/**
 * The raw patch for `entries` (everything since HEAD, new files included), or
 * '' when nothing differs or git refuses.
 *
 * Tracked paths come through one `git diff HEAD`; an untracked file has no
 * blob to diff, so each goes through `git diff --no-index` against /dev/null,
 * which prints the same `new file mode` header a staged new file gets. That
 * form implies `--exit-code`, so a patch arrives as a thrown status 1 with the
 * text on `stdout`. Entries counted at 0 added lines are skipped: they would
 * produce nothing, and skipping them caps the spawns at the inline threshold.
 *
 * Only the pause's inline-diff fence reads this, and only after the numstat
 * count came in at 20 changed lines or fewer, so the patch is always small.
 * Best-effort like diffNumstat: information, never a gate.
 */
export function diffPatch(root: string, entries: ReadonlyArray<NumstatEntry>): string {
  const tracked = entries.filter((e) => !e.untracked).map((e) => e.path)
  const pieces: string[] = []
  if (tracked.length > 0) {
    try {
      pieces.push(runGit(root, ['diff', '--no-renames', 'HEAD', '--', ...tracked]))
    } catch {
      // best-effort: a path git refuses drops out of the fence, the rest stays.
    }
  }
  for (const entry of entries) {
    if (!entry.untracked || entry.added === 0) {
      continue
    }
    pieces.push(noIndexPatch(root, entry.path))
  }
  return pieces.filter((piece) => piece.length > 0).join('\n')
}

/**
 * One untracked file's patch, `git diff --no-index` against /dev/null.
 *
 * The path stays repo-relative so the header reads `+++ b/src/new.ts`, the same
 * shape `diff HEAD` prints for a staged new file. `--no-index` implies
 * `--exit-code`: status 1 is the success case, and `encoding` is set on the
 * spawn, so git's output arrives as a string on the error.
 */
function noIndexPatch(root: string, path: string): string {
  try {
    return runGit(root, ['diff', '--no-index', '--', '/dev/null', path])
  } catch (error) {
    const failure = error as { status?: number; stdout?: string }
    return failure.status === 1 && typeof failure.stdout === 'string' ? failure.stdout.trim() : ''
  }
}

// --- mutation helpers (build-loop: done checkpoints, revert resets). Additive
// only: stage/commit forward, reset --hard to a recorded checkpoint SHA. ---

/**
 * Stage everything (`git add -A`): the checkpoint sweep that carries the work
 * plus plumbbob's own bookkeeping into one commit.
 *
 * `excluding` names repo-relative paths or globs the sweep must go around,
 * passed to git as exclusion patterns: the plumbbob files a repo's own ignore
 * rules leave uncovered, which would otherwise ride the commit. With none, the
 * call is the plain `git add -A` it always was.
 */
export function stageAll(root: string, excluding: ReadonlyArray<string> = []): void {
  if (excluding.length === 0) {
    runGit(root, ['add', '-A'])
    return
  }
  runGit(root, ['add', '-A', '--', '.', ...excluding.map((path) => `:(exclude)${path}`)])
}

/**
 * Stage a single path (vs `stageAll`'s `-A`), returning whether it staged.
 *
 * The plan-approval commit stages only the build's artifact folder so the
 * first step's diff can't absorb the plan scaffold: plan approval gets its
 * own commit. `path` may be absolute or repo-relative; git resolves it
 * against `root`. The `--` guards a path that could look like a flag.
 *
 * A repo that gitignores the sidecar has decided not to track it, and git
 * hard-refuses an explicit `git add` of an ignored path, so probe
 * `check-ignore` first: an ignored path is skipped and returns false (the
 * caller's commit is then record-only), a tracked one stages and returns true.
 * Never `git add -f`: honoring the repo's exclusion is the whole point.
 * `excluding` names paths or globs inside it the add goes around, the way
 * `stageAll` takes them.
 */
export function stagePath(root: string, path: string, excluding: ReadonlyArray<string> = []): boolean {
  if (isIgnored(root, path)) {
    return false
  }
  runGit(root, ['add', '--', path, ...excluding.map((pattern) => `:(exclude)${pattern}`)])
  return true
}

/**
 * Whether git ignores `path`: a `git check-ignore -q` probe.
 *
 * Exit 0 means ignored; exit 1 means not (execFileSync throws on the non-zero,
 * caught and read as false); any other status (128, a genuine failure)
 * propagates. `path` may be absolute or repo-relative.
 */
export function isIgnored(root: string, path: string): boolean {
  try {
    runGit(root, ['check-ignore', '-q', '--', path])
    return true
  } catch (error) {
    if ((error as { status?: number }).status === 1) {
      return false
    }
    throw error
  }
}

/**
 * Whether git tracks `path`: it is in the index, committed or staged.
 *
 * Best-effort: a probe that fails reads as not tracked. `path` may be
 * absolute or repo-relative.
 */
export function isTracked(root: string, path: string): boolean {
  return trackedPaths(root, [path]).length > 0
}

/**
 * The repo-relative paths git tracks under any of `specs`, in one
 * `git ls-files`. A spec may be a folder or a glob. Best-effort: a probe
 * that fails reads as none tracked.
 */
export function trackedPaths(root: string, specs: ReadonlyArray<string>): ReadonlyArray<string> {
  if (specs.length === 0) return []
  try {
    const out = runGit(root, ['ls-files', '--', ...specs])
    return out.length === 0 ? [] : out.split('\n')
  } catch {
    return []
  }
}

/**
 * Which of `paths` git ignores, from every source it reads (the repo's ignore
 * files, info/exclude, the global excludes file), in one `git check-ignore`.
 *
 * The paths need not exist, so a pattern can be probed by a path it would
 * match. Exit 1 means none of them is ignored; any other failure propagates,
 * as `isIgnored` does.
 */
export function ignoredPaths(root: string, paths: ReadonlyArray<string>): ReadonlySet<string> {
  if (paths.length === 0) return new Set()
  try {
    return new Set(runGit(root, ['check-ignore', '--', ...paths]).split('\n'))
  } catch (error) {
    if ((error as { status?: number }).status === 1) {
      return new Set()
    }
    throw error
  }
}

/**
 * The repo-relative paths of non-ignored untracked files.
 */
export function untrackedPaths(root: string): ReadonlyArray<string> {
  const out = runGit(root, ['ls-files', '--others', '--exclude-standard'])
  return out.length === 0 ? [] : out.split('\n')
}

/**
 * Commit whatever is staged as a checkpoint and return its SHA.
 *
 * `--allow-empty` so a step that touched only ignored files still gets a
 * checkpoint to revert to. An optional `body` becomes the commit message body:
 * git joins the two `-m` paragraphs with a blank line, so the CLI-owned
 * subject stays the first line and the body rides beneath it.
 */
export function commit(root: string, subject: string, body?: string): string {
  const message = body ? ['-m', subject, '-m', body] : ['-m', subject]
  runGit(root, ['commit', '--allow-empty', ...message])
  return headSha(root)
}

/**
 * The `--stat` summary of what is currently staged (vs HEAD): the diffstat
 * the deterministic checkpoint body carries when no `--body` prose arrives.
 * Empty when nothing is staged.
 */
export function stagedStat(root: string): string {
  return runGit(root, ['diff', '--cached', '--stat'])
}

/**
 * The repo-relative paths currently staged (vs HEAD): the set `checkpoint`
 * checks against the step's seam (its granted edit paths) to warn about scope
 * drift. Empty when nothing is staged.
 */
export function stagedPaths(root: string): ReadonlyArray<string> {
  const out = runGit(root, ['diff', '--cached', '--name-only'])
  return out.length === 0 ? [] : out.split('\n')
}

/**
 * Reset the worktree hard to `sha`: only ever one of plumbbob's own recorded
 * checkpoint SHAs, and only `revert` imports this (an ast-grep rule pins that
 * single importer).
 */
export function resetHard(root: string, sha: string): void {
  runGit(root, ['reset', '--hard', sha])
}
