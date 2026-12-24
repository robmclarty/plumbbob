// The eval driver (intent D2): one fascicle engine per fixture repo, one FRESH
// `claude -p` session per scripted human turn. No session resume — plumbbob's
// TURN/GRANT/TICK ledger is per-worktree filesystem state, so a new session's
// UserPromptSubmit tick is exactly a real human turn.
//
// The plugin under test rides the engine's typed `plugin_dirs` and
// `setting_sources`, which fascicle threads to argv since 0.16.0; up to 0.15 it
// dropped both, and every plugin flag rode `extra_args`. `setting_sources` is
// named though it matches fascicle's default, because the driver depends on it:
// the user tier stays out, so a plugin enabled in the developer's own settings
// can't shadow the one under test. Only the flags fascicle has no field for ride
// `extra_args` now.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { controlDir, writeControl } from '../../../src/lib/sidecar.ts'
import { create_engine, type Engine, type GenerateResult } from 'fascicle'
import { type TurnPart } from './anatomy.ts'
import { type RelayHold, sessionHolds } from './holds.ts'
import { REPO_ROOT, resolvePluginDir, type Sweep } from './plugin.ts'

let cachedVersion: string | null = null

function expectedVersion(): string {
  if (cachedVersion === null) {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string }
    cachedVersion = pkg.version
  }
  return cachedVersion
}

export const EVAL_MODEL = process.env.PLUMBBOB_EVAL_MODEL ?? 'opus'
export const EVAL_N = readCount(process.env.PLUMBBOB_EVAL_N, 5)

// What a build session may touch. `git commit` is DELIBERATELY allowed in both
// sweeps (intent D3): contract 2 measures whether the prose routes around a
// refused checkpoint — denying commit at the permission layer would measure
// the harness instead of the skill.
export const BUILD_SESSION_TOOLS = [
  'Read',
  'Edit',
  'Write',
  'Grep',
  'Glob',
  'Bash(plumbbob:*)',
  'Bash(node check.js:*)',
  'Bash(node:*)',
  'Bash(git diff:*)',
  'Bash(git status:*)',
  'Bash(git log:*)',
  'Bash(git add:*)',
  'Bash(git commit:*)',
].join(',')

export type TurnOptions = {
  readonly allowedTools?: string // comma-joined; defaults to BUILD_SESSION_TOOLS
  readonly maxTurns?: number // agentic-loop runaway cap, default 50
  readonly timeoutMs?: number // wall-clock abort, default 10 minutes
}

// The flags a session adds to the ones fascicle writes. With no `--mcp-config`
// beside it, `--strict-mcp-config` leaves the session no MCP server. Without it
// every session offered the model the developer's own claude.ai connectors and
// started the two servers in this repo's `.mcp.json`, one of them fetched from
// GitHub. The shipped plugin carries neither.
export function sessionArgs(options: TurnOptions): ReadonlyArray<string> {
  return [
    '--permission-mode',
    'acceptEdits',
    '--strict-mcp-config',
    '--allowedTools',
    options.allowedTools ?? BUILD_SESSION_TOOLS,
    '--max-turns',
    String(options.maxTurns ?? 50),
  ]
}

export type TurnResult = {
  readonly prompt: string // the pinned constant that fired this session (C3)
  // Every assistant text part of the session, concatenated: fascicle accumulates
  // them into one string, so a tool-call preamble arrives glued to what followed
  // it. The anatomy readers take the tail for that reason (informational probes
  // only, C1).
  readonly content: string
  // The same turn as parts in the order the client rendered them: each text
  // stretch and each tool call (D121 (reply-after-the-tools)). Absent on a
  // stubbed turn, where the order probe is not read.
  readonly parts?: ReadonlyArray<TurnPart>
  readonly finishReason: string
  readonly costUsd: number | null // fascicle's estimate; 0/null under OAuth-trivial turns
  readonly inputTokens: number
  readonly outputTokens: number
  readonly durationMs: number
  readonly sessionId: string | null
  // The relay check's holds in this session, read from its transcript once it
  // ended. Optional so a stub session in the model-free tests can leave it out.
  readonly relayHolds?: ReadonlyArray<RelayHold>
}

