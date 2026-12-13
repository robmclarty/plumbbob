// PLUMBBOB_STATE_DIR moves the state's root out of the work tree, D181
// (state-dir-env): every verb and hook reads the session from it, the
// worktree holds only the work, and a value that would put the state back in
// the tree, or point it at another repo's or another worktree's session, is
// refused, D183 (guard-by-baseline). Each test drives the source CLI in a temp
// repo and passes the variable to the child itself; the suite's own
// environment carries none (test/strip-atis.ts drops it).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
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

/** A fresh folder outside every repo, for a state dir or a worktree to live in. */
function outside(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'plumbbob-state-')))
  scratch.push(dir)
  return dir
}

/** A repo whose own `.plumbbob/settings.json` is committed with a one-word green gate: the team's file, read where it is. */
function repoWithSettings(): string {
  const dir = realpathSync(makeFixtureRepo())
  mkdirSync(join(dir, '.plumbbob'), { recursive: true })
  writeFileSync(join(dir, '.plumbbob', 'settings.json'), `${JSON.stringify({ check: 'true' })}\n`)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'the team settings')
  return dir
}

/** Everything git sees in the worktree beyond its commits, ignored files included. */
function beyondCommits(dir: string): string {
  return git(dir, 'status', '--porcelain', '--untracked-files=all', '--ignored')
}

/** The files under the repo's own `.plumbbob/`, repo-relative. */
function sidecarFiles(dir: string): ReadonlyArray<string> {
  const top = join(dir, '.plumbbob')
  if (!existsSync(top)) return []
  return (readdirSync(top, { recursive: true }) as string[]).map((name) => `.plumbbob/${name}`).sort()
}

const PLAN = '# Moved demo\n\n## Steps\n\n1. [ ] First\n   - seam: `a.txt`\n   - proof: the file is there\n2. [ ] Second\n   - seam: `b.txt`\n'

