import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import {
  activeBuild,
  basePath,
  controlDir,
  controlInBothLayouts,
  moveIfAbsent,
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
  buildDirIgnoreLine,
  buildFolderIgnored,
  findRoot,
  LOCAL_IGNORE_LINE,
  localDir,
  grantPath,
  ignoreFileTracked,
  ignorePath,
  missingIgnores,
  unignoredControl,
  writeIgnores,
  hasSession,
  inSpike,
  intentPath,
  listBuilds,
  listSpikeReports,
  markSpike,
  nextSpikeReportPath,
  readStats,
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

// A filesystem that refuses hard links cannot be made on demand, so `linkSync`
// is wrapped: it passes through to the real one unless a test sets the error
// code it should fail with.
const linkFault = vi.hoisted(() => ({ code: null as string | null }))
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    linkSync: (from: string, to: string): void => {
      if (linkFault.code !== null) throw Object.assign(new Error(`${linkFault.code}: link refused`), { code: linkFault.code })
      actual.linkSync(from, to)
    },
  }
})
afterEach(() => {
  linkFault.code = null
})

describe('path helpers', () => {
  it('put the record in sight and the machine files under .state/', () => {
    const root = '/tmp/x'
    expect(sidecarRoot(root)).toBe('/tmp/x/.plumbbob')
    expect(controlDir(root)).toBe('/tmp/x/.plumbbob/.state')
    // With no build named, the record is a local session's, in local/.
    expect(checkpointsPath(root)).toBe('/tmp/x/.plumbbob/local/checkpoints')
    expect(intentPath(root)).toBe('/tmp/x/.plumbbob/local/intent.md')
    expect(buildLogPath(root)).toBe('/tmp/x/.plumbbob/local/build-log.md')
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
    expect(detailPath(root, 'my-build')).toBe('/tmp/x/.plumbbob/builds/my-build/detail.md')
    expect(detailPath(root, null)).toBe('/tmp/x/.plumbbob/local/detail.md')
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

  it("moves a flat detail file into the folder of the build the cursor names", () => {
    const dir = oldLayout({ STATE: 'b\n', 'detail.md': '# Detail · Step 2 · Second\n' }, { STEP: '2\n' })
    expect(migrateLayout(dir)).toBe(true)
    expect(readFileSync(detailPath(dir), 'utf8')).toBe('# Detail · Step 2 · Second\n')
    expect(detailPath(dir)).toBe(join(buildDir(dir, 'b'), 'detail.md'))
    expect(existsSync(join(sidecarRoot(dir), 'detail.md'))).toBe(false)
  })

  it('leaves a flat detail file where it is when the build already holds one, and overwrites nothing', () => {
    const dir = oldLayout({ STATE: 'b\n', 'detail.md': 'the old one\n' }, { 'detail.md': 'the new one\n' })
    migrateLayout(dir)
    expect(readFileSync(join(buildDir(dir, 'b'), 'detail.md'), 'utf8')).toBe('the new one\n')
    expect(readFileSync(join(sidecarRoot(dir), 'detail.md'), 'utf8')).toBe('the old one\n')
    // A leftover with nowhere to go is nothing to do: the next pass is quiet.
    expect(migrateLayout(dir)).toBe(false)
  })

  it("moves a flat detail file into a local session's folder, with nothing else to move", () => {
    const dir = makeTempRepo()
    writeControl(statePath(dir), '')
    mkdirSync(localDir(dir), { recursive: true })
    writeFileSync(join(localDir(dir), 'intent.md'), '# Local\n')
    writeFileSync(join(sidecarRoot(dir), 'detail.md'), 'the detail\n')
    expect(migrateLayout(dir)).toBe(true)
    expect(readFileSync(join(localDir(dir), 'detail.md'), 'utf8')).toBe('the detail\n')
    expect(existsSync(join(sidecarRoot(dir), 'detail.md'))).toBe(false)
  })

  it('leaves the detail file of a local record still flat beside it, where the record reads it', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'STATE'), '')
    writeFileSync(join(sidecarRoot(dir), 'intent.md'), '# Local\n')
    writeFileSync(join(sidecarRoot(dir), 'detail.md'), 'the detail\n')
    migrateLayout(dir)
    expect(detailPath(dir)).toBe(join(sidecarRoot(dir), 'detail.md'))
    expect(readFileSync(detailPath(dir), 'utf8')).toBe('the detail\n')
  })

  it('leaves a flat detail file where it is when no session says whose it is', () => {
    const dir = oldLayout({ 'detail.md': 'whose?\n' }, {})
    migrateLayout(dir)
    expect(readFileSync(join(sidecarRoot(dir), 'detail.md'), 'utf8')).toBe('whose?\n')
    expect(existsSync(join(buildDir(dir, 'b'), 'detail.md'))).toBe(false)
  })

  it('writes an ignore line for a flat detail file only while one is left there', () => {
    const left = oldLayout({ STATE: 'b\n', 'detail.md': 'old\n' }, { 'detail.md': 'new\n' })
    findRoot(left)
    expect(readFileSync(ignorePath(left), 'utf8').split('\n')).toContain('/detail.md')
    const moved = oldLayout({ STATE: 'b\n', 'detail.md': 'old\n' }, {})
    findRoot(moved)
    expect(readFileSync(ignorePath(moved), 'utf8').split('\n')).not.toContain('/detail.md')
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

describe('the local record', () => {
  /** A repo with one tracked build and an open session that names no build. */
  function besideOneBuild(): string {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'only-one'), { recursive: true })
    writeFileSync(join(buildDir(dir, 'only-one'), 'intent.md'), '# Only one\n')
    beginSession(dir)
    return dir
  }

  it('an open session whose record is in local/ is on no build, even beside the only one', () => {
    const dir = besideOneBuild()
    mkdirSync(localDir(dir), { recursive: true })
    writeFileSync(join(localDir(dir), 'intent.md'), '# Local\n')
    expect(activeBuild(dir)).toBeNull()
    expect(intentPath(dir)).toBe(join(localDir(dir), 'intent.md'))
    expect(stepPath(dir)).toBe(join(controlDir(dir), 'STEP'))
  })

  it('a record an older plumbbob left flat is read in place, and local/ wins once it holds one', () => {
    const dir = besideOneBuild()
    writeFileSync(join(sidecarRoot(dir), 'checkpoints'), 'baseline abc\n')
    expect(activeBuild(dir)).toBeNull()
    expect(checkpointsPath(dir)).toBe(join(sidecarRoot(dir), 'checkpoints'))
    mkdirSync(localDir(dir), { recursive: true })
    writeFileSync(join(localDir(dir), 'checkpoints'), 'baseline def\n')
    expect(checkpointsPath(dir)).toBe(join(localDir(dir), 'checkpoints'))
  })

  it('with no session open, the sole build still answers for the reads made after finish', () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'only-one'), { recursive: true })
    mkdirSync(localDir(dir), { recursive: true })
    writeFileSync(join(localDir(dir), 'intent.md'), '# Finished local\n')
    expect(activeBuild(dir)).toBe('only-one')
  })

  it('reads as ignored for a session in local/ and for a build kept local after it opened', () => {
    const dir = makeTempRepo()
    writeIgnores(dir, [LOCAL_IGNORE_LINE, buildDirIgnoreLine('kept')])
    expect(buildFolderIgnored(dir, null)).toBe(true)
    mkdirSync(buildDir(dir, 'kept'), { recursive: true })
    expect(buildFolderIgnored(dir, 'kept')).toBe(true)
    mkdirSync(buildDir(dir, 'tracked'), { recursive: true })
    expect(buildFolderIgnored(dir, 'tracked')).toBe(false)
  })
})

