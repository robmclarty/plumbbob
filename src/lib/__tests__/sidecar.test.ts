import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  activeBuild,
  basePath,
  controlDir,
  detailPath,
  evidenceDir,
  findSessionRoot,
  handoffPath,
  markerDir,
  markPath,
  migrateLayout,
  pausePath,
  promptPath,
  relayPath,
  runPath,
  statePath,
  stopPath,
  beginSession,
  buildDir,
  buildLogPath,
  buildScope,
  checkpointsPath,
  clearSpike,
  bumpStepStat,
  clearTick,
  excludeControl,
  excludeSidecar,
  grantPath,
  hasSession,
  inSpike,
  intentPath,
  listBuilds,
  listSpikeReports,
  markSpike,
  nextSpikeReportPath,
  readStats,
  refreshExcludes,
  seamPath,
  setActiveBuild,
  sidecarRoot,
  slugify,
  spikePath,
  stampStepStat,
  stampTick,
  statsPath,
  stepPath,
  tickPath,
  turnPath,
  writeControl,
} from '../sidecar.ts'
import { cleanupTempRepos, makeTempDir, makeTempRepo } from '../../../test/helpers/temp-repo.ts'

afterAll(cleanupTempRepos)

describe('path helpers', () => {
  it('put the record in sight and the machine files under .state/', () => {
    const root = '/tmp/x'
    expect(sidecarRoot(root)).toBe('/tmp/x/.plumbbob')
    expect(controlDir(root)).toBe('/tmp/x/.plumbbob/.state')
    expect(checkpointsPath(root)).toBe('/tmp/x/.plumbbob/checkpoints')
    expect(intentPath(root)).toBe('/tmp/x/.plumbbob/intent.md')
    expect(buildLogPath(root)).toBe('/tmp/x/.plumbbob/build-log.md')
    // The session's own files sit at the top of .state/ whichever build is on.
    expect(statePath(root)).toBe('/tmp/x/.plumbbob/.state/STATE')
    expect(turnPath(root)).toBe('/tmp/x/.plumbbob/.state/TURN')
    expect(grantPath(root)).toBe('/tmp/x/.plumbbob/.state/GRANT')
    expect(runPath(root)).toBe('/tmp/x/.plumbbob/.state/RUN')
    expect(promptPath(root)).toBe('/tmp/x/.plumbbob/.state/PROMPT')
    expect(relayPath(root)).toBe('/tmp/x/.plumbbob/.state/RELAY')
    // A build's markers sit under .state/builds/<slug>/, or at the top of
    // .state/ when no build is named.
    expect(markerDir(root, null)).toBe('/tmp/x/.plumbbob/.state')
    expect(markerDir(root, 'my-build')).toBe('/tmp/x/.plumbbob/.state/builds/my-build')
    expect(seamPath(root)).toBe('/tmp/x/.plumbbob/.state/SEAM')
    expect(stepPath(root)).toBe('/tmp/x/.plumbbob/.state/STEP')
    expect(spikePath(root)).toBe('/tmp/x/.plumbbob/.state/SPIKE')
    expect(tickPath(root)).toBe('/tmp/x/.plumbbob/.state/TICK')
    const b = '/tmp/x/.plumbbob/.state/builds/my-build'
    expect(stepPath(root, 'my-build')).toBe(`${b}/STEP`)
    expect(seamPath(root, 'my-build')).toBe(`${b}/SEAM`)
    expect(spikePath(root, 'my-build')).toBe(`${b}/SPIKE`)
    expect(tickPath(root, 'my-build')).toBe(`${b}/TICK`)
    expect(pausePath(root, 'my-build')).toBe(`${b}/PAUSE`)
    expect(stopPath(root, 'my-build')).toBe(`${b}/STOP`)
    expect(markPath(root, 'my-build')).toBe(`${b}/MARK`)
    expect(basePath(root, 'my-build')).toBe(`${b}/BASE`)
    expect(handoffPath(root, 'my-build')).toBe(`${b}/handoff.json`)
    // The record, the detail file and the evidence stay where a person looks.
    expect(intentPath(root, 'my-build')).toBe('/tmp/x/.plumbbob/builds/my-build/intent.md')
    expect(detailPath(root)).toBe('/tmp/x/.plumbbob/detail.md')
    expect(evidenceDir(root, 'my-build', 2)).toBe('/tmp/x/.plumbbob/builds/my-build/evidence/2')
  })
})

