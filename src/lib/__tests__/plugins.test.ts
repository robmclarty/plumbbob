import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { belowFloor, CLAUDE_FLOOR, claudeHasRun, claudeVersion, marketplacePlumbbob } from '../plugins.ts'
import { fakeClaudeBin } from '../../../test/helpers/fake-claude.ts'
import { cleanupTempRepos, makeTempDir } from '../../../test/helpers/temp-repo.ts'

afterAll(cleanupTempRepos)

describe('claudeVersion', () => {
  const path = process.env['PATH']
  afterEach(() => {
    process.env['PATH'] = path
  })

  // PATH is the one folder and nothing else, so no other `claude` can answer.
  function versionFrom(dir: string): string | null {
    process.env['PATH'] = dir
    return claudeVersion(makeTempDir())
  }

  it('reads the version out of what `claude --version` prints', () => {
    expect(versionFrom(fakeClaudeBin("[ \"$*\" = --version ] && echo '2.1.163 (Claude Code)'"))).toBe('2.1.163')
  })

  it('returns null when no `claude` is on PATH', () => {
    expect(versionFrom(makeTempDir())).toBeNull()
  })

  it('returns null when the `claude` there fails, or prints no version', () => {
    // An npm install whose postinstall never ran leaves a `claude` that only errors.
    expect(versionFrom(fakeClaudeBin("echo '2.1.163'; exit 1"))).toBeNull()
    expect(versionFrom(fakeClaudeBin('echo hello'))).toBeNull()
  })
})

describe('belowFloor', () => {
  it('reads the numbers as numbers, so 2.1.47 is older than the floor and 2.10.0 is not', () => {
    const older = ['1.9.0', '2.0.900', '2.1.47', '2.1.162']
    expect(older.filter((v) => belowFloor(v))).toEqual(older)
    expect([CLAUDE_FLOOR, '2.1.336', '2.1.1000', '2.10.0', '3.0.0'].filter((v) => belowFloor(v))).toEqual([])
  })
})

describe('claudeHasRun', () => {
  it('goes by the file Claude Code writes, not the folder `plumbbob init` makes', () => {
    const home = makeTempDir()
    expect(claudeHasRun(home)).toBe(false)
    mkdirSync(join(home, '.claude', 'skills'), { recursive: true })
    expect(claudeHasRun(home)).toBe(false)
    writeFileSync(join(home, '.claude.json'), '{}')
    expect(claudeHasRun(home)).toBe(true)
  })
})

// A fake $HOME with ~/.claude/plugins/installed_plugins.json holding `plugins`.
// `plugins` is passed through JSON.stringify verbatim so tests can write the
// malformed shapes (null, non-object) a real file might contain.
function makeHome(plugins: unknown): string {
  const home = makeTempDir()
  const dir = join(home, '.claude', 'plugins')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'installed_plugins.json'), JSON.stringify({ plugins }))
  return home
}

describe('marketplacePlumbbob', () => {
  it('matches the bare id and any marketplace-qualified id, nothing else', () => {
    const home = makeHome({
      'plumbbob': {},
      'plumbbob@robmclarty': {},
      'plumbbob@some-marketplace': {},
      'plumbbob-spike@robmclarty': {}, // shares the prefix but is a different plugin
      'plumbbobx': {}, // no separator (not ours)
      'not-plumbbob@x': {},
    })
    expect(marketplacePlumbbob(home).sort()).toEqual([
      'plumbbob',
      'plumbbob@robmclarty',
      'plumbbob@some-marketplace',
    ])
  })

  it('returns [] when no installed plugin is plumbbob', () => {
    expect(marketplacePlumbbob(makeHome({ 'other@market': {} }))).toEqual([])
  })

  it('returns [] when the plugins key is missing or null', () => {
    // Both degenerate shapes mean "none installed", not a crash.
    const missing = makeTempDir()
    mkdirSync(join(missing, '.claude', 'plugins'), { recursive: true })
    writeFileSync(join(missing, '.claude', 'plugins', 'installed_plugins.json'), '{}')
    expect(marketplacePlumbbob(missing)).toEqual([])
    expect(marketplacePlumbbob(makeHome(null))).toEqual([])
  })

  it('returns [] when the file is absent', () => {
    expect(marketplacePlumbbob(makeTempDir())).toEqual([])
  })

  it('returns [] when the file is malformed JSON', () => {
    const home = makeTempDir()
    const dir = join(home, '.claude', 'plugins')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'installed_plugins.json'), '{not json')
    expect(marketplacePlumbbob(home)).toEqual([])
  })
})