// The ignore lines plumbbob writes, in the order it writes them.
const STANDARD_LINES = [
  '/.gitignore',
  '/.state/',
  '/settings.local.json',
  '/builds/*/detail.md',
  '/builds/*/evidence/',
]

/** The sidecar ignore file's lines, blank and comment lines dropped. */
function ignoreLines(dir: string): ReadonlyArray<string> {
  return readFileSync(ignorePath(dir), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
}

/** True when git ignores the repo-relative `path` in `dir`. */
function gitIgnores(dir: string, path: string): boolean {
  try {
    execFileSync('git', ['-C', dir, 'check-ignore', '-q', '--', path])
    return true
  } catch {
    return false
  }
}

describe('writeIgnores', () => {
  it('writes the sidecar ignore file with itself, the machine folder and a person\'s own files, once', () => {
    const dir = makeTempRepo()
    expect(writeIgnores(dir)).toEqual(STANDARD_LINES)
    expect(writeIgnores(dir)).toEqual([]) // idempotent: nothing added the second time
    expect(ignoreLines(dir)).toEqual(STANDARD_LINES)
    // The file ignores itself, so it never shows as untracked.
    expect(execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' })).toBe('')
    // Nothing is written to the shared info/exclude.
    expect(readFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), 'utf8')).not.toContain('.plumbbob')
  })

  it('covers the machine folder and a person\'s files, and leaves the record and the settings tracked', () => {
    const dir = makeTempRepo()
    writeIgnores(dir)
    expect(gitIgnores(dir, '.plumbbob/.state/STATE')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/.state/builds/b/STEP')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/.state/check/summary.json')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/settings.local.json')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/builds/b/detail.md')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/builds/b/evidence/1/shot.png')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/builds/b/intent.md')).toBe(false)
    expect(gitIgnores(dir, '.plumbbob/builds/b/stats.json')).toBe(false)
    expect(gitIgnores(dir, '.plumbbob/settings.json')).toBe(false)
    expect(gitIgnores(dir, '.check/summary.json')).toBe(false) // the repo's own check output is the repo's to ignore
  })

  it('adds a missing line and never removes one a person wrote', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(ignorePath(dir), '/.state/\nmy-notes.txt')
    expect(writeIgnores(dir)).toEqual(STANDARD_LINES.filter((line) => line !== '/.state/'))
    const lines = ignoreLines(dir)
    expect(lines).toContain('my-notes.txt')
    expect(lines.filter((line) => line === '/.state/')).toHaveLength(1)
    expect(lines.slice(0, 2)).toEqual(['/.state/', 'my-notes.txt'])
  })

  it('appends the extra lines a caller names after the standard ones', () => {
    const dir = makeTempRepo()
    writeIgnores(dir)
    expect(writeIgnores(dir, [buildDirIgnoreLine('kept')])).toEqual(['/builds/kept/'])
    expect(gitIgnores(dir, '.plumbbob/builds/kept/intent.md')).toBe(true)
    expect(gitIgnores(dir, '.plumbbob/builds/other/intent.md')).toBe(false)
  })

  it('leaves a tracked ignore file untouched, and names the lines it lacks', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(ignorePath(dir), '/settings.local.json\n')
    execFileSync('git', ['-C', dir, 'add', '.plumbbob/.gitignore'])
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'track the sidecar ignore file'])

    expect(ignoreFileTracked(dir)).toBe(true)
    expect(writeIgnores(dir)).toEqual([])
    expect(readFileSync(ignorePath(dir), 'utf8')).toBe('/settings.local.json\n')
    expect(missingIgnores(dir)).toEqual(STANDARD_LINES.filter((line) => line !== '/settings.local.json'))
    // The paths the tracked file leaves uncovered are the ones staging goes around.
    expect(unignoredControl(dir)).toEqual([
      '.plumbbob/.state/',
      '.plumbbob/builds/*/detail.md',
      '.plumbbob/builds/*/evidence/',
    ])
  })

  it('names no missing lines for the untracked file plumbbob writes itself', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(ignorePath(dir), '/.state/\n')
    expect(missingIgnores(dir)).toEqual([])
  })

  it('reads a repo that ignores the whole sidecar its own way as covered', () => {
    const dir = makeTempRepo()
    writeFileSync(join(dir, '.gitignore'), '.plumbbob/\n')
    expect(unignoredControl(dir)).toEqual([])
  })

  it('in a linked worktree, writes only that worktree\'s file: the main checkout and info/exclude stay as they were', () => {
    const main = makeTempRepo()
    const wt = join(makeTempDir(), 'wt')
    execFileSync('git', ['-C', main, 'worktree', 'add', '-q', wt, '-b', 'wt-sidecar'])
    const exclude = join(realpathSync(main), '.git', 'info', 'exclude')
    const before = readFileSync(exclude, 'utf8')

    writeIgnores(wt)

    expect(existsSync(ignorePath(wt))).toBe(true)
    expect(existsSync(ignorePath(main))).toBe(false)
    expect(readFileSync(exclude, 'utf8')).toBe(before)
    expect(gitIgnores(wt, '.plumbbob/.state/STATE')).toBe(true)
    expect(gitIgnores(main, '.plumbbob/.state/STATE')).toBe(false)
  })
})