describe('migrateLayout: move each file whose destination is free, lose nothing', () => {
  /** A sidecar in the old layout: build `b` mid-step, with the given flat and per-build files. */
  function oldLayout(flat: Record<string, string>, build: Record<string, string>): string {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'b'), { recursive: true })
    writeFileSync(join(buildDir(dir, 'b'), 'intent.md'), '# B\n')
    for (const [name, text] of Object.entries(flat)) writeFileSync(join(sidecarRoot(dir), name), text)
    for (const [name, text] of Object.entries(build)) writeFileSync(join(buildDir(dir, 'b'), name), text)
    return dir
  }

  it('moves a session caught mid-step, and leaves the record where it is', () => {
    const dir = oldLayout({ STATE: 'b\n', TURN: '4\n', GRANT: 'auto\n' }, { STEP: '2\n', SEAM: 'src/\n', TICK: '3\n' })
    migrateLayout(dir)
    expect(readFileSync(statePath(dir), 'utf8')).toBe('b\n')
    expect(readFileSync(turnPath(dir), 'utf8')).toBe('4\n')
    expect(readFileSync(grantPath(dir), 'utf8')).toBe('auto\n')
    expect(readFileSync(stepPath(dir), 'utf8')).toBe('2\n')
    expect(readFileSync(seamPath(dir), 'utf8')).toBe('src/\n')
    expect(readFileSync(tickPath(dir), 'utf8')).toBe('3\n')
    for (const name of ['STATE', 'TURN', 'GRANT']) expect(existsSync(join(sidecarRoot(dir), name))).toBe(false)
    for (const name of ['STEP', 'SEAM', 'TICK']) expect(existsSync(join(buildDir(dir, 'b'), name))).toBe(false)
    expect(readFileSync(intentPath(dir), 'utf8')).toBe('# B\n')
    expect(hasSession(dir)).toBe(true)
    expect(activeBuild(dir)).toBe('b')
  })

  it('moves the markers of every build folder, not only the active one', () => {
    const dir = oldLayout({ STATE: 'b\n' }, {})
    mkdirSync(buildDir(dir, 'a'), { recursive: true })
    writeFileSync(join(buildDir(dir, 'a'), 'PAUSE'), 'landed 1\n')
    writeFileSync(join(buildDir(dir, 'a'), 'handoff.json'), '[]\n')
    migrateLayout(dir)
    expect(readFileSync(pausePath(dir, 'a'), 'utf8')).toBe('landed 1\n')
    expect(readFileSync(handoffPath(dir, 'a'), 'utf8')).toBe('[]\n')
  })

  it('leaves a file whose destination is already there exactly as it is', () => {
    const dir = oldLayout({ STATE: 'b\n', TURN: '9\n' }, { STEP: '2\n' })
    mkdirSync(markerDir(dir, 'b'), { recursive: true })
    writeControl(turnPath(dir), '4\n')
    writeControl(stepPath(dir, 'b'), '3\n')
    migrateLayout(dir)
    expect(readFileSync(turnPath(dir), 'utf8')).toBe('4\n')
    expect(readFileSync(join(sidecarRoot(dir), 'TURN'), 'utf8')).toBe('9\n')
    expect(readFileSync(stepPath(dir, 'b'), 'utf8')).toBe('3\n')
    expect(readFileSync(join(buildDir(dir, 'b'), 'STEP'), 'utf8')).toBe('2\n')
    // STATE had nowhere to clash, so it still moved.
    expect(existsSync(join(sidecarRoot(dir), 'STATE'))).toBe(false)
    expect(readFileSync(statePath(dir), 'utf8')).toBe('b\n')
  })

  it('moves the leftovers of a repo at rest, which holds no STATE', () => {
    const dir = oldLayout({ TURN: '12\n', PROMPT: 'p-1\n', RELAY: 'turn 12\n\ntext\n' }, {})
    migrateLayout(dir)
    expect(readFileSync(turnPath(dir), 'utf8')).toBe('12\n')
    expect(readFileSync(promptPath(dir), 'utf8')).toBe('p-1\n')
    expect(readFileSync(relayPath(dir), 'utf8')).toBe('turn 12\n\ntext\n')
    expect(hasSession(dir)).toBe(false)
  })

  it('moves a local session\'s flat markers to the top of .state/', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'STATE'), '')
    writeFileSync(join(sidecarRoot(dir), 'STEP'), '1\n')
    writeFileSync(join(sidecarRoot(dir), 'intent.md'), '# Local\n')
    migrateLayout(dir)
    expect(readFileSync(stepPath(dir), 'utf8')).toBe('1\n')
    expect(stepPath(dir)).toBe(join(controlDir(dir), 'STEP'))
    expect(readFileSync(join(sidecarRoot(dir), 'intent.md'), 'utf8')).toBe('# Local\n')
  })

  it('is idempotent, and does nothing in a repo with no sidecar', () => {
    const dir = oldLayout({ STATE: 'b\n' }, { STEP: '2\n' })
    migrateLayout(dir)
    migrateLayout(dir)
    expect(readFileSync(stepPath(dir), 'utf8')).toBe('2\n')
    const bare = makeTempRepo()
    migrateLayout(bare)
    expect(existsSync(sidecarRoot(bare))).toBe(false)
  })

  it('reads a session the first verb has not moved yet: hasSession and findSessionRoot look at both paths', () => {
    const dir = oldLayout({ STATE: 'b\n' }, { STEP: '2\n' })
    expect(hasSession(dir)).toBe(true)
    const nested = join(dir, 'src')
    mkdirSync(nested, { recursive: true })
    expect(findSessionRoot(nested)).toBe(dir)
    // Finding the root moves it.
    expect(existsSync(statePath(dir))).toBe(true)
    expect(readFileSync(stepPath(dir), 'utf8')).toBe('2\n')
  })
})