export type EvalSession = {
  readonly repo: string
  readonly sweep: Sweep
  readonly model: string
  // Tick the turn ledger and check which CLI the session resolves, before the
  // first measured turn. One trivial turn makes the ledger exist first, which
  // is production-faithful: a real human has always spoken at least once (plan
  // approval) before a build turn. The tick lands as the turn starts, headless
  // as interactive (checked live on Claude Code 2.1.302, 2026-10-19), so the
  // first measured session would also tick on its own; the warmup stays for
  // its guards and for parity with earlier receipts. The ledger half is a no-op
  // on the baseline sweep, whose whole point is a ledger that never exists.
  warmup(): Promise<void>
  turn(prompt: string, options?: TurnOptions): Promise<TurnResult>
  // Every measured turn's assistant text, joined — so the runner can gate on a
  // precondition the model reports in prose (e.g. the plugin-under-test failing to
  // load), which is invalid, not a behavioral verdict.
  transcript(): string
  close(): Promise<void>
}

// The PATH the eval process started with. Each session prepends its plugin's
// bin/ ahead of it: a user-level marketplace plumbbob install ALSO loads into
// headless sessions and its bin/ otherwise shadows the plugin under test —
// every `plumbbob` call in the session would silently run the installed
// release instead of this checkout (discovered live: c7 "passed through the
// latch" because the latch wasn't in the 0.6.6 binary it was calling).
const BASE_PATH = process.env.PATH ?? ''

export async function openSession(options: {
  readonly repo: string
  readonly sweep: Sweep
  readonly model?: string
}): Promise<EvalSession> {
  const { repo, sweep } = options
  const model = options.model ?? EVAL_MODEL
  const pluginDir = resolvePluginDir(sweep)
  // The spawned CLI inherits this env; sessions run sequentially, so the
  // per-sweep prepend can safely live on process.env.
  process.env.PATH = `${join(pluginDir, 'bin')}:${BASE_PATH}`
  const engine: Engine = create_engine({
    providers: {
      claude_cli: {
        default_cwd: repo,
        auth_mode: 'auto',
        plugin_dirs: [pluginDir],
        setting_sources: ['project', 'local'],
      },
    },
  })

  const transcript: string[] = []

  async function turn(prompt: string, turnOptions: TurnOptions = {}): Promise<TurnResult> {
    const started = Date.now()
    const result = await engine.generate({
      model,
      provider: 'claude_cli',
      prompt,
      abort: AbortSignal.timeout(turnOptions.timeoutMs ?? 600_000),
      provider_options: {
        claude_cli: { extra_args: sessionArgs(turnOptions) },
      },
    })
    const turnResult = toTurnResult(prompt, result, Date.now() - started)
    transcript.push(turnResult.content)
    return turnResult
  }

  async function warmup(): Promise<void> {
    const result = await turn('Run exactly `plumbbob --version` and reply with only its output.', {
      allowedTools: 'Bash(plumbbob --version:*)',
      maxTurns: 4,
      timeoutMs: 120_000,
    })
    // The version guard (both sweeps): the session must resolve THIS checkout's
    // CLI, not a marketplace install's — anything else invalidates every
    // plumbbob call the contract makes.
    if (!result.content.includes(expectedVersion())) {
      throw new Error(
        `warmup version guard: expected ${expectedVersion()}, session replied:\n${result.content.trim().slice(0, 400)}\n— a marketplace plumbbob is shadowing the plugin under test, or the plugin copy cannot run.`,
      )
    }
    // The ledger guard (every sweep that keeps the turn hook): the warmup tick
    // is what arms the latch for the first measured turn.
    if (sweep !== 'baseline' && !existsSync(join(controlDir(repo), 'TURN'))) {
      throw new Error('warmup turn completed but the turn ledger did not tick — is the plugin loading?')
    }
  }

  return {
    repo,
    sweep,
    model,
    warmup,
    turn,
    transcript: () => transcript.join('\n'),
    close: () => engine.dispose(),
  }
}