describe('findRoot', () => {
  it('writes the ignore file when it moves leftovers into .state/, so a repo at rest stays clean', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'TURN'), '3\n')
    writeFileSync(join(sidecarRoot(dir), 'PROMPT'), 'p1\n')
    writeFileSync(join(realpathSync(dir), '.git', 'info', 'exclude'), '.plumbbob/TURN\n.plumbbob/PROMPT\n')

    expect(findRoot(dir)).toBe(realpathSync(dir))

    expect(existsSync(join(controlDir(dir), 'TURN'))).toBe(true)
    expect(existsSync(ignorePath(dir))).toBe(true)
    expect(execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' })).toBe('')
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

  it('resolves the local record under --local (null slug) and is NOT ignored when tracked', () => {
    const dir = statsRepo()
    stampStepStat(dir, null, 1, 'startedAt', 'x')
    expect(existsSync(join(sidecarRoot(dir), 'local', 'stats.json'))).toBe(true)
    // Tracked layout: stats.json must ride the branch; nothing the standard
    // ignore lines hold may match it.
    writeIgnores(dir)
    expect(gitIgnores(dir, '.plumbbob/builds/stats-build/stats.json')).toBe(false)
  })
})

describe('moveIfAbsent: the destination is taken atomically, C2 (nothing-lost)', () => {
  it('leaves a destination written first as it is, and the source where it was', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'old'), 'the old copy\n')
    writeFileSync(join(dir, 'new'), 'written first\n')
    expect(moveIfAbsent(join(dir, 'old'), join(dir, 'new'))).toBe(false)
    expect(readFileSync(join(dir, 'new'), 'utf8')).toBe('written first\n')
    expect(readFileSync(join(dir, 'old'), 'utf8')).toBe('the old copy\n')
  })

  it('moves a file to a free name, making its folder, and reports the move', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'TURN'), '4\n')
    expect(moveIfAbsent(join(dir, 'TURN'), join(dir, '.state', 'TURN'))).toBe(true)
    expect(readFileSync(join(dir, '.state', 'TURN'), 'utf8')).toBe('4\n')
    expect(existsSync(join(dir, 'TURN'))).toBe(false)
  })

  it('moves a folder only to a free name, and never into a full one', () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'evidence', '1'), { recursive: true })
    writeFileSync(join(dir, 'evidence', '1', 'shot.png'), 'png')
    mkdirSync(join(dir, 'local', 'evidence', '2'), { recursive: true })
    expect(moveIfAbsent(join(dir, 'evidence'), join(dir, 'local', 'evidence'))).toBe(false)
    expect(existsSync(join(dir, 'evidence', '1', 'shot.png'))).toBe(true)
    expect(existsSync(join(dir, 'local', 'evidence', '2'))).toBe(true)
  })

  it('does nothing, and makes no folder, when the source is not there', () => {
    const dir = makeTempDir()
    expect(moveIfAbsent(join(dir, 'gone'), join(dir, 'sub', 'gone'))).toBe(false)
    expect(existsSync(join(dir, 'sub'))).toBe(false)
  })

  it('copies a file where the filesystem refuses hard links, and takes it from its old path', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'STATE'), 'my-build\n')
    linkFault.code = 'EPERM'
    expect(moveIfAbsent(join(dir, 'STATE'), join(dir, '.state', 'STATE'))).toBe(true)
    expect(readFileSync(join(dir, '.state', 'STATE'), 'utf8')).toBe('my-build\n')
    expect(existsSync(join(dir, 'STATE'))).toBe(false)
  })

  it('never copies over a destination where links are refused, and leaves the source where it was', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'old'), 'the old copy\n')
    writeFileSync(join(dir, 'new'), 'written first\n')
    linkFault.code = 'ENOTSUP'
    expect(moveIfAbsent(join(dir, 'old'), join(dir, 'new'))).toBe(false)
    expect(readFileSync(join(dir, 'new'), 'utf8')).toBe('written first\n')
    expect(readFileSync(join(dir, 'old'), 'utf8')).toBe('the old copy\n')
  })

  it('does not fall back to a copy when the link fails because the name is taken', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'old'), 'the old copy\n')
    // The link reports the name taken although nothing is there yet: a copy
    // would land, so the source staying put shows none was tried.
    linkFault.code = 'EEXIST'
    expect(moveIfAbsent(join(dir, 'old'), join(dir, 'new'))).toBe(false)
    expect(existsSync(join(dir, 'new'))).toBe(false)
    expect(readFileSync(join(dir, 'old'), 'utf8')).toBe('the old copy\n')
  })
})