describe('the entry stamp (TICK)', () => {
  it('stampTick copies the current TURN; clearTick consumes it', () => {
    const dir = makeTempRepo()
    mkdirSync(controlDir(dir), { recursive: true })
    writeControl(turnPath(dir), '7\n')
    stampTick(dir)
    expect(readFileSync(tickPath(dir), 'utf8')).toBe('7\n')
    clearTick(dir)
    expect(existsSync(tickPath(dir))).toBe(false)
    clearTick(dir) // absent is a no-op, not an error
  })

  it('skips the stamp when the turn ledger is absent or unreadable — dormant, never an error', () => {
    const dir = makeTempRepo()
    mkdirSync(controlDir(dir), { recursive: true })
    stampTick(dir) // no TURN at all: a hookless host grows no ledger
    expect(existsSync(tickPath(dir))).toBe(false)
    writeControl(turnPath(dir), 'not a number\n')
    stampTick(dir) // a garbage ledger stamps nothing rather than a garbage tick
    expect(existsSync(tickPath(dir))).toBe(false)
  })
})

describe('session sentinel', () => {
  it('beginSession opens the session; presence is the whole signal', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    expect(hasSession(dir)).toBe(false)
    beginSession(dir)
    expect(hasSession(dir)).toBe(true)
  })

  it('beginSession homes the cursor in STATE content; setActiveBuild re-points it', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'first'), { recursive: true })
    mkdirSync(buildDir(dir, 'second'), { recursive: true })
    beginSession(dir, 'first')
    expect(activeBuild(dir)).toBe('first') // content wins over the ambiguous two-build fallback
    setActiveBuild(dir, 'second')
    expect(activeBuild(dir)).toBe('second')
    expect(hasSession(dir)).toBe(true) // re-pointing never disturbs the sentinel
  })
})

