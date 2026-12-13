import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { finish } from '../finish.ts'
import { revert } from '../revert.ts'
import { advisory, ending, transition } from '../../lib/notice.ts'
import { settingsPath } from '../../lib/settings.ts'
import { start } from '../start.ts'
import { bumpStepStat, checkpointsPath, grantPath, hasSession, intentPath, reportPath, sidecarRoot, stampStepStat, tickPath, today, writeControl, statePath } from '../../lib/sidecar.ts'
import { cleanupTempRepos, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'
import { cleanupFixtures, makeFixtureRepo, runCli } from '../../../test/helpers/fixture-repo.ts'
import { runCliWithSocketStdin } from '../../../test/helpers/socket-stdin.ts'

afterAll(cleanupTempRepos)
afterAll(cleanupFixtures)

function subject(dir: string): string {
  return execFileSync('git', ['-C', dir, 'log', '-1', '--format=%s'], { encoding: 'utf8' }).trim()
}

describe('finish', () => {
  it('finishes a --local build with nothing under .plumbbob/ tracked, the seeded settings included', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Local run', '--local']))
    writeFileSync(reportPath(dir, null), '# Report\n')
    expect(captureIo(() => finish(dir)).code).toBe(0)
    const tracked = execFileSync('git', ['-C', dir, 'ls-files'], { encoding: 'utf8' })
    expect(tracked).not.toContain('.plumbbob/')
    expect(execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' })).toBe('')
  })

  it('files a --local record under local/done/<date>-<title>/ and says where it stays, never that it rides the branch, D193 (local-record-filed)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Local ending', '--local']))
    const local = join(dir, '.plumbbob', 'local')
    writeFileSync(join(local, 'report.md'), '# Report\n')
    writeFileSync(join(local, 'stats.json'), '{"1":{"redChecks":3}}\n')
    mkdirSync(join(local, 'evidence', '1'), { recursive: true })
    writeFileSync(join(local, 'evidence', '1', 'shot.txt'), 'seen\n')
    const intent = readFileSync(join(local, 'intent.md'), 'utf8')
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    const filed = `.plumbbob/local/done/${today()}-local-ending`
    const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim().slice(0, 9)
    expect(stdout).toContain(transition({ label: 'Session', fact: 'finished', detail: [sha, `${filed}/ stays here, untracked`] }))
    expect(stdout).not.toContain('rides your branch')
    // The whole record went, byte for byte, and local/ holds nothing else.
    expect(readdirSync(local)).toEqual(['done'])
    expect(readFileSync(join(dir, filed, 'intent.md'), 'utf8')).toBe(intent)
    expect(readFileSync(join(dir, filed, 'stats.json'), 'utf8')).toBe('{"1":{"redChecks":3}}\n')
    expect(readFileSync(join(dir, filed, 'evidence', '1', 'shot.txt'), 'utf8')).toBe('seen\n')
    expect(readFileSync(join(dir, filed, 'report.md'), 'utf8')).toContain('## Checkpoints')
    expect(execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' })).toBe('')
  })

  it('lets the next --local start open on an empty local/, and files a second record of the same name beside the first', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Same title', '--local']))
    writeFileSync(join(dir, '.plumbbob', 'local', 'stats.json'), '{"1":{"redChecks":3}}\n')
    expect(captureIo(() => finish(dir)).code).toBe(0)
    const again = await captureIoAsync(() => start(dir, ['Same title', '--local']))
    expect(again.code).toBe(0)
    expect(existsSync(join(dir, '.plumbbob', 'local', 'stats.json'))).toBe(false)
    const { stdout } = captureIo(() => finish(dir))
    const done = join(dir, '.plumbbob', 'local', 'done')
    expect(stdout).toContain(`.plumbbob/local/done/${today()}-same-title-2/ stays here, untracked`)
    expect(readdirSync(done).sort()).toEqual([`${today()}-same-title`, `${today()}-same-title-2`])
    expect(readFileSync(join(done, `${today()}-same-title`, 'stats.json'), 'utf8')).toBe('{"1":{"redChecks":3}}\n')
  })

  it('names the filed folder by the date and `local` when the plan carries no title to slug', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['!!!', '--local']))
    const { stdout } = captureIo(() => finish(dir))
    expect(stdout).toContain(`.plumbbob/local/done/${today()}-local/ stays here, untracked`)
  })

  it('tells a build kept local its folder stays here, untracked, D186 (keep-local-ignores-the-build)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Kept local', '--slug', 'kept-local']))
    await captureIoAsync(() => start(dir, ['--local']))
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    expect(stdout).toContain('.plumbbob/builds/kept-local/ stays here, untracked')
    expect(stdout).not.toContain('rides your branch')
  })

  it('tells a session under a moved root its record stays outside the repo, D181 (state-dir-env)', async () => {
    const dir = makeTempRepo()
    const state = join(makeTempRepo(), 'state')
    const before = process.env.PLUMBBOB_STATE_DIR
    process.env.PLUMBBOB_STATE_DIR = state
    try {
      await captureIoAsync(() => start(dir, ['Moved ending']))
      const { code, stdout } = captureIo(() => finish(dir))
      expect(code).toBe(0)
      expect(stdout).toContain(`${state}/local/done/${today()}-moved-ending/ stays outside the repo`)
      expect(stdout).not.toContain('rides your branch')
    } finally {
      if (before === undefined) delete process.env.PLUMBBOB_STATE_DIR
      else process.env.PLUMBBOB_STATE_DIR = before
    }
  })

  it('stages around what a tracked sidecar ignore file leaves uncovered, and names doctor once', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Theirs', '--slug', 'theirs']))
    writeFileSync(join(sidecarRoot(dir), '.gitignore'), '/settings.local.json\n')
    execFileSync('git', ['-C', dir, 'add', '-f', '.plumbbob/.gitignore'])
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'track the sidecar ignore file'])
    writeControl(join(sidecarRoot(dir), '.state', 'TURN'), '4\n')
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    const committed = execFileSync('git', ['-C', dir, 'show', '--name-only', '--format=', 'HEAD'], { encoding: 'utf8' })
    expect(committed).toContain('.plumbbob/builds/theirs/intent.md')
    expect(committed).not.toContain('.state/')
    expect(stdout).toContain('Git does not ignore 3 plumbbob paths')
    expect(stdout).toContain('plumbbob doctor names the ignore lines this repo lacks')
  })

  it('makes the final commit, keeps the folder in place, and ends the session', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Finishing up', '--slug', 'finishing-up']))
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    expect(hasSession(dir)).toBe(false)
    // the tracked build folder itself is the archive: intent.md stays, and no archive/ is created.
    expect(existsSync(intentPath(dir))).toBe(true)
    expect(existsSync(join(sidecarRoot(dir), 'archive'))).toBe(false)
    expect(subject(dir)).toBe('chore(finishing-up): finish') // Conventional Commits subject; the `plumbbob finish` marker rides in the body
    const body = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%b'], { encoding: 'utf8' })
    expect(body).toContain('plumbbob finish')
    // Short SHA (exactly 9 hex) and the archive pointer, then the forward pointer
    // finish prints itself: the line states its fact and the pointer states the move.
    const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim().slice(0, 9)
    expect(stdout).toBe(
      ending({
        lead: transition({
          label: 'Session',
          fact: 'finished',
          detail: [sha, '.plumbbob/builds/finishing-up/ rides your branch into the PR'],
        }),
        advisories: [
          advisory({
            fact: 'no report.md found',
            detail: ['finished without one', 'no gate here by design'],
            remedy: '/plumbbob:finish normally writes the report first',
          }),
        ],
        state: [{ label: 'Next Up', value: 'Nothing planned - /plumbbob:plan' }],
      }),
    )
  })

  it('clears the cursor by removing STATE and leaves a clean tree', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Cursor gone']))
    captureIo(() => finish(dir))
    // Cursor and session share the STATE file, so one delete both closes the session
    // and clears the cursor: there is no separate settings.local.json write to undo.
    expect(hasSession(dir)).toBe(false)
    expect(existsSync(statePath(dir))).toBe(false)
    expect(execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim()).toBe('')
  })

  it('clears the one-turn GRANT and the entry TICK with the session — D64 (approval-latch), D65 (human-typed-grants)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Latch state gone', '--slug', 'latch-state-gone']))
    // The session's last tick minted a grant and a build stamped its entry; neither
    // may survive into the next session.
    writeControl(grantPath(dir), 'auto\n')
    writeControl(tickPath(dir, 'latch-state-gone'), '4\n')
    captureIo(() => finish(dir))
    expect(existsSync(grantPath(dir))).toBe(false)
    expect(existsSync(tickPath(dir, 'latch-state-gone'))).toBe(false)
  })

  it('appends the checkpoint SHAs to the report when one is present', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['With report']))
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    const report = readFileSync(reportPath(dir), 'utf8')
    // The exact section shape: blank line, heading, blank line, bullets.
    expect(report).toContain('\n## Checkpoints\n\n- baseline')
    expect(report).toMatch(/- baseline [0-9a-f]{40}/)
  })

  it('writes an empty Checkpoints section when the checkpoints file is unreadable', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No checkpoints']))
    writeFileSync(reportPath(dir), '# Report\n')
    rmSync(checkpointsPath(dir), { force: true })
    captureIo(() => finish(dir))
    const report = readFileSync(reportPath(dir), 'utf8')
    expect(report).toContain('## Checkpoints')
    expect(report).not.toMatch(/^- /m) // best-effort: no bullets, no crash, no junk
  })

  it('notes a missing report but finishes anyway — D9 (finish-no-gate)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No report']))
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    expect(stdout).toContain('No report.md found ⚠ (finished without one, no gate here by design)')
  })

  it('points past the finished session itself — D32 (handoff-owns-every-pointer)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Nothing after this']))
    const { code, stdout } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    // The one ending handoff cannot render: finish has just deleted the session
    // it would read, so the pointer is printed here, the state table's one row,
    // last, and blank-line separated.
    expect(stdout.endsWith('\n\n| **Next Up** | Nothing planned - /plumbbob:plan |\n| --- | --- |\n\n')).toBe(true)
  })

  it('refuses with no active session', async () => {
    const { code, stderr } = captureIo(() => finish(makeTempRepo()))
    expect(code).toBe(1)
    expect(stderr).toContain('no active session')
  })

  it('--body on an interactive TTY finishes subject-only instead of blocking', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Tty body', '--slug', 'tty-body']))
    const stdin = process.stdin as unknown as { isTTY?: boolean }
    const hadTty = stdin.isTTY
    stdin.isTTY = true // a terminal never sends EOF: the read must be skipped, not hung
    try {
      const { code } = captureIo(() => finish(dir, ['--body']))
      expect(code).toBe(0)
    } finally {
      stdin.isTTY = hadTty
    }
    const body = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%b'], { encoding: 'utf8' })
    expect(body).toContain('plumbbob finish') // the marker still lands; no extra body, no hang
  })
})

