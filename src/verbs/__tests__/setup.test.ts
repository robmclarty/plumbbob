// `plumbbob setup`, in-process: it readies a repo for its first build by adding
// only what is missing (the sidecar folder, an empty settings.json, the
// sidecar's own ignore file), and a second run adds nothing. The refusals, a
// clone an earlier `--local` start kept local, and the advisories for what
// setup cannot fix are pinned here too.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { setup } from '../setup.ts'
import { start } from '../start.ts'
import { gitPath } from '../../lib/git.ts'
import { advisory, ending, transition } from '../../lib/notice.ts'
import { settingsPath } from '../../lib/settings.ts'
import { hasSession, ignorePath, sidecarRoot, unignoredControl } from '../../lib/sidecar.ts'
import { cleanupTempRepos, makeTempDir, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'

afterAll(cleanupTempRepos)

function excludeFile(dir: string): string {
  return readFileSync(gitPath(dir, 'info/exclude'), 'utf8')
}

function ignoreFile(dir: string): string {
  return readFileSync(ignorePath(dir), 'utf8')
}

function git(dir: string, args: ReadonlyArray<string>): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
}

describe('setup', () => {
  it('adds the folder, an empty settings.json, and the sidecar ignore file to a fresh repo', () => {
    const dir = makeTempRepo()
    const before = excludeFile(dir)
    const { code, stdout, stderr } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(stderr).toBe('')
    expect(existsSync(sidecarRoot(dir))).toBe(true)
    expect(readFileSync(settingsPath(dir), 'utf8')).toBe('{}\n')
    expect(unignoredControl(dir)).toEqual([])
    for (const line of ['/.gitignore', '/.state/', '/settings.local.json', '/builds/*/detail.md', '/builds/*/evidence/']) {
      expect(ignoreFile(dir)).toContain(`${line}\n`)
    }
    // Nothing for the repo's own check output, and nothing in info/exclude.
    expect(ignoreFile(dir)).not.toContain('.check')
    expect(excludeFile(dir)).toBe(before)
    expect(stdout).toBe(
      ending({
        lead: transition({
          label: 'Setup',
          fact: 'ready to plan',
          detail: ['added .plumbbob/', 'settings.json', '7 ignore lines'],
          remedy: '/plumbbob:plan frames the first build',
        }),
      }),
    )
  })

  it('fits its lead line in 80 columns whole, nothing collapsed to a count', () => {
    const { stdout } = captureIo(() => setup(makeTempRepo()))
    const lead = stdout.split('\n')[0] ?? ''
    expect([...lead].length).toBeLessThanOrEqual(80)
    expect(lead).not.toContain('other')
  })

  it('adds nothing on a second run, and says so', () => {
    const dir = makeTempRepo()
    captureIo(() => setup(dir))
    const before = ignoreFile(dir)
    const { code, stdout } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(ignoreFile(dir)).toBe(before)
    expect(stdout).toBe(
      ending({
        lead: transition({
          label: 'Setup',
          fact: 'already in place, nothing added',
          remedy: '/plumbbob:plan frames the first build',
        }),
      }),
    )
  })

  it('never touches a settings.json that already exists', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(settingsPath(dir), '{ "check": "npm test" }\n')
    const { stdout } = captureIo(() => setup(dir))
    expect(readFileSync(settingsPath(dir), 'utf8')).toBe('{ "check": "npm test" }\n')
    expect(stdout).toContain('(added 7 ignore lines)')
  })

  it('adds only the ignore lines that are missing, leaving foreign lines and old info/exclude lines alone', () => {
    const dir = makeTempRepo()
    const oldLines = 'secrets.txt\n.plumbbob/STATE\n.plumbbob/TURN\n'
    writeFileSync(gitPath(dir, 'info/exclude'), oldLines)
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(ignorePath(dir), 'my-notes.txt\n/.state/\n')
    const { stdout } = captureIo(() => setup(dir))
    expect(stdout).toContain('6 ignore lines')
    const lines = ignoreFile(dir).split('\n')
    expect(lines.filter((line) => line === '/.state/')).toHaveLength(1)
    expect(lines[0]).toBe('my-notes.txt')
    expect(excludeFile(dir)).toBe(oldLines) // an earlier plumbbob's lines stay where they are
  })

  it('tells a clone whose info/exclude ignores .plumbbob/ whole which verb removes the line, and leaves it alone', () => {
    const dir = makeTempRepo()
    writeFileSync(gitPath(dir, 'info/exclude'), '.plumbbob/\n')
    const { code, stdout } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(excludeFile(dir)).toBe('.plumbbob/\n')
    expect(stdout).toContain('The shared info/exclude ignores .plumbbob/ whole')
    expect(stdout).toContain('plumbbob doctor --migrate removes that one line')
    expect(stdout).not.toContain('kept local')
    expect(stdout).not.toContain('gitignores')
  })

  it('leaves a tracked sidecar ignore file untouched, and names what it leaves uncovered', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(ignorePath(dir), '/settings.local.json\n')
    git(dir, ['add', '.plumbbob/.gitignore'])
    git(dir, ['commit', '-q', '-m', 'track the sidecar ignore file'])
    const { code, stdout } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(ignoreFile(dir)).toBe('/settings.local.json\n')
    expect(stdout).toContain('Git still sees 5 control files ⚠')
    expect(stdout).toContain('→ plumbbob doctor names the lines a tracked ignore file lacks')
  })

  it('leaves the tree clean enough for start to open the first build', async () => {
    const dir = makeTempRepo()
    captureIo(() => setup(dir))
    const { code } = await captureIoAsync(() => start(dir, ['first build']))
    expect(code).toBe(0)
    expect(hasSession(dir)).toBe(true)
  })

  it('sets up a repo with no commits, and says start still needs one', () => {
    const dir = makeTempRepo({ commit: false })
    const { code, stdout } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(existsSync(settingsPath(dir))).toBe(true)
    expect(stdout).toContain(
      advisory({ fact: 'this repository has no commits yet', remedy: 'make an initial commit, so start can record a baseline' }),
    )
  })

  it('names a control file git still sees, which an ignore line cannot cover', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'settings.local.json'), '{}\n')
    git(dir, ['add', '.plumbbob/settings.local.json'])
    git(dir, ['commit', '-q', '-m', 'tracked by mistake'])
    const { code, stdout } = captureIo(() => setup(dir))
    expect(code).toBe(0)
    expect(stdout).toContain('Git still sees 1 control file ⚠ (.plumbbob/settings.local.json)')
    expect(stdout).toContain('untrack a file with git rm --cached')
  })

  it('names a file git tracks under the machine folder, which the folder line cannot cover', () => {
    const dir = makeTempRepo()
    mkdirSync(join(sidecarRoot(dir), '.state'), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), '.state', 'STATE'), '\n')
    git(dir, ['add', '-f', '.plumbbob/.state/STATE'])
    git(dir, ['commit', '-q', '-m', 'tracked by mistake'])
    const { stdout } = captureIo(() => setup(dir))
    expect(stdout).toContain('Git still sees 1 control file ⚠ (.plumbbob/.state/)')
  })

  it('warns when the repo ignores .plumbbob/ whole by its own rules', () => {
    const dir = makeTempRepo()
    writeFileSync(join(dir, '.gitignore'), '.plumbbob/\n')
    const { stdout } = captureIo(() => setup(dir))
    expect(stdout).toContain('This repo gitignores .plumbbob/ ⚠')
  })

  it('refuses outside a git repo, writing nothing', () => {
    const dir = makeTempDir()
    const { code, stdout, stderr } = captureIo(() => setup(dir))
    expect(code).toBe(1)
    expect(stdout).toBe('')
    expect(stderr).toContain('plumbbob: not a git repository')
    expect(existsSync(sidecarRoot(dir))).toBe(false)
  })

  it('refuses over a legacy flat sidecar, so the migration still carries its config', () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarRoot(dir), { recursive: true })
    writeFileSync(join(sidecarRoot(dir), 'config'), 'check=pnpm run check\n')
    const { code, stderr } = captureIo(() => setup(dir))
    expect(code).toBe(1)
    expect(stderr).toContain('a legacy flat sidecar is here')
    expect(stderr).toContain('plumbbob doctor --migrate')
    expect(existsSync(settingsPath(dir))).toBe(false)
  })
})
