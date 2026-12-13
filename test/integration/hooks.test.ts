import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanupFixtures, makeFixtureRepo, runCli, writeSidecar } from '../helpers/fixture-repo.ts'
import { postEdit, preBashCommit } from '../helpers/run-hook.ts'

afterAll(cleanupFixtures)

function makeExecutable(dir: string, rel: string, script: string): void {
  const path = join(dir, rel)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, script)
  chmodSync(path, 0o755)
}

// PlumbBob has no muzzle, no seam-guard, and no bash-guard — D1 (lean-cli)/
// D13 (no-edit-guards). The only edit-time hook is the PostToolUse light
// feedback: it never blocks and exists solely to give the model the diagnostics
// it cannot otherwise see — D25 (light-then-heavy).
describe('post-edit light feedback — D25 (light-then-heavy), the only edit-time hook', () => {
  it('no-ops (exit 0, no context) when the tools are absent', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Lint'])
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('reports file-scoped failures via additionalContext, still exits 0', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Lint'])
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    makeExecutable(dir, 'node_modules/.bin/oxlint', '#!/bin/sh\necho "a.ts:1 no-explicit-any" >&2\nexit 1\n')
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('additionalContext')
    expect(result.stdout).toContain('no-explicit-any')
  })

  it('stays silent when the file-scoped check passes', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Lint'])
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    makeExecutable(dir, 'node_modules/.bin/oxlint', '#!/bin/sh\nexit 0\n')
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('no-ops when there is no active build (STATE absent / empty)', () => {
    const dir = makeFixtureRepo() // note: no `start`, so find_root finds no non-empty STATE and fails
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('no-ops for a non-source file extension', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Lint'])
    const result = postEdit(dir, { rel: 'notes.md' })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('no-ops when the edited path no longer exists', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Lint'])
    const result = postEdit(dir, { rel: 'src/ghost.ts' }) // never created
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })
})

// The git-commit ask-hook — D66 (oob-commits-surfaced): a raw `git commit` mid-step
// becomes a permission *question*, never a wall. checkpoint owns the landing; this
// only nudges the human to route through it. Always exits 0, never `deny`s —
// D13 (no-edit-guards) stays intact.
describe('git-commit ask-hook — D66 (oob-commits-surfaced), checkpoint owns the landing', () => {
  // Put a step in flight: `start` mints the STATE cursor + build folder, then
  // a STEP file (what `build <n>` would write) is the "in flight" signal the hook reads.
  function withStepInFlight(): string {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Latch'])
    writeSidecar(dir, 'STEP', '4\n')
    return dir
  }

  it('asks (never denies) on a git commit while a step is in flight', () => {
    const result = preBashCommit(withStepInFlight(), 'git commit -m "wip"')
    expect(result.status).toBe(0)
    const out = JSON.parse(result.stdout) as {
      hookSpecificOutput: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string }
    }
    expect(out.hookSpecificOutput.hookEventName).toBe('PreToolUse')
    expect(out.hookSpecificOutput.permissionDecision).toBe('ask')
    expect(out.hookSpecificOutput.permissionDecision).not.toBe('deny')
    expect(out.hookSpecificOutput.permissionDecisionReason).toContain('checkpoint owns the landing')
  })

  it('asks on a git commit carrying global options before the subcommand', () => {
    const result = preBashCommit(withStepInFlight(), 'git -C sub -c user.name=x commit --amend')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('"permissionDecision": "ask"')
  })

  it('stays silent for a non-commit git command while a step is in flight', () => {
    const result = preBashCommit(withStepInFlight(), 'git status --short')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('does not fire on a git command that merely mentions commit in an option value', () => {
    const result = preBashCommit(withStepInFlight(), 'git log --grep=commit --oneline')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('stays silent when the active build has no step in flight (no STEP)', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Latch']) // cursor + folder, but no STEP written
    const result = preBashCommit(dir, 'git commit -m "wip"')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('no-ops in a repo with no active session (no STATE sentinel)', () => {
    const dir = makeFixtureRepo() // no `start`, so find_root finds no session
    const result = preBashCommit(dir, 'git commit -m "wip"')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('stays silent when "git commit" is prose inside a quoted string, not an invocation', () => {
    const dir = withStepInFlight()
    for (const cmd of [
      'grep -rn "git commit" src/',
      "echo 'never route around it with a raw git commit -m wip'",
      'rg "plumbbob checkpoint|git commit -am" docs/',
    ]) {
      const result = preBashCommit(dir, cmd)
      expect(result.status).toBe(0)
      expect(result.stdout.trim()).toBe('')
    }
  })

  it('stays silent when "git commit" appears only in a heredoc body', () => {
    const cmd = ["plumbbob checkpoint --body <<'BODY'", 'self-review: no raw git commit -m was used.', 'BODY'].join(
      '\n',
    )
    const result = preBashCommit(withStepInFlight(), cmd)
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('still asks on a real commit whose message rides a heredoc', () => {
    const cmd = ['git commit -F- <<MSG', 'wip: landing by hand', 'MSG'].join('\n')
    const result = preBashCommit(withStepInFlight(), cmd)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('"permissionDecision": "ask"')
  })

  it('still asks on a commit whose -m message is quoted prose', () => {
    const result = preBashCommit(withStepInFlight(), 'git commit -m "docs: mention git commit etiquette"')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('"permissionDecision": "ask"')
  })

  it('guards a --local session too (STEP at the top of .state/, no activeBuild cursor)', () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Latch', '--local'])
    writeSidecar(dir, 'STEP', '2\n')
    const result = preBashCommit(dir, 'git commit -m "wip"')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('"permissionDecision": "ask"')
  })
})

// Both layouts, written by hand so the CLI's own layout can move without touching
// these: the new `.plumbbob/.state/` home and the old flat `.plumbbob/` one. The
// hooks read the new home first and fall back to the old.
describe('hooks read the session from either layout, C6 (hooks-never-wedge)', () => {
  const ASK = '"permissionDecision": "ask"'
  const slug = '2026-12-12-demo'

  function bareRepo(files: Record<string, string>): string {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pb-hook-layout-')))
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true })
      writeFileSync(join(dir, rel), content)
    }
    return dir
  }

  function lintFails(dir: string): void {
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    makeExecutable(dir, 'node_modules/.bin/oxlint', '#!/bin/sh\necho "a.ts:1 no-explicit-any" >&2\nexit 1\n')
  }

  const layouts: Record<string, Record<string, string>> = {
    'new tracked, mid-step': { '.plumbbob/.state/STATE': `${slug}\n`, [`.plumbbob/.state/builds/${slug}/STEP`]: '3\n' },
    'old tracked, mid-step': { '.plumbbob/STATE': `${slug}\n`, [`.plumbbob/builds/${slug}/STEP`]: '3\n' },
    'new STATE with an old build STEP': { '.plumbbob/.state/STATE': `${slug}\n`, [`.plumbbob/builds/${slug}/STEP`]: '3\n' },
    'old STATE with a new build STEP': { '.plumbbob/STATE': `${slug}\n`, [`.plumbbob/.state/builds/${slug}/STEP`]: '3\n' },
    'new local, mid-step': { '.plumbbob/.state/STATE': '', '.plumbbob/.state/STEP': '2\n' },
    'old local, mid-step': { '.plumbbob/STATE': '', '.plumbbob/STEP': '2\n' },
    'new local with an old flat STEP': { '.plumbbob/.state/STATE': '', '.plumbbob/STEP': '2\n' },
  }

  for (const [name, files] of Object.entries(layouts)) {
    it(`the commit hook asks for ${name}`, () => {
      const result = preBashCommit(bareRepo(files), 'git commit -m "wip"')
      expect(result.status).toBe(0)
      expect(result.stdout).toContain(ASK)
    })
  }

  it('the commit hook stays silent for a new-layout session with no STEP', () => {
    const dir = bareRepo({ '.plumbbob/.state/STATE': `${slug}\n` })
    const result = preBashCommit(dir, 'git commit -m "wip"')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('the commit hook ignores a STEP that belongs to another build', () => {
    const dir = bareRepo({ '.plumbbob/.state/STATE': `${slug}\n`, '.plumbbob/.state/builds/other/STEP': '1\n' })
    const result = preBashCommit(dir, 'git commit -m "wip"')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('both hooks are silent and exit 0 with no session at all', () => {
    const dir = bareRepo({ '.plumbbob/builds/x/STEP': '1\n' })
    lintFails(dir)
    const commit = preBashCommit(dir, 'git commit -m "wip"')
    expect(commit.status).toBe(0)
    expect(commit.stdout.trim()).toBe('')
    const edit = postEdit(dir, { rel: 'src/a.ts' })
    expect(edit.status).toBe(0)
    expect(edit.stdout.trim()).toBe('')
  })

  it('post-edit fires for a new-layout tracked session', () => {
    const dir = bareRepo({ '.plumbbob/.state/STATE': `${slug}\n` })
    lintFails(dir)
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('no-explicit-any')
  })

  it('post-edit fires for an old-layout tracked session', () => {
    const dir = bareRepo({ '.plumbbob/STATE': `${slug}\n` })
    lintFails(dir)
    const result = postEdit(dir, { rel: 'src/a.ts' })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('no-explicit-any')
  })

  it('post-edit stays silent for a local session in either layout (empty STATE)', () => {
    for (const state of ['.plumbbob/.state/STATE', '.plumbbob/STATE']) {
      const dir = bareRepo({ [state]: '' })
      lintFails(dir)
      const result = postEdit(dir, { rel: 'src/a.ts' })
      expect(result.status).toBe(0)
      expect(result.stdout.trim()).toBe('')
    }
  })
})

describe('hooks under PLUMBBOB_STATE_DIR, C6 (hooks-never-wedge)', () => {
  const ASK = '"permissionDecision": "ask"'

  /** A git repo with no sidecar of its own, and a state dir beside it holding the given files. */
  function movedRepo(files: Record<string, string>): { readonly dir: string; readonly state: string } {
    const dir = realpathSync(makeFixtureRepo())
    const state = realpathSync(mkdtempSync(join(tmpdir(), 'pb-hook-state-')))
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(dirname(join(state, rel)), { recursive: true })
      writeFileSync(join(state, rel), content)
    }
    return { dir, state }
  }

  it('the commit hook finds a local step in flight in an absolute state dir', () => {
    const { dir, state } = movedRepo({ '.state/STATE': '', '.state/STEP': '1\n' })
    const result = preBashCommit(dir, 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: state })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(ASK)
  })

  it('the commit hook reads a relative state dir from the repo root, from a folder below it', () => {
    const { dir, state } = movedRepo({ '.state/STATE': '', '.state/STEP': '1\n' })
    mkdirSync(join(dir, 'src'), { recursive: true })
    const relativeState = `../${state.split('/').pop() ?? ''}`
    const result = preBashCommit(join(dir, 'src'), 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: relativeState })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(ASK)
  })

  it('the commit hook stays silent under a moved root with no step in flight, and ignores the tree\'s own sidecar', () => {
    const { dir, state } = movedRepo({ '.state/STATE': '' })
    mkdirSync(join(dir, '.plumbbob', '.state'), { recursive: true })
    writeFileSync(join(dir, '.plumbbob', '.state', 'STATE'), '')
    writeFileSync(join(dir, '.plumbbob', '.state', 'STEP'), '1\n')
    const result = preBashCommit(dir, 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: state })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('both hooks find no session when the variable points inside the work tree', () => {
    const dir = realpathSync(makeFixtureRepo())
    mkdirSync(join(dir, 'state', '.state'), { recursive: true })
    writeFileSync(join(dir, 'state', '.state', 'STATE'), 'b\n')
    mkdirSync(join(dir, 'state', '.state', 'builds', 'b'), { recursive: true })
    writeFileSync(join(dir, 'state', '.state', 'builds', 'b', 'STEP'), '1\n')
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    makeExecutable(dir, 'node_modules/.bin/oxlint', '#!/bin/sh\necho "a.ts:1 no-explicit-any" >&2\nexit 1\n')
    for (const value of ['state', join(dir, 'state')]) {
      const commit = preBashCommit(dir, 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: value })
      expect(commit.status).toBe(0)
      expect(commit.stdout.trim()).toBe('')
      const edit = postEdit(dir, { rel: 'src/a.ts' }, { PLUMBBOB_STATE_DIR: value })
      expect(edit.status).toBe(0)
      expect(edit.stdout.trim()).toBe('')
    }
  })

  it('both hooks are silent and exit 0 outside a git repo, or with a state dir that is not there', () => {
    const bare = realpathSync(mkdtempSync(join(tmpdir(), 'pb-hook-nogit-')))
    const missing = join(bare, 'nowhere')
    for (const cwd of [bare, realpathSync(makeFixtureRepo())]) {
      const commit = preBashCommit(cwd, 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: missing })
      expect(commit.status).toBe(0)
      expect(commit.stdout.trim()).toBe('')
      const edit = postEdit(cwd, { rel: 'src/a.ts' }, { PLUMBBOB_STATE_DIR: missing })
      expect(edit.status).toBe(0)
      expect(edit.stdout.trim()).toBe('')
    }
  })

  it('post-edit stays silent for the local session a moved root always holds (empty STATE)', () => {
    const { dir, state } = movedRepo({ '.state/STATE': '' })
    makeExecutable(dir, 'src/a.ts', 'export const a = 1\n')
    makeExecutable(dir, 'node_modules/.bin/oxlint', '#!/bin/sh\necho "a.ts:1 no-explicit-any" >&2\nexit 1\n')
    const result = postEdit(dir, { rel: 'src/a.ts' }, { PLUMBBOB_STATE_DIR: state })
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe('')
  })

  it('a session the source CLI opened under the variable is the one the commit hook guards', () => {
    const dir = realpathSync(makeFixtureRepo())
    const state = join(realpathSync(mkdtempSync(join(tmpdir(), 'pb-hook-state-'))), 'state')
    expect(runCli(dir, ['start', 'Moved hook'], { PLUMBBOB_STATE_DIR: state }).status).toBe(0)
    writeFileSync(join(state, '.state', 'STEP'), '1\n')
    expect(preBashCommit(dir, 'git commit -m "wip"', { PLUMBBOB_STATE_DIR: state }).stdout).toContain(ASK)
    expect(preBashCommit(dir, 'git commit -m "wip"').stdout.trim()).toBe('')
  })
})