// Twin of checkpoint.test.ts's socket-stdin suite: `finish --body` reads fd 0
// through the same commitbody.ts guard, so it must refuse rather than block
// on the same fd-0 shape an agent harness hands it.
describe('finish (subprocess) — --body on a socket stdin', () => {
  it('refuses before any write — no duplicated report sections on retry', async () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Socket body', '--slug', 'socket-body'])

    const { status, stderr } = await runCliWithSocketStdin(dir, ['finish', '--body'])

    expect(status).toBe(1)
    expect(stderr).toContain('--body refuses')
    expect(stderr).toContain("<<'BODY'")
    // The session never closed: STATE (the session sentinel finish clears last) is still there.
    expect(existsSync(statePath(dir))).toBe(true)
  })
})

describe('finish — the Stats roll-up (research/07 2b)', () => {
  it('appends a per-step table with totals when stats accrued', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['With stats', '--slug', 'with-stats']))
    writeFileSync(reportPath(dir), '# Report\n')
    stampStepStat(dir, 'with-stats', 1, 'startedAt', '2026-07-11T10:00:00Z')
    stampStepStat(dir, 'with-stats', 1, 'landedAt', '2026-07-11T10:34:00Z')
    bumpStepStat(dir, 'with-stats', 1, 'redChecks')
    bumpStepStat(dir, 'with-stats', 1, 'redChecks')
    bumpStepStat(dir, 'with-stats', 2, 'reverts')
    captureIo(() => finish(dir))
    const report = readFileSync(reportPath(dir), 'utf8')
    expect(report).toContain('## Stats')
    expect(report).toContain('| step | red checks | drift warnings | reverts | wall-clock |')
    // spaced pipes on the delimiter row too, so the table lints clean (MD060)
    expect(report).toContain('| ---- | ---------- | -------------- | ------- | ---------- |')
    expect(report).toContain('| 1 | 2 | 0 | 0 | 34m |')
    expect(report).toContain('| 2 | 0 | 0 | 1 | — |') // hand-built step: no stamps, no wall
    expect(report).toContain('| **total** | 2 | 0 | 1 | 34m |')
  })

  it('appends no Stats section when nothing accrued (old builds)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No stats']))
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    expect(readFileSync(reportPath(dir), 'utf8')).not.toContain('## Stats')
  })
})

