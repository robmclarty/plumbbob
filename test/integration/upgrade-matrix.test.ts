// The upgrade matrix for "One folder for the state": the layouts an earlier
// plumbbob left behind, and the moved root, each driven through the source CLI
// in a temp repo. A case writes the old layout by hand, since the source CLI no
// longer writes it, runs one verb, and asserts three things: what `git status`
// shows, where each file ended up, and that no file's bytes changed on the way.
//
// Nothing here runs a verb against the process cwd, which under vitest is the
// repo with its live session (the header of src/__tests__/cli-core.test.ts says
// why). The suite's own environment carries no PLUMBBOB_STATE_DIR
// (test/strip-atis.ts drops it); a case that needs one passes it to the child.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanupFixtures, makeFixtureRepo, runCli } from '../helpers/fixture-repo.ts'

const scratch: string[] = []
afterAll(() => {
  cleanupFixtures()
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function git(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
}

/** A fresh folder outside every repo, for a state dir or a linked worktree to live in. */
function outside(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'plumbbob-matrix-')))
  scratch.push(dir)
  return dir
}

/** A fixture repo with a real path, so a printed path compares equal. */
function repo(): string {
  return realpathSync(makeFixtureRepo())
}

/** What `git status` shows, every untracked file named. */
function status(dir: string): string {
  return git(dir, 'status', '--porcelain', '--untracked-files=all')
}

/** Everything git sees beyond its commits, ignored files included. */
function statusIgnored(dir: string): string {
  return git(dir, 'status', '--porcelain', '--untracked-files=all', '--ignored')
}

function commitAll(dir: string, message: string): void {
  git(dir, 'add', '-A')
  // A sidecar ignore file lists itself, so `-A` skips it; a repo that tracks one adds it by force.
  if (existsSync(join(dir, '.plumbbob', '.gitignore'))) git(dir, 'add', '-f', '.plumbbob/.gitignore')
  git(dir, 'commit', '-q', '-m', message)
}

function put(dir: string, rel: string, text: string): void {
  mkdirSync(dirname(join(dir, rel)), { recursive: true })
  writeFileSync(join(dir, rel), text)
}

function read(dir: string, rel: string): string {
  return readFileSync(join(dir, rel), 'utf8')
}

function has(dir: string, rel: string): boolean {
  return existsSync(join(dir, rel))
}

/** Every file under `rel` in `dir`, by path relative to `dir`, with its bytes. Missing folder: empty. */
function snapshot(dir: string, rel: string): Map<string, string> {
  const found = new Map<string, string>()
  const top = join(dir, rel)
  if (!existsSync(top)) return found
  for (const name of readdirSync(top, { recursive: true }) as string[]) {
    if (statSync(join(top, name)).isFile()) found.set(`${rel}/${name}`, readFileSync(join(top, name), 'utf8'))
  }
  return found
}