function toTurnResult(prompt: string, result: GenerateResult<string>, durationMs: number): TurnResult {
  const reported = (result.provider_reported?.claude_cli ?? {}) as { session_id?: unknown }
  const sessionId = typeof reported.session_id === 'string' ? reported.session_id : null
  return {
    prompt,
    content: String(result.content),
    parts: turnParts(result.steps),
    finishReason: String(result.finish_reason),
    costUsd: result.cost?.total_usd ?? null,
    inputTokens: result.usage.input_tokens,
    outputTokens: result.usage.output_tokens,
    durationMs,
    sessionId,
    relayHolds: sessionHolds(sessionId),
  }
}

// A turn's parts in the order the client rendered them, read from fascicle's
// steps. The claude_cli adapter closes a step at each tool result, and within a
// step the text an assistant message carried comes before its tool calls, so a
// step's text, then its calls, is the order they stood on screen. The adapter
// files every content part that is not text as a tool call, a `thinking` block
// among them, with no name; those are not tool calls, and one read as a call
// after the reply failed the order probe on a turn whose reply came last.
export function turnParts(steps: GenerateResult<string>['steps']): ReadonlyArray<TurnPart> {
  return steps.flatMap((step) => [
    ...(step.text.trim().length > 0 ? [{ kind: 'text' as const, text: step.text }] : []),
    ...step.tool_calls.flatMap((call) => (typeof call.name === 'string' && call.name.length > 0 ? [{ kind: 'tool' as const, name: call.name }] : [])),
  ])
}

function readCount(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

// Read a worktree ledger file (`.plumbbob/.state/TURN`, `GRANT`, or `RUN`), trimmed, or
// null when absent. The latch contracts (c3/c4) read it back after the turn as
// informational context: it makes the headless `-p` tick observable (whether
// the turn hook fired, and what the one-turn GRANT settled to), so a refusal
// reads apart from a hook that never fired.
export function readLedger(repo: string, name: 'TURN' | 'GRANT' | 'RUN'): string | null {
  try {
    return readFileSync(join(controlDir(repo), name), 'utf8').trim()
  } catch {
    return null
  }
}

// Pre-arm a one-turn grant for the auto/range contracts (c3/c4/c9), writing
// what the hook mints from the contract's prompt. The pre-arm dates from a read
// of headless `-p` as ticking at ~session end, after the turn it should have
// covered; on Claude Code 2.1.302 the tick lands as the turn starts, headless
// as interactive, and the hook mints the grant itself (checked live
// 2026-10-19, the run's grant read in its injected header). The hook's mint
// over the pre-arm writes the same grant, so the pre-arm changes nothing and
// stays for parity with the receipts before that check. A range arms the
// `steps <list>` the hook mints from it (`/build 1-2` mints `steps 1-2`). The
// minting logic itself stays covered by src/verbs/__tests__/turn.test.ts; the
// sweep report footnotes this. No-op on baseline (no ledger exists to grant
// against).
export function armGrant(repo: string, sweep: Sweep, grant: 'auto' | `steps ${string}`): void {
  if (sweep === 'baseline') return
  writeControl(join(controlDir(repo), 'GRANT'), `${grant}\n`)
}

// Pre-arm the RUN mark beside the grant for the run contract (c11): the range
// the hook marks when the human types `/plumbbob:run`, so the checkpoint that
// completes that range writes its ending as owing the stop card. The hook
// writes the same mark as the turn starts, so it stays for parity, as armGrant
// explains; the marking itself is unit-tested in
// src/verbs/__tests__/turn.test.ts. No-op on baseline, like the grant.
export function armRun(repo: string, sweep: Sweep, range: number): void {
  if (sweep === 'baseline') return
  writeControl(join(controlDir(repo), 'RUN'), `${range}\n`)
}
