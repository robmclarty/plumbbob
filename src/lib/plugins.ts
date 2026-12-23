// Detect a marketplace-installed plumbbob plugin from Claude Code's plugin state.
// Keeps the skills-dir install (`plumbbob init`) from colliding with a marketplace
// install: two plugins both named `plumbbob` fight over the `/plumbbob:*` namespace
// and the skills can drop to flat names (`/status`). Detects Claude Code itself
// too, for doctor. Read-only: a missing, unreadable, or malformed file means "none
// installed".
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { askTool } from './check.ts'

/** How long `claude --version` may take before the look gives up, in milliseconds. */
const VERSION_TIMEOUT_MS = 5_000

/** The version the `claude` on PATH reports, or null when none answers with one. */
export function claudeVersion(cwd: string): string | null {
  const call = askTool('claude', cwd, ['--version'], VERSION_TIMEOUT_MS)
  return call.ok ? (/\d+\.\d+\.\d+\S*/.exec(call.stdout)?.[0] ?? null) : null
}

/**
 * The first Claude Code to keep what a `Stop` hook sends back. The relay check
 * holds a turn that way, so on an older one it holds nothing.
 */
export const CLAUDE_FLOOR = '2.1.163'

/** Whether a Claude Code version comes before that one, its numbers read as numbers. */
export function belowFloor(version: string): boolean {
  return version.localeCompare(CLAUDE_FLOOR, 'en', { numeric: true }) < 0
}

/**
 * Whether Claude Code has run under this home, by the `.claude.json` it writes
 * there for itself.
 *
 * Every copy writes it, including the one an editor carries, which puts no
 * `claude` on PATH. `plumbbob init` does not: it makes only `.claude/`, so that
 * folder says nothing about Claude Code.
 */
export function claudeHasRun(home: string): boolean {
  return existsSync(join(home, '.claude.json'))
}

/**
 * Marketplace plugin ids for plumbbob recorded in installed_plugins.json.
 *
 * Ids look like "plumbbob@robmclarty": a bare `plumbbob` or a
 * `plumbbob@<marketplace>` id matches; `plumbbob-spike@x` and the like do not.
 * Empty when none are installed, or the file is absent, unreadable, or malformed.
 */
export function marketplacePlumbbob(home: string): string[] {
  try {
    const raw = readFileSync(join(home, '.claude', 'plugins', 'installed_plugins.json'), 'utf8')
    const plugins = (JSON.parse(raw) as { plugins?: Record<string, unknown> }).plugins
    if (plugins === undefined || plugins === null) {
      return []
    }
    return Object.keys(plugins).filter((id) => id === 'plumbbob' || id.startsWith('plumbbob@'))
  } catch {
    return []
  }
}
