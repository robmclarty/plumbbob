// `plumbbob finish`: the close-out. It appends a `## Footprint` section (the
// contract paths touched, how the steps were proved, the size), the checkpoint
// SHAs and the per-step stats to report.md, makes the final commit, and clears
// the control state (the untracked session and step markers under
// `.plumbbob/`). The build folder is NOT deleted; the tracked
// `.plumbbob/builds/<slug>/` folder IS the archive: it merges with the branch
// and shows up in the PR, so nothing is copied into a separate local archive.
// A missing report never blocks the exit: guidance offers the artifact, it does
// not wall the door. The git footprint stays additive: one forward commit under
// the Conventional `chore(<scope>): finish` subject, with the `plumbbob finish`
// identifier riding a marker line at the head of the body so
// `git log --grep plumbbob` still finds it. The turn's forward pointer is
// printed here rather than by `handoff`, the one ending handoff cannot render:
// finish has just cleared the session it would read from.

import { keepPlanCurrent } from '../lib/planfile.ts'
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { commit, isDirty, stageAll } from '../lib/git.ts'
import { readCommitBody } from '../lib/commitbody.ts'
import {
  findRoot,
  buildFolder,
  buildFolderIgnored,
  buildScope,
  datedSlug,
  fileLocalRecord,
  localDir,
  today,
  checkpointsPath,
  clearBase,
  clearMark,
  clearTick,
  hasSession,
  intentPath,
  readStats,
  reportPath,
  resolveBuild,
  seamPath,
  setGrant,
  shownPath,
  spikePath,
  stateMoved,
  statePath,
  stepPath,
  unignoredControl,
  writeIgnores,
  type StepStats,
} from '../lib/sidecar.ts'
import { conventionalSubject, withMarker } from '../lib/commitmsg.ts'
import { gatherFootprint, renderFootprint } from '../lib/footprint.ts'
import { parseBuildScope, parseBuildTitle } from '../lib/intent.ts'
import { advisory, ending, notice, printEnding, transition } from '../lib/notice.ts'
import { uncoveredAdvisory } from './checkpoint.ts'

// The pointer finish leaves the turn on, as its state table's one row. Every
// other one is `handoff`'s, but a finished session has no state left to render
// from, and past a closed build the only move is framing the next goal.
const NEXT_UP = 'Nothing planned - /plumbbob:plan'

/**
 * Close out the active build: report tail, final commit, control-state cleanup.
 *
 * Requires an active session (the `.plumbbob/.state/STATE` sentinel). When report.md
 * exists it gains a `## Footprint` section (once a step has landed), a
 * `## Checkpoints` SHA list and a `## Stats` table first; when it doesn't,
 * finish notes the absence and proceeds; the exit is never gated on a report.
 */