describe('spike marker', () => {
  it('mark/clear flips inSpike, presence is the whole signal', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    expect(inSpike(dir)).toBe(false)
    markSpike(dir)
    expect(inSpike(dir)).toBe(true)
    clearSpike(dir)
    expect(inSpike(dir)).toBe(false)
  })
})

describe('slugify', () => {
  it('lowercases, collapses non-alphanumerics to single hyphens, and trims', () => {
    expect(slugify('Worktree-proof sidecar restructure')).toBe('worktree-proof-sidecar-restructure')
    expect(slugify('  Add   OAuth 2.0!! ')).toBe('add-oauth-2-0')
    expect(slugify('CamelCase & symbols')).toBe('camelcase-symbols')
  })

  it('yields an empty slug when the title has no alphanumerics (caller must reject)', () => {
    expect(slugify('!!! ??? ---')).toBe('')
  })
})

describe('buildScope — the Conventional-Commit scope, D68 (conventional-subjects)', () => {
  it('strips the YYYY-MM-DD- date prefix start prepends', () => {
    expect(buildScope('2026-07-18-escape-hatch')).toBe('escape-hatch')
  })

  it('leaves an already-dateless slug untouched (e.g. an explicit --slug)', () => {
    expect(buildScope('checkpoint-test')).toBe('checkpoint-test')
  })

  it('returns null when no build resolves or nothing survives the strip', () => {
    expect(buildScope(null)).toBeNull()
    expect(buildScope('2026-07-18-')).toBeNull()
  })
})

describe('buildDir', () => {
  it('resolves under <root>/.plumbbob/builds/<slug>', () => {
    expect(buildDir('/tmp/x', 'my-build')).toBe('/tmp/x/.plumbbob/builds/my-build')
  })
})

describe('spike reports — D70 (spike-reports)', () => {
  it('lists only spike-NN-*.md files, sorted', () => {
    const dir = makeTempRepo()
    const b = buildDir(dir, 'b')
    mkdirSync(b, { recursive: true })
    writeFileSync(join(b, 'spike-02-two.md'), 'x')
    writeFileSync(join(b, 'spike-01-one.md'), 'x')
    writeFileSync(join(b, 'report.md'), 'x') // not a spike report
    writeFileSync(join(b, 'spike-notes.md'), 'x') // wrong shape
    expect(listSpikeReports(dir, 'b')).toEqual(['spike-01-one.md', 'spike-02-two.md'])
  })

  it('allocates spike-01 in an empty build folder', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'b'), { recursive: true })
    expect(nextSpikeReportPath(dir, 'b', 'auth')).toBe(join(buildDir(dir, 'b'), 'spike-01-auth.md'))
  })

  it('allocates one past the highest index — never refills a gap', () => {
    const dir = makeTempRepo()
    const b = buildDir(dir, 'b')
    mkdirSync(b, { recursive: true })
    writeFileSync(join(b, 'spike-01-one.md'), 'x')
    writeFileSync(join(b, 'spike-03-three.md'), 'x') // gap at 02
    expect(nextSpikeReportPath(dir, 'b', 'next')).toBe(join(b, 'spike-04-next.md'))
  })
})

describe('listBuilds', () => {
  it('is empty before any build folder exists', () => {
    expect(listBuilds(makeTempRepo())).toEqual([])
  })

  it('returns the sorted directory names under builds/, ignoring files', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'beta'), { recursive: true })
    mkdirSync(buildDir(dir, 'alpha'), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'builds', 'stray.txt'), 'x\n')
    expect(listBuilds(dir)).toEqual(['alpha', 'beta'])
  })
})