describe('with PLUMBBOB_STATE_DIR set, the worktree holds only the work', () => {
  it('start, build, handoff, checkpoint, status and finish keep the state in the state dir', () => {
    const dir = repoWithSettings()
    const state = join(outside(), 'nested', 'state')
    const env = { PLUMBBOB_STATE_DIR: state }

    const started = runCli(dir, ['start', 'Moved demo'], env)
    expect(started.status).toBe(0)
    // The missing folder is made, the session is a local one in it, and the
    // ending names the record the way the variable was given.
    expect(started.stdout).toContain(`${state}/local/intent.md`)
    expect(existsSync(join(state, 'local', 'intent.md'))).toBe(true)
    expect(existsSync(join(state, '.state', 'STATE'))).toBe(true)
    expect(readFileSync(join(state, '.state', 'BRANCH'), 'utf8')).toBe('main\n')
    expect(beyondCommits(dir)).toBe('')
    expect(sidecarFiles(dir)).toEqual(['.plumbbob/settings.json'])

    writeFileSync(join(state, 'local', 'intent.md'), PLAN)
    expect(runCli(dir, ['checkpoint', '--plan'], env).status).toBe(0)
    expect(beyondCommits(dir)).toBe('')

    expect(runCli(dir, ['build', '1'], env).status).toBe(0)
    expect(existsSync(join(state, '.state', 'STEP'))).toBe(true)
    writeFileSync(join(dir, 'a.txt'), 'the work\n')
    expect(runCli(dir, ['handoff'], env).status).toBe(0)
    expect(beyondCommits(dir)).toBe('?? a.txt')

    const landed = runCli(dir, ['checkpoint'], env)
    expect(landed.status).toBe(0)
    // The step commit holds the work and nothing of plumbbob's, and no
    // advisory about paths git does not ignore: there are none in the tree.
    expect(git(dir, 'show', '--name-only', '--format=', 'HEAD')).toBe('a.txt')
    expect(landed.stdout).not.toContain('Git does not ignore')
    expect(readFileSync(join(state, 'local', 'checkpoints'), 'utf8')).toMatch(/^step 1 [0-9a-f]+$/m)
    expect(beyondCommits(dir)).toBe('')

    const shown = runCli(dir, ['status'], env)
    expect(shown.status).toBe(0)
    expect(shown.stdout).toContain('1/2 done')

    const finished = runCli(dir, ['finish'], env)
    expect(finished.status).toBe(0)
    expect(finished.stdout).toMatch(new RegExp(`${state}/local/done/\\d{4}-\\d\\d-\\d\\d-[a-z0-9-]+/ stays outside the repo`))
    // The record is filed, so the same state dir takes the next task's start.
    expect(readdirSync(join(state, 'local'))).toEqual(['done'])
    expect(existsSync(join(state, '.state', 'STATE'))).toBe(false)
    expect(beyondCommits(dir)).toBe('')
    expect(sidecarFiles(dir)).toEqual(['.plumbbob/settings.json'])
    expect(git(dir, 'log', '--name-only', '--format=')).not.toContain('.state')
    expect(runCli(dir, ['start', 'Next task'], env).status).toBe(0)
  })

  it('writes no ignore file and no settings into a repo with no sidecar of its own', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(outside(), 'state')
    expect(runCli(dir, ['start', 'Bare'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    expect(existsSync(join(dir, '.plumbbob'))).toBe(false)
    expect(beyondCommits(dir)).toBe('')
  })

  it('resolves a relative value against the repo root, from any folder below it', () => {
    const dir = realpathSync(makeFixtureRepo())
    const relativeState = `../${basename(dir)}-state`
    scratch.push(join(dirname(dir), `${basename(dir)}-state`))
    mkdirSync(join(dir, 'src', 'deep'), { recursive: true })
    const env = { PLUMBBOB_STATE_DIR: relativeState }
    const started = runCli(join(dir, 'src', 'deep'), ['start', 'Relative'], env)
    expect(started.status).toBe(0)
    expect(started.stdout).toContain(`${relativeState}/local/intent.md`)
    expect(existsSync(join(dirname(dir), `${basename(dir)}-state`, '.state', 'STATE'))).toBe(true)
    expect(runCli(join(dir, 'src'), ['status'], env).stdout).toContain('Relative')
  })

  it('a `start` without the variable is the default layout, as before', () => {
    const dir = realpathSync(makeFixtureRepo())
    expect(runCli(dir, ['start', 'Default', '--slug', 'default']).status).toBe(0)
    expect(existsSync(join(dir, '.plumbbob', 'builds', 'default', 'intent.md'))).toBe(true)
    expect(existsSync(join(dir, '.plumbbob', '.state', 'STATE'))).toBe(true)
    expect(readFileSync(join(dir, '.plumbbob', '.state', 'BRANCH'), 'utf8')).toBe('main\n')
  })

  it('a start refuses over a record left in local/, before any write, D177 (local-in-its-folder)', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    expect(runCli(dir, ['start', 'First'], env).status).toBe(0)
    // A session closed by hand, or finished by an earlier plumbbob: the record
    // is still in local/ and the cursor is gone. (`finish` files it away now.)
    rmSync(join(state, '.state', 'STATE'))
    const snapshot = (): string =>
      [state, dir]
        .flatMap((top) =>
          (readdirSync(top, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
            .filter((e) => e.isFile() && !`${e.parentPath}/`.includes('/.git/'))
            .map((e) => join(e.parentPath, e.name)),
        )
        .sort()
        .map((file) => `${file}\n${readFileSync(file, 'utf8')}`)
        .join('\n--\n')
    const before = snapshot()
    const second = runCli(dir, ['start', 'Second'], env)
    expect(second.status).not.toBe(0)
    expect(second.stderr).toContain(join(state, 'local'))
    expect(second.stderr).toContain('move or remove the old record first')
    expect(snapshot()).toBe(before)
  })

  it('the turn hook ticks the session in the state dir', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    runCli(dir, ['start', 'Ticks'], env)
    const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: dir, prompt: 'go on' })
    expect(runCli(dir, ['turn'], env, payload).status).toBe(0)
    expect(runCli(dir, ['turn'], env, payload).status).toBe(0)
    expect(readFileSync(join(state, '.state', 'TURN'), 'utf8').trim()).toMatch(/^\d+$/)
    expect(existsSync(join(dir, '.plumbbob'))).toBe(false)
  })
})

describe('a state dir inside the work tree is refused by every verb', () => {
  const verbs: ReadonlyArray<ReadonlyArray<string>> = [
    ['start', 'Inside'],
    ['status'],
    ['build', '1'],
    ['handoff'],
    ['checkpoint'],
    ['park', 'an idea'],
    ['finish'],
    ['doctor'],
  ]

  for (const how of ['relative', 'absolute']) {
    it(`names the path, writes nothing, and exits 1 (${how})`, () => {
      const dir = realpathSync(makeFixtureRepo())
      const value = how === 'relative' ? 'tmp/state' : join(dir, 'tmp', 'state')
      for (const argv of verbs) {
        const result = runCli(dir, argv, { PLUMBBOB_STATE_DIR: value })
        expect(result.status, argv.join(' ')).toBe(1)
        expect(result.stderr).toContain(`PLUMBBOB_STATE_DIR points inside the work tree: ${join(dir, 'tmp', 'state')}`)
      }
      expect(existsSync(join(dir, 'tmp'))).toBe(false)
      expect(beyondCommits(dir)).toBe('')
    })
  }

  it('refuses the repo root itself', () => {
    const dir = realpathSync(makeFixtureRepo())
    const result = runCli(dir, ['status'], { PLUMBBOB_STATE_DIR: '.' })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`points inside the work tree: ${dir}`)
  })

  it('leaves the hooks exiting 0, with no session found', () => {
    const dir = realpathSync(makeFixtureRepo())
    const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: dir, prompt: 'go on' })
    const ticked = runCli(dir, ['turn'], { PLUMBBOB_STATE_DIR: 'tmp/state' }, payload)
    expect(ticked.status).toBe(0)
    expect(ticked.stdout).toBe('')
    expect(runCli(dir, ['relay'], { PLUMBBOB_STATE_DIR: 'tmp/state' }, '{}').status).toBe(0)
    expect(existsSync(join(dir, 'tmp'))).toBe(false)
  })
})