export function finish(cwd: string, args: ReadonlyArray<string> = []): number {
  const root = findRoot(cwd)
  if (root === null || !hasSession(root)) {
    process.stderr.write(notice({ fact: 'no active session', remedy: 'plumbbob start "<title>"' }))
    return 1
  }

  // Checked before any of finish's writes: appendFootprint, appendCheckpointShas
  // and appendStats are plain appends, not idempotent, so a refusal after they
  // ran would duplicate those sections on retry. A socket stdin can never
  // deliver the requested body, so there is nothing to do first.
  const bodyResult = readCommitBody(args)
  if (!bodyResult.ok) {
    process.stderr.write(bodyResult.message)
    return 1
  }

  const { build: slug } = resolveBuild(root, args)

  // The last commit of the build carries plan.json as intent.md now reads.
  keepPlanCurrent(root, slug)

  const reported = existsSync(reportPath(root, slug))
  if (reported) {
    appendFootprint(root, slug)
    appendCheckpointShas(root, slug)
    appendStats(root, slug)
  }

  // The final commit: stage the report just written plus the build folder's tail
  // (a step's commit sweeps its own bookkeeping along with the work, so the last
  // step's `checkpoints` line lands one commit late and finish absorbs it) and
  // commit under the `finish` subject. `--allow-empty` (via `commit`) still marks
  // the narrative endpoint when the tree is already clean, or under `--local`,
  // where the whole record is ignored and there is nothing tracked to stage.
  // The sweep goes around any plumbbob path a tracked ignore file leaves
  // uncovered, as checkpoint's does.
  writeIgnores(root)
  const uncovered = unignoredControl(root)
  if (isDirty(root)) {
    stageAll(root, uncovered)
  }
  const sha = commit(root, subject(root, slug), withMarker('plumbbob finish', bodyResult.body ?? undefined))
  // Read while the session is still open, since a record kept out of git says
  // so in the ending rather than claiming it rides the branch, and a local
  // record is named for the title its plan still carries.
  const stays = whereTheRecordGoes(root, slug)
  const filedAs = slug === null && buildFolder(root, null) === localDir(root) ? filedName(root) : null

  // Clear the control state: the in-flight markers first, then the session
  // sentinel last (so "no session" flips exactly at the end). Deleting STATE also
  // drops the active-build cursor: cursor and session share that one file, so a
  // single delete does both. The tracked artifacts stay in place; only the
  // ephemera go.
  rmSync(seamPath(root, slug), { force: true })
  rmSync(stepPath(root, slug), { force: true })
  rmSync(spikePath(root, slug), { force: true })
  // The checkpoint latch's per-build entry stamp and the one-turn self-approval
  // grant go with the session: a grant lives one turn by construction, but only
  // because every tick rewrites it: the session's last tick was the last rewrite,
  // so left behind, a stale `auto` could self-approve the next session's first
  // landing.
  clearTick(root, slug)
  clearMark(root, slug)
  clearBase(root, slug)
  setGrant(root, null)
  rmSync(statePath(root), { force: true })

  // A local record is filed away once the session is closed, so the next
  // local start finds `local/` empty and this record keeps a folder of its
  // own. After the commit, not before it: a commit a hook refuses must leave
  // the open session its record where every verb reads it.
  const filed = filedAs === null ? null : fileLocalRecord(root, filedAs)
  const recordLine = filed === null ? `${stays.folder} ${stays.fate}` : `${shownPath(root, filed)}/ ${stays.fate}`

  // The whole ending in the fixed order: the lead line, the advisory that
  // qualifies it (finishing without a report is guidance, never a gate; the
  // session is already closed by the time it prints), and the state table's
  // pointer, which is the turn's last text. finish renders that pointer itself: it just cleared
  // the session `handoff` would read one from.
  printEnding(root, {
    tier: 'orientation',
    render: 'finish',
    text: ending({
      lead: transition({
        label: 'Session',
        fact: 'finished',
        detail: [sha.slice(0, 9), recordLine],
      }),
      advisories: [
        reported
          ? ''
          : advisory({
              fact: 'no report.md found',
              detail: ['finished without one', 'no gate here by design'],
              remedy: '/plumbbob:finish normally writes the report first',
            }),
        uncoveredAdvisory(uncovered),
      ],
      state: [{ label: 'Next Up', value: NEXT_UP }],
    }),
  })
  return 0
}

/**
 * Where the finished build's record sits and what becomes of it, as the
 * ending's lead line says it: a tracked build folder rides the branch into the
 * PR, while a record git ignores (a local session's, a build kept local, or
 * one in a repo that ignores the sidecar) stays untracked in this worktree,
 * and one under a moved root stays outside the repo, where git never sees it.
 */
function whereTheRecordGoes(root: string, slug: string | null): { readonly folder: string; readonly fate: string } {
  const folder = `${shownPath(root, buildFolder(root, slug))}/`
  if (stateMoved()) return { folder, fate: 'stays outside the repo' }
  return { folder, fate: buildFolderIgnored(root, slug) ? 'stays here, untracked' : 'rides your branch into the PR' }
}

/**
 * The name a finished local record is filed under: today's date and the
 * title its plan carries, the way `start` names a tracked build's folder, or
 * the date and `local` when the title holds no letter or digit or the plan
 * cannot be read.
 */
function filedName(root: string): string {
  let title = ''
  try {
    title = parseBuildTitle(readFileSync(intentPath(root, null), 'utf8'))
  } catch {
    // No plan to read: the dated fallback names the folder.
  }
  const dated = datedSlug(title)
  return dated.length > 0 ? dated : `${today()}-local`
}

/**
 * The CLI-owned final-commit subject: `chore(<scope>): finish`.
 *
 * The scope resolves through the same build-default fallback chain as the plan
 * and step subjects: the intent.md `**Scope:**` header field, else the build
 * slug, else bare (for example `--local`). The `plumbbob finish` identifier rides the
 * body marker, not the subject.
 */
function subject(root: string, slug: string | null): string {
  return conventionalSubject({ type: 'chore', scope: buildDefaultScope(root, slug), description: 'finish' })
}

/**
 * Resolve the commit scope: the intent.md `**Scope:**` header, else the slug.
 *
 * Twin of checkpoint.ts's helper: same fallback chain, but with this verb's own
 * `slug` resolution instead of the active-build cursor.
 */
function buildDefaultScope(root: string, slug: string | null): string | null {
  try {
    const fromHeader = parseBuildScope(readFileSync(intentPath(root, slug), 'utf8'))
    if (fromHeader !== null) {
      return fromHeader
    }
  } catch {
    // no intent.md: fall through to the slug rung.
  }
  return buildScope(slug)
}