describe('activeBuild', () => {
  it('prefers an explicit flag over everything else', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    setActiveBuild(dir, 'from-cursor')
    expect(activeBuild(dir, 'from-flag')).toBe('from-flag')
  })

  it('falls back to the STATE cursor', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    setActiveBuild(dir, 'the-cursor')
    expect(activeBuild(dir)).toBe('the-cursor')
  })

  it('treats a legacy `active` STATE sentinel as no cursor (pre-STATE-cursor migration)', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'only-one'), { recursive: true })
    writeControl(statePath(dir), 'active\n')
    // Old sessions wrote "active" here while the cursor lived in settings.local.json;
    // it must fall through to the sole build, not resolve a build named "active".
    expect(activeBuild(dir)).toBe('only-one')
  })

  it('falls back to the sole build folder when no cursor is set', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'only-one'), { recursive: true })
    expect(activeBuild(dir)).toBe('only-one')
  })

  it('is null when there is no cursor and the build is ambiguous or absent', () => {
    const dir = makeTempRepo()
    expect(activeBuild(dir)).toBeNull()
    mkdirSync(buildDir(dir, 'a'), { recursive: true })
    mkdirSync(buildDir(dir, 'b'), { recursive: true })
    expect(activeBuild(dir)).toBeNull()
  })
})

describe('excludeControl', () => {
  it('excludes only the control patterns, leaving the tracked artifact plane visible', () => {
    const dir = makeTempRepo()
    excludeControl(dir)
    excludeControl(dir) // idempotent
    const lines = readFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), 'utf8').split('\n')
    for (const pattern of [
      '.plumbbob/.state/', // every machine file, until step 3's ignore file takes over
      '.plumbbob/STATE',
      '.plumbbob/settings.local.json',
      '.plumbbob/TURN', // the approval latch's turn ledger and its one-turn grant (per-worktree control)
      '.plumbbob/GRANT',
      '.plumbbob/builds/*/STEP',
      '.plumbbob/builds/*/SEAM',
      '.plumbbob/builds/*/SPIKE',
      '.plumbbob/builds/*/TICK', // the latch's step-entry stamp (never swept in by stageAll)
      '.check/', // the checkride gate's raw output (never swept into a step commit)
    ]) {
      expect(lines.filter((line) => line.trim() === pattern).length).toBe(1)
    }
    // The whole directory is NOT excluded: intent/build-log/checkpoints track.
    expect(lines).not.toContain('.plumbbob/')
  })
})

describe('excludeSidecar', () => {
  it('adds .plumbbob/ to info/exclude exactly once (idempotent)', () => {
    const dir = makeTempRepo()
    excludeSidecar(dir)
    excludeSidecar(dir)
    const exclude = readFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), 'utf8')
    const hits = exclude.split('\n').filter((line) => line.trim() === '.plumbbob/').length
    expect(hits).toBe(1)
  })

  it('from a linked worktree, writes to the common gitdir exclude git actually reads — D33 (info-exclude)', () => {
    const main = makeTempRepo()
    const wt = join(makeTempDir(), 'wt')
    execFileSync('git', ['-C', main, 'worktree', 'add', '-q', wt, '-b', 'wt-sidecar'])

    excludeSidecar(wt)

    // Lands in the common gitdir's exclude (the only file git reads), not the
    // per-worktree gitdir, which has no info/ (writing there would ENOENT).
    const commonExclude = readFileSync(join(realpathSync(main), '.git', 'info', 'exclude'), 'utf8')
    expect(commonExclude.split('\n')).toContain('.plumbbob/')
  })
})