describe('a flat detail file written after the move', () => {
  /** A repo already in the new layout, on build `b`, with a detail file in the build's folder. */
  function moved(): string {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, 'b'), { recursive: true })
    writeFileSync(join(buildDir(dir, 'b'), 'intent.md'), '# B\n')
    writeFileSync(join(buildDir(dir, 'b'), 'detail.md'), 'the moved copy\n')
    writeControl(statePath(dir), 'b\n')
    return dir
  }

  it('gets its ignore line on the next verb, though nothing needed moving', () => {
    const dir = moved()
    writeIgnores(dir)
    findRoot(dir)
    expect(readFileSync(ignorePath(dir), 'utf8').split('\n')).not.toContain('/detail.md')
    writeFileSync(join(sidecarRoot(dir), 'detail.md'), 'written on older skill text\n')
    findRoot(dir)
    expect(readFileSync(ignorePath(dir), 'utf8').split('\n')).toContain('/detail.md')
    const seen = execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' })
    expect(seen).not.toContain('detail.md')
  })

  it('is reported beside the build\'s copy as a file in both layouts, and neither copy moves', () => {
    const dir = moved()
    writeFileSync(join(sidecarRoot(dir), 'detail.md'), 'written on older skill text\n')
    expect(controlInBothLayouts(dir)).toContain('.plumbbob/detail.md')
    migrateLayout(dir)
    expect(readFileSync(join(buildDir(dir, 'b'), 'detail.md'), 'utf8')).toBe('the moved copy\n')
    expect(readFileSync(join(sidecarRoot(dir), 'detail.md'), 'utf8')).toBe('written on older skill text\n')
  })

  it('is not reported when the build has no detail file of its own', () => {
    const dir = moved()
    writeFileSync(join(sidecarRoot(dir), 'detail.md'), 'flat\n')
    execFileSync('rm', [join(buildDir(dir, 'b'), 'detail.md')])
    expect(controlInBothLayouts(dir)).not.toContain('.plumbbob/detail.md')
  })
})