/**
 * Append the build's footprint to report.md as a `## Footprint` section, ahead
 * of `## Checkpoints`: the contract paths the build touched, how its landed
 * steps were proved, and the size of what they changed.
 *
 * The CLI renders it from the ledger, the commits on the branch, the tree as it
 * stands, the plan's proofs and the `contractPaths` setting, so the model
 * writes none of it.
 * Skipped when no step landed. Best-effort, as `## Checkpoints` is: a file
 * that will not read, a commit that will not resolve, or an append that fails
 * leaves the section out, and finish goes on to the same exit.
 */
function appendFootprint(root: string, slug: string | null): void {
  try {
    const facts = gatherFootprint(root, slug)
    const section = facts === null ? null : renderFootprint(facts)
    if (section !== null) {
      appendFileSync(reportPath(root, slug), `\n${section}`)
    }
  } catch {
    // best-effort: the footprint is information, and finish never fails for it.
  }
}

/**
 * Roll the per-step receipts into report.md as a `## Stats` table.
 *
 * One row per step plus totals (red checks, drift warnings, reverts,
 * wall-clock) so "is the loop worth it?" is a table, not a feeling. A `plan
 * edits` column joins them only when a step landed with an edited plan, so a
 * build where none did reads as it always has. Silently skipped when nothing
 * accrued (a build with no red/revert/drift and no `build <n>` stamps has
 * nothing to say).
 */
function appendStats(root: string, slug: string | null): void {
  const stats = readStats(root, slug)
  const steps = Object.keys(stats)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
  if (steps.length === 0) {
    return
  }
  const totals = { redChecks: 0, driftWarnings: 0, planEdits: 0, reverts: 0, wallMs: 0 }
  for (const n of steps) {
    const s = stats[String(n)] ?? {}
    totals.redChecks += s.redChecks ?? 0
    totals.driftWarnings += s.driftWarnings ?? 0
    totals.planEdits += s.planEdits ?? 0
    totals.reverts += s.reverts ?? 0
    totals.wallMs += wallClockMs(s) ?? 0
  }
  // The cell a row gains under the `plan edits` column, or nothing without it.
  const edited = (count: number): string => (totals.planEdits > 0 ? ` ${count} |` : '')
  const rows = steps.map((n) => {
    const s = stats[String(n)] ?? {}
    return `| ${n} | ${s.redChecks ?? 0} | ${s.driftWarnings ?? 0} |${edited(s.planEdits ?? 0)} ${s.reverts ?? 0} | ${formatWall(wallClockMs(s))} |`
  })
  appendFileSync(
    reportPath(root, slug),
    [
      '',
      '## Stats',
      '',
      `| step | red checks | drift warnings |${totals.planEdits > 0 ? ' plan edits |' : ''} reverts | wall-clock |`,
      `| ---- | ---------- | -------------- |${totals.planEdits > 0 ? ' ---------- |' : ''} ------- | ---------- |`,
      ...rows,
      `| **total** | ${totals.redChecks} | ${totals.driftWarnings} |${edited(totals.planEdits)} ${totals.reverts} | ${formatWall(totals.wallMs > 0 ? totals.wallMs : null)} |`,
      '',
    ].join('\n'),
  )
}

/**
 * Milliseconds from a step's entry stamp to its landing stamp, or null when
 * either timestamp is missing or malformed.
 */
function wallClockMs(s: StepStats): number | null {
  if (s.startedAt === undefined || s.landedAt === undefined) {
    return null
  }
  const ms = Date.parse(s.landedAt) - Date.parse(s.startedAt)
  return Number.isFinite(ms) && ms >= 0 ? ms : null
}

/**
 * Format a wall-clock duration for the stats table.
 *
 * An em dash when unknown (a hand-built step never ran `build <n>`, so it has no
 * startedAt), `<1m` under a minute, whole minutes otherwise.
 */
function formatWall(ms: number | null): string {
  if (ms === null) {
    return '—'
  }
  return ms < 60_000 ? '<1m' : `${Math.round(ms / 60_000)}m`
}

/**
 * Append the recorded checkpoints (baseline + each `step n <sha>`) to report.md
 * as a `## Checkpoints` section.
 *
 * The report rides the branch into the PR, so it carries the SHAs with it.
 * Best-effort: an unreadable checkpoints file yields an empty list.
 */
function appendCheckpointShas(root: string, slug: string | null): void {
  let raw = ''
  try {
    raw = readFileSync(checkpointsPath(root, slug), 'utf8')
  } catch {
    raw = ''
  }
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => `- ${l}`)
  appendFileSync(reportPath(root, slug), ['', '## Checkpoints', '', ...lines, ''].join('\n'))
}