/** The repo's shared `info/exclude`, as bytes, so a case can show nothing wrote to it. */
function excludeBytes(dir: string): string {
  const path = join(git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info', 'exclude')
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function sha1(text: string): string {
  return createHash('sha1').update(text).digest('hex')
}

/** Each control file an earlier plumbbob wrote flat, with its old path, as the old CLI ignored them. */
const OLD_EXCLUDES = [
  '.plumbbob/settings.local.json',
  '.plumbbob/STATE',
  '.plumbbob/TURN',
  '.plumbbob/GRANT',
  '.plumbbob/RUN',
  '.plumbbob/PROMPT',
  '.plumbbob/INVOKED',
  '.plumbbob/RELAY',
  '.plumbbob/detail.md',
  '.plumbbob/builds/*/STEP',
  '.plumbbob/builds/*/SEAM',
  '.plumbbob/builds/*/SPIKE',
  '.plumbbob/builds/*/TICK',
  '.plumbbob/builds/*/PAUSE',
  '.plumbbob/builds/*/STOP',
  '.plumbbob/builds/*/MARK',
  '.plumbbob/builds/*/BASE',
  '.plumbbob/builds/*/handoff.json',
  '.plumbbob/builds/*/evidence/',
  '.check/',
]

/** Write the per-file lines an earlier plumbbob kept in the shared `info/exclude`. */
function writeOldExcludes(dir: string, extra: ReadonlyArray<string> = []): void {
  const path = join(git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info', 'exclude')
  mkdirSync(dirname(path), { recursive: true })
  const current = existsSync(path) ? readFileSync(path, 'utf8') : ''
  writeFileSync(path, `${current}${[...OLD_EXCLUDES, ...extra].join('\n')}\n`)
}

const SLUG = 'old-build'
const PLAN = '# Old build\n\n## Steps\n\n1. [ ] Make the thing\n   - seam: `a.txt`\n   - proof: the file is there\n2. [ ] Make the other\n   - seam: `b.txt`\n'

/** The old layout's control files for a session caught mid-step 1, by their old repo-relative path. */
function oldControl(slug: string): Record<string, string> {
  return {
    '.plumbbob/STATE': `${slug}\n`,
    '.plumbbob/TURN': '2\n',
    '.plumbbob/GRANT': 'steps 1\n',
    '.plumbbob/PROMPT': 'prompt-one\n',
    '.plumbbob/RELAY': 'a relay an older plumbbob recorded\n',
    [`.plumbbob/builds/${slug}/STEP`]: '1\n',
    [`.plumbbob/builds/${slug}/SEAM`]: 'a.txt\n',
    [`.plumbbob/builds/${slug}/TICK`]: '1\n',
  }
}

/** The path a control file moves to: the session's at the top of `.state/`, a build's under `.state/builds/<slug>/`. */
function newHome(old: string): string {
  const build = /^\.plumbbob\/builds\/([^/]+)\/(.+)$/.exec(old)
  if (build !== null) return `.plumbbob/.state/builds/${build[1]}/${build[2]}`
  return old.replace('.plumbbob/', '.plumbbob/.state/')
}

/**
 * Write a session an earlier plumbbob left mid-step 1, and commit what it
 * tracked: the team's settings and the build's record. The control files and
 * the work are left uncommitted, as the old per-file excludes hid them.
 */
function oldTrackedSession(dir: string, slug = SLUG): Record<string, string> {
  const baseline = git(dir, 'rev-parse', 'HEAD')
  put(dir, '.plumbbob/settings.json', `${JSON.stringify({ check: 'true' })}\n`)
  put(dir, `.plumbbob/builds/${slug}/intent.md`, PLAN)
  put(dir, `.plumbbob/builds/${slug}/checkpoints`, `baseline ${baseline}\n`)
  put(dir, `.plumbbob/builds/${slug}/build-log.md`, '# Build log: Old build\n')
  commitAll(dir, 'the old build, planned')
  writeOldExcludes(dir)
  const control = oldControl(slug)
  for (const [path, text] of Object.entries(control)) put(dir, path, text)
  put(dir, 'a.txt', 'the work\n')
  return control
}

/** Assert each old control file is gone from its old path and sits, byte for byte, at its new home. */
function expectMoved(dir: string, control: Record<string, string>): void {
  for (const [old, text] of Object.entries(control)) {
    expect(has(dir, old), `${old} should have left its old path`).toBe(false)
    expect(read(dir, newHome(old)), `${newHome(old)} should hold what ${old} held`).toBe(text)
  }
}

describe('an old tracked session, caught mid-step by the upgrade', () => {
  it('moves each control file to .state/ unchanged, leaves the record where it is, and git sees only the work', () => {
    const dir = repo()
    const control = oldTrackedSession(dir)
    const record = snapshot(dir, '.plumbbob/builds')
    const recordBefore = new Map([...record].filter(([path]) => !/\/(STEP|SEAM|TICK)$/.test(path)))
    const excludeBefore = excludeBytes(dir)

    const shown = runCli(dir, ['status'])
    expect(shown.status).toBe(0)
    expect(shown.stdout).toContain('Old build')

    expectMoved(dir, control)
    // The tracked record is where it was, with the bytes it had.
    for (const [path, text] of recordBefore) expect(read(dir, path), path).toBe(text)
    expect(read(dir, '.plumbbob/settings.json')).toBe(`${JSON.stringify({ check: 'true' })}\n`)
    // The ignore file covers `.state/`; nothing was written to the shared exclude.
    expect(read(dir, '.plumbbob/.gitignore')).toContain('/.state/')
    expect(excludeBytes(dir)).toBe(excludeBefore)
    expect(status(dir)).toBe('?? a.txt')

    // A second verb finds nothing to move, and leaves every byte as it was.
    const after = snapshot(dir, '.plumbbob')
    expect(runCli(dir, ['status']).status).toBe(0)
    expect(snapshot(dir, '.plumbbob')).toEqual(after)
  })
})

describe('an old session whose first verb after the upgrade is checkpoint', () => {
  it('lands the step with nothing lost, and the commit holds no control file', () => {
    const dir = repo()
    const control = oldTrackedSession(dir)
    const turn = control['.plumbbob/TURN']
    const baseline = read(dir, `.plumbbob/builds/${SLUG}/checkpoints`).split('\n')[0]

    const landed = runCli(dir, ['checkpoint'])
    expect(landed.status).toBe(0)

    const files = git(dir, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort()
    expect(files).toContain('a.txt')
    for (const file of files) {
      expect(file, 'a step commit must hold no control file').not.toMatch(/\/\.state\/|\/(STATE|TURN|GRANT|PROMPT|RELAY|STEP|SEAM|TICK)$/)
    }
    // What git still shows is the record the landing wrote after its commit, which rides the next one: never a control file.
    for (const line of status(dir).split('\n').filter((entry) => entry !== '')) {
      expect(line).toMatch(/^ ?(M|\?\?) \.plumbbob\/builds\/old-build\/(checkpoints|intent\.md|stats\.json)$/)
    }
    // The ledger kept its baseline and gained the step.
    const ledger = read(dir, `.plumbbob/builds/${SLUG}/checkpoints`)
    expect(ledger.split('\n')[0]).toBe(baseline)
    expect(ledger).toMatch(/^step 1 [0-9a-f]+$/m)
    expect(read(dir, `.plumbbob/builds/${SLUG}/intent.md`)).toContain('1. [x] Make the thing')
    // The ledger and the cursor came across the move; the landing cleared only the markers it owns.
    expect(read(dir, '.plumbbob/.state/TURN')).toBe(turn)
    expect(read(dir, '.plumbbob/.state/STATE')).toBe(`${SLUG}\n`)
    expect(has(dir, '.plumbbob/TURN')).toBe(false)
    expect(has(dir, `.plumbbob/builds/${SLUG}/STEP`)).toBe(false)
    expect(has(dir, `.plumbbob/.state/builds/${SLUG}/STEP`)).toBe(false)
    expect(has(dir, `.plumbbob/.state/builds/${SLUG}/SEAM`)).toBe(false)
  })
})

describe('an old session whose first run after the upgrade is the turn hook', () => {
  it('moves the control files on the git-free hook, and the next read-only verb writes the ignore file', () => {
    const dir = repo()
    const control = oldTrackedSession(dir)
    put(dir, `.plumbbob/builds/${SLUG}/MARK`, 'a mark an older plumbbob stamped\n')
    const excludeBefore = excludeBytes(dir)

    const payload = `${JSON.stringify({ prompt: 'hello', session_id: 's', prompt_id: 'p1' })}\n`
    expect(runCli(dir, ['turn'], {}, payload).status).toBe(0)
    // The hook moved the files and, staying git-free, wrote no ignore file.
    expect(has(dir, '.plumbbob/.state/STATE')).toBe(true)
    expect(has(dir, '.plumbbob/STATE')).toBe(false)
    expect(has(dir, '.plumbbob/.gitignore')).toBe(false)

    expect(runCli(dir, ['status']).status).toBe(0)
    expect(read(dir, '.plumbbob/.gitignore')).toContain('/.state/')
    expect(excludeBytes(dir)).toBe(excludeBefore)
    expect(status(dir), 'git must show no path under .state/').not.toContain('.state/')
    expect(status(dir)).toBe('?? a.txt')
    expect(read(dir, '.plumbbob/.state/STATE')).toBe(control['.plumbbob/STATE'])

    // A second read-only verb finds the file already holding its lines and leaves every byte as it was.
    const after = snapshot(dir, '.plumbbob')
    expect(runCli(dir, ['status']).status).toBe(0)
    expect(snapshot(dir, '.plumbbob')).toEqual(after)
  })
})

describe('an old flat local session with the blanket info/exclude line', () => {
  /** A repo an earlier `start --local` left: the record flat at the sidecar's top, the folder ignored whole. */
  function oldLocal(): { dir: string; flat: Record<string, string> } {
    const dir = repo()
    const baseline = git(dir, 'rev-parse', 'HEAD')
    const excludePath = join(git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info', 'exclude')
    mkdirSync(dirname(excludePath), { recursive: true })
    writeFileSync(excludePath, '.plumbbob/\n.check/\n')
    const flat = {
      '.plumbbob/settings.json': '{}\n',
      '.plumbbob/intent.md': PLAN.replace('# Old build', '# Old local'),
      '.plumbbob/build-log.md': '# Build log: Old local\n',
      '.plumbbob/checkpoints': `baseline ${baseline}\n`,
      '.plumbbob/detail.md': 'the detail of step 1\n',
    }
    const control = {
      '.plumbbob/STATE': '',
      '.plumbbob/TURN': '4\n',
      '.plumbbob/STEP': '1\n',
      '.plumbbob/SEAM': 'a.txt\n',
    }
    for (const [path, text] of Object.entries({ ...flat, ...control })) put(dir, path, text)
    return { dir, flat: { ...flat, ...control } }
  }

  it('moves the control files, reads the record in place, and doctor names both leftovers', () => {
    const { dir, flat } = oldLocal()
    const excludeBefore = excludeBytes(dir)

    const shown = runCli(dir, ['status'])
    expect(shown.status).toBe(0)
    expect(shown.stdout).toContain('Old local')
    // The machine's files moved to `.state/`; the record still reads where it is.
    for (const name of ['STATE', 'TURN', 'STEP', 'SEAM']) {
      expect(has(dir, `.plumbbob/${name}`), name).toBe(false)
      expect(read(dir, `.plumbbob/.state/${name}`), name).toBe(flat[`.plumbbob/${name}`])
    }
    for (const name of ['intent.md', 'build-log.md', 'checkpoints']) expect(read(dir, `.plumbbob/${name}`), name).toBe(flat[`.plumbbob/${name}`])
    // The blanket line still hides the folder, and plumbbob did not touch it.
    expect(excludeBytes(dir)).toBe(excludeBefore)
    expect(status(dir)).toBe('')

    const report = runCli(dir, ['doctor'])
    expect(report.stdout).toContain('record sits flat in .plumbbob/')
    expect(report.stdout).toContain('ignores .plumbbob/ whole')
  })

  it('doctor --migrate moves the record into local/, takes out the blanket line, and loses no byte', () => {
    const { dir, flat } = oldLocal()
    runCli(dir, ['status'])

    const migrated = runCli(dir, ['doctor', '--migrate'])
    expect(migrated.stdout).toContain('.plumbbob/local/')
    for (const name of ['intent.md', 'build-log.md', 'checkpoints']) {
      expect(has(dir, `.plumbbob/${name}`), name).toBe(false)
      expect(read(dir, `.plumbbob/local/${name}`), name).toBe(flat[`.plumbbob/${name}`])
    }
    // The detail file goes into the record's folder with the rest.
    expect(has(dir, '.plumbbob/detail.md')).toBe(false)
    expect(read(dir, '.plumbbob/local/detail.md')).toBe(flat['.plumbbob/detail.md'])
    expect(excludeBytes(dir)).not.toMatch(/^\.plumbbob\/$/m)
    expect(excludeBytes(dir)).toContain('.check/')
    expect(read(dir, '.plumbbob/.gitignore')).toContain('/local/')
    // Git now sees the one thing the blanket line had hidden: the settings an old start seeded.
    expect(status(dir)).toBe('?? .plumbbob/settings.json')
    // And the session still reads, from its new home.
    expect(runCli(dir, ['status']).stdout).toContain('Old local')
  })
})

describe('a linked worktree beside a main checkout with tracked builds', () => {
  it("moves only its own control files, and leaves the main checkout's status, files and exclude as they were", () => {
    const main = repo()
    oldTrackedSession(main)
    // The work and the session belong to main: a second, linked worktree carries its own.
    rmSync(join(main, 'a.txt'))
    const tree = join(outside(), 'wt')
    git(main, 'worktree', 'add', '-q', '-b', 'task', tree)
    const control = oldControl(SLUG)
    for (const [path, text] of Object.entries(control)) put(tree, path, text)
    put(tree, 'a.txt', 'the task work\n')

    const mainBefore = snapshot(main, '.plumbbob')
    const excludeBefore = excludeBytes(main)
    const mainStatus = status(main)

    expect(runCli(tree, ['status']).status).toBe(0)

    expectMoved(tree, control)
    expect(status(tree)).toBe('?? a.txt')
    expect(has(tree, '.plumbbob/.gitignore')).toBe(true)
    // Main is as it was: its files, its status, the shared exclude, and no ignore file written in it.
    expect(snapshot(main, '.plumbbob')).toEqual(mainBefore)
    expect(has(main, '.plumbbob/.gitignore')).toBe(false)
    expect(status(main)).toBe(mainStatus)
    expect(excludeBytes(main)).toBe(excludeBefore)

    // Main then moves on its own first verb, and the worktree is not touched by it.
    const treeAfter = snapshot(tree, '.plumbbob')
    expect(runCli(main, ['status']).status).toBe(0)
    expect(has(main, '.plumbbob/.state/STATE')).toBe(true)
    expect(has(main, '.plumbbob/STATE')).toBe(false)
    expect(snapshot(tree, '.plumbbob')).toEqual(treeAfter)
    expect(excludeBytes(main)).toBe(excludeBefore)
  })
})

describe("a repo whose own ignore file covers .plumbbob/", () => {
  it('start keeps the record to itself, with the record-only notice, and writes nothing to info/exclude', () => {
    const dir = repo()
    put(dir, '.gitignore', '.plumbbob/\n')
    commitAll(dir, 'ignore the sidecar')
    const excludeBefore = excludeBytes(dir)

    const started = runCli(dir, ['start', 'Covered', '--slug', 'covered'])
    expect(started.status).toBe(0)
    expect(`${started.stdout}${started.stderr}`).toMatch(/record only|never rides|ignore/i)
    expect(has(dir, '.plumbbob/builds/covered/intent.md')).toBe(true)
    expect(has(dir, '.plumbbob/.state/STATE')).toBe(true)
    expect(status(dir)).toBe('')
    expect(excludeBytes(dir)).toBe(excludeBefore)
  })

  it('an old session in it moves on the first verb and git stays clean', () => {
    const dir = repo()
    put(dir, '.gitignore', '.plumbbob/\n')
    commitAll(dir, 'ignore the sidecar')
    const baseline = git(dir, 'rev-parse', 'HEAD')
    put(dir, '.plumbbob/settings.json', `${JSON.stringify({ check: 'true' })}\n`)
    put(dir, `.plumbbob/builds/${SLUG}/intent.md`, PLAN)
    put(dir, `.plumbbob/builds/${SLUG}/checkpoints`, `baseline ${baseline}\n`)
    const control = oldControl(SLUG)
    for (const [path, text] of Object.entries(control)) put(dir, path, text)
    const excludeBefore = excludeBytes(dir)

    expect(runCli(dir, ['status']).status).toBe(0)
    expectMoved(dir, control)
    expect(read(dir, `.plumbbob/builds/${SLUG}/intent.md`)).toBe(PLAN)
    expect(status(dir)).toBe('')
    expect(excludeBytes(dir)).toBe(excludeBefore)
  })
})

/** The lines the sidecar's ignore file carries when plumbbob writes it. */
const COMPLETE_IGNORE = '/.gitignore\n/.state/\n/settings.local.json\n/builds/*/detail.md\n/builds/*/evidence/\n'

describe('a repo that tracks .plumbbob/.gitignore', () => {
  it('leaves the tracked copy byte for byte, however many verbs run, and git stays clean', () => {
    const dir = repo()
    put(dir, '.plumbbob/.gitignore', COMPLETE_IGNORE)
    commitAll(dir, 'track the sidecar ignore file')
    const control = oldTrackedSession(dir)
    const excludeBefore = excludeBytes(dir)

    expect(runCli(dir, ['status']).status).toBe(0)
    expect(runCli(dir, ['status']).status).toBe(0)
    expectMoved(dir, control)
    expect(read(dir, '.plumbbob/.gitignore')).toBe(COMPLETE_IGNORE)
    expect(git(dir, 'ls-files', '.plumbbob/.gitignore')).toBe('.plumbbob/.gitignore')
    expect(status(dir)).toBe('?? a.txt')
    expect(excludeBytes(dir)).toBe(excludeBefore)
    // Nothing is missing from it, so doctor has no line to name.
    expect(runCli(dir, ['doctor']).stdout).not.toContain('lacks')
  })
})

describe('a tracked .plumbbob/.gitignore with no .state/ line', () => {
  it("lands a step whose commit holds no control file, no detail file and no personal settings, and doctor names the line", () => {
    const dir = repo()
    const lacking = '/.gitignore\n/settings.local.json\n/builds/*/detail.md\n/builds/*/evidence/\n'
    put(dir, '.plumbbob/.gitignore', lacking)
    commitAll(dir, 'track the sidecar ignore file, without .state/')
    oldTrackedSession(dir)
    put(dir, '.plumbbob/settings.local.json', '{"auto":false}\n')
    put(dir, `.plumbbob/builds/${SLUG}/detail.md`, 'the detail of step 1\n')
    put(dir, `.plumbbob/builds/${SLUG}/evidence/shot.txt`, 'a screenshot, in words\n')

    const landed = runCli(dir, ['checkpoint'])
    expect(landed.status).toBe(0)
    // One advisory, naming doctor, and the commit holds the work and the record only.
    expect(`${landed.stdout}${landed.stderr}`).toContain('doctor')
    const files = git(dir, 'show', '--name-only', '--format=', 'HEAD').split('\n')
    expect(files).toContain('a.txt')
    for (const file of files) {
      expect(file).not.toContain('.state/')
      expect(file).not.toContain('detail.md')
      expect(file).not.toContain('settings.local.json')
      expect(file).not.toContain('evidence/')
    }
    expect(git(dir, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n').filter((path) => path.includes('.state'))).toEqual([])
    // The tracked file is the repo's own: untouched.
    expect(read(dir, '.plumbbob/.gitignore')).toBe(lacking)

    const report = runCli(dir, ['doctor'])
    expect(report.stdout).toContain('lacks')
    expect(report.stdout).toContain('/.state/')
  })
})

describe('start --local beside a lone tracked build', () => {
  it('writes its record to local/ and leaves the tracked build byte for byte, with git clean', () => {
    const dir = repo()
    const baseline = git(dir, 'rev-parse', 'HEAD')
    put(dir, '.plumbbob/settings.json', `${JSON.stringify({ check: 'true' })}\n`)
    put(dir, '.plumbbob/builds/solo/intent.md', '# Solo\n\n## Steps\n\n1. [x] Done\n   - seam: `s.txt`\n')
    put(dir, '.plumbbob/builds/solo/checkpoints', `baseline ${baseline}\nstep 1 abc1234\n`)
    put(dir, '.plumbbob/builds/solo/build-log.md', '# Build log: Solo\n')
    put(dir, '.plumbbob/builds/solo/report.md', '# Report: Solo\n')
    commitAll(dir, 'a finished build')
    const solo = snapshot(dir, '.plumbbob/builds/solo')
    const head = git(dir, 'rev-parse', 'HEAD')
    const excludeBefore = excludeBytes(dir)

    const started = runCli(dir, ['start', 'Side job', '--local'])
    expect(started.status).toBe(0)

    expect(snapshot(dir, '.plumbbob/builds/solo')).toEqual(solo)
    expect(has(dir, '.plumbbob/local/intent.md')).toBe(true)
    expect(read(dir, '.plumbbob/local/intent.md')).toContain('# Side job')
    expect(read(dir, '.plumbbob/local/checkpoints').split('\n')[0]).toBe(`baseline ${head}`)
    expect(read(dir, '.plumbbob/.state/STATE')).toBe('')
    expect(read(dir, '.plumbbob/.gitignore')).toContain('/local/')
    expect(status(dir)).toBe('')
    expect(excludeBytes(dir)).toBe(excludeBefore)
    expect(runCli(dir, ['status']).stdout).toContain('Side job')
  })
})

describe('a repo at rest holding flat TURN, PROMPT and RELAY and no STATE', () => {
  it('moves the leftovers into .state/ on the first verb and git stays clean', () => {
    const dir = repo()
    const baseline = git(dir, 'rev-parse', 'HEAD')
    put(dir, '.plumbbob/settings.json', `${JSON.stringify({ check: 'true' })}\n`)
    put(dir, '.plumbbob/builds/done/intent.md', '# Done\n\n## Steps\n\n1. [x] Shipped\n   - seam: `d.txt`\n')
    put(dir, '.plumbbob/builds/done/checkpoints', `baseline ${baseline}\nstep 1 abc1234\n`)
    commitAll(dir, 'a finished build')
    writeOldExcludes(dir)
    const leftovers: Record<string, string> = {
      '.plumbbob/TURN': '9\n',
      '.plumbbob/PROMPT': 'last-prompt\n',
      '.plumbbob/RELAY': 'the last ending\n',
    }
    for (const [path, text] of Object.entries(leftovers)) put(dir, path, text)
    const excludeBefore = excludeBytes(dir)
    expect(has(dir, '.plumbbob/STATE')).toBe(false)

    const shown = runCli(dir, ['status'])
    expect(shown.status).toBe(0)
    expect(shown.stdout).toContain('NO ACTIVE SESSION')
    expectMoved(dir, leftovers)
    expect(read(dir, '.plumbbob/.gitignore')).toContain('/.state/')
    expect(status(dir)).toBe('')
    expect(excludeBytes(dir)).toBe(excludeBefore)
    // The repo is clean for the next build, which opens as usual.
    expect(runCli(dir, ['start', 'Next one', '--slug', 'next-one']).status).toBe(0)
  })
})

describe('two builds switched with use, each with its own detail file', () => {
  it('keeps each detail beside its build, ignored, and a switch carries neither across', () => {
    const dir = repo()
    expect(runCli(dir, ['start', 'First', '--slug', 'first']).status).toBe(0)
    put(dir, '.plumbbob/builds/second/intent.md', '# Second\n\n## Steps\n\n1. [ ] Go\n   - seam: `src/`\n')
    put(dir, '.plumbbob/builds/second/checkpoints', `baseline ${git(dir, 'rev-parse', 'HEAD')}\n`)
    put(dir, '.plumbbob/builds/first/detail.md', 'first build detail\n')

    const used = runCli(dir, ['use', 'second'])
    expect(used.status).toBe(0)
    expect(read(dir, '.plumbbob/.state/STATE')).toBe('second\n')
    put(dir, '.plumbbob/builds/second/detail.md', 'second build detail\n')

    expect(runCli(dir, ['use', 'first']).status).toBe(0)
    expect(read(dir, '.plumbbob/.state/STATE')).toBe('first\n')
    expect(read(dir, '.plumbbob/builds/first/detail.md')).toBe('first build detail\n')
    expect(read(dir, '.plumbbob/builds/second/detail.md')).toBe('second build detail\n')
    // Neither detail file is flat at the top, and both are ignored where they sit.
    expect(has(dir, '.plumbbob/detail.md')).toBe(false)
    expect(statusIgnored(dir)).not.toMatch(/\?\? .*detail\.md/)
    for (const slug of ['first', 'second']) {
      expect(() => git(dir, 'check-ignore', '-q', `.plumbbob/builds/${slug}/detail.md`)).not.toThrow()
    }
  })
})

describe('a moved root (PLUMBBOB_STATE_DIR)', () => {
  it("leaves an old session in the tree untouched, and keeps the new one's state outside it", () => {
    const dir = repo()
    const control = oldTrackedSession(dir)
    // `start` wants a clean tree, as ever: the old session's work is set aside.
    rmSync(join(dir, 'a.txt'))
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    const treeBefore = snapshot(dir, '.plumbbob')
    const excludeBefore = excludeBytes(dir)

    const started = runCli(dir, ['start', 'Moved', '--slug', 'moved'], env)
    expect(started.status).toBe(0)
    expect(has(state, 'local/intent.md')).toBe(true)
    expect(has(state, '.state/STATE')).toBe(true)
    // The repo's own `.plumbbob/` was neither read as the session nor moved from.
    expect(snapshot(dir, '.plumbbob')).toEqual(treeBefore)
    for (const [old, text] of Object.entries(control)) expect(read(dir, old), old).toBe(text)
    expect(status(dir)).toBe('')
    expect(excludeBytes(dir)).toBe(excludeBefore)

    const shown = runCli(dir, ['status'], env)
    expect(shown.status).toBe(0)
    expect(shown.stdout).toContain('Moved')
    expect(shown.stdout).toContain(`state: ${state}`)
    // Unset, the same repo reads its own session again, still in the old layout until a verb moves it.
    expect(runCli(dir, ['status']).stdout).toContain('Old build')
  })
})

describe("a moved root pointed at another repo's session", () => {
  it('refuses every verb, names both, and changes no byte in either repo or the state dir', () => {
    const first = repo()
    const second = repo()
    for (const [dir, text] of [[first, 'the first history'], [second, 'the second history']] as const) {
      put(dir, 'own.txt', `${text}\n`)
      commitAll(dir, text)
    }
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    expect(runCli(first, ['start', 'Mine'], env).status).toBe(0)
    const baseline = git(first, 'rev-parse', 'HEAD')
    const stateBefore = snapshot(state, '.')
    const secondStatus = statusIgnored(second)

    for (const argv of [['status'], ['checkpoint'], ['park', 'an idea'], ['finish']]) {
      const refused = runCli(second, argv, env)
      expect(refused.status, argv.join(' ')).toBe(1)
      expect(refused.stderr).toContain(`the session in ${state} is another repo's`)
      expect(refused.stderr).toContain(`its baseline ${baseline.slice(0, 9)} is not a commit in ${second}`)
    }
    expect(snapshot(state, '.')).toEqual(stateBefore)
    expect(statusIgnored(second)).toBe(secondStatus)
    expect(has(second, '.plumbbob')).toBe(false)
    // A hook never wedges: it exits 0. (It does tick the foreign session's TURN: see the report's findings.)
    const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: second, prompt: 'go on' })
    expect(runCli(second, ['turn'], env, payload).status).toBe(0)
    expect(has(second, '.plumbbob')).toBe(false)
    expect(runCli(first, ['status'], env).status).toBe(0)
  })
})

describe("a moved root pointed at another worktree of the same repo", () => {
  it('refuses when both branches are named, naming both, and passes from the worktree that started it', () => {
    const dir = repo()
    const tree = join(outside(), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'task', tree)
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    expect(runCli(dir, ['start', 'On main'], env).status).toBe(0)
    const stateBefore = snapshot(state, '.')
    expect(read(state, '.state/BRANCH')).toBe('main\n')

    const refused = runCli(tree, ['status'], env)
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain(`the session in ${state} was started on branch main`)
    expect(refused.stderr).toContain('this worktree is on task')
    expect(snapshot(state, '.')).toEqual(stateBefore)
    expect(has(tree, '.plumbbob')).toBe(false)
    expect(status(tree)).toBe('')
    expect(runCli(dir, ['status'], env).status).toBe(0)
  })

  it('falls back to the baseline alone when the session was started on a detached HEAD', () => {
    const dir = repo()
    const tree = join(outside(), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'task', tree)
    git(dir, 'checkout', '-q', '--detach')
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    expect(runCli(dir, ['start', 'Detached'], env).status).toBe(0)
    expect(has(state, '.state/BRANCH')).toBe(false)
    expect(runCli(tree, ['status'], env).status).toBe(0)
  })
})

describe('control files present in both layouts', () => {
  it('are left where they are, merged by nothing, and reported by doctor with the plugin hint', () => {
    const dir = repo()
    expect(runCli(dir, ['start', 'Both', '--slug', 'both']).status).toBe(0)
    commitAll(dir, 'the plan scaffold')
    // This plumbbob's session holds a turn count and a step in flight of its own...
    put(dir, '.plumbbob/.state/TURN', '5\n')
    put(dir, '.plumbbob/.state/builds/both/STEP', '2\n')
    // ...and an older plumbbob on another host opened its own session in the old layout beside it.
    writeOldExcludes(dir)
    put(dir, '.plumbbob/TURN', '77\n')
    put(dir, '.plumbbob/builds/both/STEP', '1\n')
    const newState = read(dir, '.plumbbob/.state/STATE')

    expect(runCli(dir, ['status']).status).toBe(0)
    // Neither side was touched by the other.
    expect(read(dir, '.plumbbob/TURN')).toBe('77\n')
    expect(read(dir, '.plumbbob/builds/both/STEP')).toBe('1\n')
    expect(read(dir, '.plumbbob/.state/builds/both/STEP')).toBe('2\n')
    expect(read(dir, '.plumbbob/.state/STATE')).toBe(newState)
    expect(read(dir, '.plumbbob/.state/TURN')).toBe('5\n')
    expect(status(dir)).toBe('')

    const report = runCli(dir, ['doctor'])
    expect(report.stdout).toContain('control files in both layouts')
    expect(report.stdout).toContain('.plumbbob/TURN')
    expect(report.stdout).toContain('.plumbbob/builds/both/STEP')
    expect(report.stdout).toContain('plugin version')
    expect(report.stdout).toContain('Nothing merges them')
    // Even under --migrate, nothing merges them.
    runCli(dir, ['doctor', '--migrate'])
    expect(read(dir, '.plumbbob/TURN')).toBe('77\n')
    expect(read(dir, '.plumbbob/builds/both/STEP')).toBe('1\n')
    expect(sha1(read(dir, '.plumbbob/.state/STATE'))).toBe(sha1(newState))
  })
})