describe('the guard by baseline and branch, D183 (guard-by-baseline)', () => {
  it("refuses a state dir holding another repo's session, naming both", () => {
    // Two fixture repos made in the same second share their first commit, so
    // each gets a commit of its own before the session opens.
    const first = realpathSync(makeFixtureRepo())
    const second = realpathSync(makeFixtureRepo())
    for (const [dir, text] of [[first, 'the first history'], [second, 'the second history']] as const) {
      writeFileSync(join(dir, 'own.txt'), `${text}\n`)
      git(dir, 'add', '-A')
      git(dir, 'commit', '-q', '-m', text)
    }
    const state = join(outside(), 'state')
    expect(runCli(first, ['start', 'Mine'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    const baseline = git(first, 'rev-parse', 'HEAD')
    const refused = runCli(second, ['status'], { PLUMBBOB_STATE_DIR: state })
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain(`the session in ${state} is another repo's`)
    expect(refused.stderr).toContain(`its baseline ${baseline.slice(0, 9)} is not a commit in ${second}`)
    expect(runCli(first, ['status'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
  })

  it('refuses a state dir from another worktree of the same repo, cut from the same commit, naming both branches', () => {
    const dir = realpathSync(makeFixtureRepo())
    const tree = join(outside(), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'task', tree)
    const state = join(outside(), 'state')
    expect(runCli(dir, ['start', 'On main'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    const refused = runCli(tree, ['status'], { PLUMBBOB_STATE_DIR: state })
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain(`the session in ${state} was started on branch main`)
    expect(refused.stderr).toContain('this worktree is on task')
    expect(runCli(dir, ['status'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
  })

  it('records no branch for a detached HEAD, and passes on the baseline alone', () => {
    const dir = realpathSync(makeFixtureRepo())
    const tree = join(outside(), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'task', tree)
    git(dir, 'checkout', '-q', '--detach')
    const state = join(outside(), 'state')
    expect(runCli(dir, ['start', 'Detached'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    expect(existsSync(join(state, '.state', 'BRANCH'))).toBe(false)
    expect(runCli(tree, ['status'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
  })

  it('clears a branch an earlier session recorded when the next one starts detached', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(outside(), 'state')
    mkdirSync(join(state, '.state'), { recursive: true })
    writeFileSync(join(state, '.state', 'BRANCH'), 'stale\n')
    git(dir, 'checkout', '-q', '--detach')
    expect(runCli(dir, ['start', 'Detached'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    expect(existsSync(join(state, '.state', 'BRANCH'))).toBe(false)
  })

  it('says what to do after a branch rename, and passes once the new name is written', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(outside(), 'state')
    const env = { PLUMBBOB_STATE_DIR: state }
    expect(runCli(dir, ['start', 'Renamed'], env).status).toBe(0)
    git(dir, 'branch', '-m', 'main', 'renamed')
    const refused = runCli(dir, ['status'], env)
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('this worktree is on renamed')
    expect(refused.stderr).toContain(`if the branch was renamed, write its new name to ${state}/.state/BRANCH`)
    writeFileSync(join(state, '.state', 'BRANCH'), 'renamed\n')
    expect(runCli(dir, ['status'], env).status).toBe(0)
  })

  it('guards nothing with the variable unset: two worktrees each keep their own sidecar', () => {
    const dir = realpathSync(makeFixtureRepo())
    const tree = join(outside(), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'task', tree)
    expect(runCli(dir, ['start', 'Main', '--slug', 'main-build']).status).toBe(0)
    expect(runCli(tree, ['status']).status).toBe(0)
    expect(runCli(tree, ['status']).stdout).toContain('NO ACTIVE SESSION')
  })
})