describe('refreshExcludes', () => {
  it('re-applies a control pattern a stale exclude is missing', () => {
    const dir = makeTempRepo()
    excludeControl(dir)
    // Simulate the upgrade window: a session started by an older plumbbob whose
    // exclude never learned handoff.json, still live when checkpoint runs.
    const exclude = join(realpathSync(dir), '.git', 'info', 'exclude')
    const stale = readFileSync(exclude, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '.plumbbob/builds/*/handoff.json')
    writeFileSync(exclude, stale.join('\n'))

    refreshExcludes(dir)

    const lines = readFileSync(exclude, 'utf8').split('\n')
    expect(lines.filter((line) => line.trim() === '.plumbbob/builds/*/handoff.json').length).toBe(1)
    // The patterns that were already there are not duplicated.
    expect(lines.filter((line) => line.trim() === '.plumbbob/STATE').length).toBe(1)
  })

  it('leaves a --local sidecar alone — the blanket line already covers every control file', () => {
    const dir = makeTempRepo()
    excludeSidecar(dir)

    refreshExcludes(dir)

    const lines = readFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), 'utf8').split('\n')
    expect(lines).toContain('.plumbbob/')
    // No narrow patterns layered underneath the blanket one.
    expect(lines).not.toContain('.plumbbob/STATE')
  })

  it('writes the control patterns in a repo that has never been excluded', () => {
    const dir = makeTempRepo()
    refreshExcludes(dir)
    const lines = readFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), 'utf8').split('\n')
    expect(lines).toContain('.plumbbob/STATE')
    expect(lines).not.toContain('.plumbbob/')
  })
})

describe('per-build stats (research/07 Build 2b)', () => {
  function statsRepo(): string {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'stats-build'), { recursive: true })
    beginSession(dir, 'stats-build')
    return dir
  }

  it('bumps counters per step, creating the file on first accrual', () => {
    const dir = statsRepo()
    bumpStepStat(dir, 'stats-build', 1, 'redChecks')
    bumpStepStat(dir, 'stats-build', 1, 'redChecks')
    bumpStepStat(dir, 'stats-build', 2, 'reverts')
    const stats = readStats(dir, 'stats-build')
    expect(stats['1']?.redChecks).toBe(2)
    expect(stats['2']?.reverts).toBe(1)
    expect(stats['1']?.reverts).toBeUndefined()
  })

  it('stamps timestamps without clobbering counters on the same step', () => {
    const dir = statsRepo()
    bumpStepStat(dir, 'stats-build', 1, 'driftWarnings')
    stampStepStat(dir, 'stats-build', 1, 'startedAt', '2026-07-11T10:00:00Z')
    stampStepStat(dir, 'stats-build', 1, 'landedAt', '2026-07-11T10:34:00Z')
    const step = readStats(dir, 'stats-build')['1']
    expect(step?.driftWarnings).toBe(1)
    expect(step?.startedAt).toBe('2026-07-11T10:00:00Z')
    expect(step?.landedAt).toBe('2026-07-11T10:34:00Z')
  })

  it('tolerates a corrupt file by starting fresh — never wedges the caller — D27 (settings-ladder)', () => {
    const dir = statsRepo()
    writeFileSync(statsPath(dir, 'stats-build'), '{corrupt')
    expect(readStats(dir, 'stats-build')).toEqual({})
    expect(() => bumpStepStat(dir, 'stats-build', 1, 'redChecks')).not.toThrow()
    expect(readStats(dir, 'stats-build')['1']?.redChecks).toBe(1)
  })

  it('resolves the flat sidecar under --local (null slug) and is NOT git-excluded when tracked', () => {
    const dir = statsRepo()
    stampStepStat(dir, null, 1, 'startedAt', 'x')
    expect(existsSync(join(sidecarRoot(dir), 'stats.json'))).toBe(true)
    // Tracked layout: stats.json must ride the branch; nothing in excludeControl
    // may match it.
    excludeControl(dir)
    const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')
    expect(exclude).not.toContain('stats')
  })
})