// A plan of two landed steps: the first proved by a command, the second in words.
const TWO_STEPS = [
  '# Footprint',
  '',
  '## Steps',
  '',
  '1. [x] First',
  '   - seam: `src/a.ts`',
  '   - proof: `pnpm test` passes',
  '2. [x] Second',
  '   - seam: `docs/`',
  '   - proof: the page reads right in a browser',
  '',
].join('\n')

// Land a step the way a checkpoint leaves it: one commit carrying `files` and
// whatever bookkeeping the tree holds, named on the ledger. Returns its sha.
function landStep(dir: string, n: number, files: Readonly<Record<string, string>>): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
  execFileSync('git', ['-C', dir, 'commit', '-q', '-m', `step ${n}`], { stdio: 'ignore' })
  const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  appendFileSync(checkpointsPath(dir), `step ${n} ${sha}\n`)
  return sha
}

describe('finish — the Footprint section — D166 (finish-footprint)', () => {
  it('writes it above ## Checkpoints, from the ledger, the commits and the plan', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint', '--slug', 'footprint']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    landStep(dir, 1, { 'src/a.ts': 'one\ntwo\n' })
    const last = landStep(dir, 2, { 'src/a.ts': 'one\n', 'docs/b.md': 'b\n' })
    writeFileSync(reportPath(dir), '# Report\n')
    const { code } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    const report = readFileSync(reportPath(dir), 'utf8')
    // No Contract line: the repo sets no contractPaths. The build folder each
    // commit swept along is plumbbob's own, so it is out of Size.
    expect(report).toContain(
      [
        '# Report',
        '',
        '## Footprint',
        '',
        '- **Proof**: 1 of 2 steps by a command; step 2 in words',
        '- **Size**: 2 files, +3 -1, over 2 steps',
        '',
        '## Checkpoints',
        '',
        '- baseline ',
      ].join('\n'),
    )
    expect(report).not.toContain('**Contract**')
    // The tail is the ledger's still, with nothing after its last line.
    expect(report.endsWith(`\n- step 2 ${last}\n`)).toBe(true)
  })

  it('sits above ## Stats too, once per report', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint order', '--slug', 'footprint-order']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    bumpStepStat(dir, 'footprint-order', 1, 'redChecks')
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    const report = readFileSync(reportPath(dir), 'utf8')
    const headings = [...report.matchAll(/^## .*$/gm)].map((m) => m[0])
    expect(headings).toEqual(['## Footprint', '## Checkpoints', '## Stats'])
  })

  it('names the contract entries the steps touched when contractPaths lists some', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint contract', '--slug', 'footprint-contract']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['packages/shared/', 'schemas/api.json', 'never/'] }))
    landStep(dir, 1, { 'packages/shared/types.ts': 'export type A = 1\n' })
    landStep(dir, 2, { 'packages/shared/index.ts': 'export {}\n', 'schemas/api.json': '{}\n' })
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    expect(readFileSync(reportPath(dir), 'utf8')).toContain(
      [
        '## Footprint',
        '',
        '- **Contract**: touched `packages/shared/` (steps 1, 2) and `schemas/api.json` (step 2)',
        '- **Proof**: 1 of 2 steps by a command; step 2 in words',
        '- **Size**: 3 files, +3 -0, over 2 steps',
        '',
        '## Checkpoints',
      ].join('\n'),
    )
  })

  it('says none touched when contractPaths lists some and no step reached one', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint untouched', '--slug', 'footprint-untouched']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['packages/shared/'] }))
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    expect(readFileSync(reportPath(dir), 'utf8')).toContain('\n## Footprint\n\n- **Contract**: none touched\n- **Proof**: 1 of 1 step by a command\n')
  })

  it('counts both landings of a step whose tick was cleared by hand, so it landed again', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint landed twice', '--slug', 'footprint-twice']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['packages/shared/'] }))
    landStep(dir, 1, { 'packages/shared/types.ts': 'export type A = 1\nexport type B = 2\n' })
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    expect(readFileSync(reportPath(dir), 'utf8')).toContain(
      [
        '## Footprint',
        '',
        '- **Contract**: touched `packages/shared/` (step 1)',
        '- **Proof**: 1 of 1 step by a command',
        '- **Size**: 2 files, +3 -0, over 1 step',
        '',
        '## Checkpoints',
      ].join('\n'),
    )
  })

  it('leaves out a step `plumbbob revert` took off the branch, though the ledger keeps its line', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint reverted', '--slug', 'footprint-reverted']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['packages/shared/'] }))
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    const second = landStep(dir, 2, { 'packages/shared/types.ts': 'export type A = 1\n', 'docs/b.md': 'b\n' })
    expect(captureIo(() => revert(dir, ['--to', '1'])).code).toBe(0)
    expect(existsSync(join(dir, 'packages', 'shared', 'types.ts'))).toBe(false)
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    const report = readFileSync(reportPath(dir), 'utf8')
    expect(report).toContain(
      [
        '## Footprint',
        '',
        '- **Contract**: none touched',
        '- **Proof**: 1 of 1 step by a command',
        '- **Size**: 1 file, +1 -0, over 1 step',
        '',
        '## Checkpoints',
      ].join('\n'),
    )
    // The ledger is the record of what was landed, so its tail still names the step.
    expect(report.endsWith(`\n- step 2 ${second}\n`)).toBe(true)
  })

  it('leaves a report with no landed step as it read before the section existed', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No step landed']))
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['packages/shared/'] }))
    writeFileSync(reportPath(dir), '# Report\n')
    captureIo(() => finish(dir))
    expect(readFileSync(reportPath(dir), 'utf8')).toMatch(/^# Report\n\n## Checkpoints\n\n- baseline [0-9a-f]{40}\n$/)
  })

  it('writes no report of its own when there is none, with a step landed', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No report, one step']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    const { code } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    expect(existsSync(reportPath(dir))).toBe(false)
  })

  it('leaves it out and finishes all the same when a recorded commit does not resolve', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Unknown commit']))
    writeFileSync(intentPath(dir), TWO_STEPS)
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    appendFileSync(checkpointsPath(dir), 'step 2 def5678\n')
    writeFileSync(reportPath(dir), '# Report\n')
    const { code } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    const report = readFileSync(reportPath(dir), 'utf8')
    expect(report).not.toContain('## Footprint')
    expect(report).toContain('\n## Checkpoints\n\n- baseline')
    expect(report.endsWith('\n- step 2 def5678\n')).toBe(true)
    expect(hasSession(dir)).toBe(false)
  })

  it('leaves it out and finishes all the same when the plan will not read', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['No plan']))
    landStep(dir, 1, { 'src/a.ts': 'one\n' })
    rmSync(intentPath(dir), { force: true })
    writeFileSync(reportPath(dir), '# Report\n')
    const { code } = captureIo(() => finish(dir))
    expect(code).toBe(0)
    const report = readFileSync(reportPath(dir), 'utf8')
    expect(report).not.toContain('## Footprint')
    expect(report).toContain('\n## Checkpoints\n\n- baseline')
    expect(hasSession(dir)).toBe(false)
  })
})
