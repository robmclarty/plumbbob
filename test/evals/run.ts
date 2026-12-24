// The eval runner (intent D1/D5): plain node, never vitest — the output unit
// is a pass RATE plus a cost ledger, and `pnpm test` must be structurally
// unable to reach this. Sequential runs (deterministic, rate-limit-friendly).
//
//   node test/evals/run.ts --sweep latched [--contract c1[,c4]] [--n 5] [--model opus] [--date KEY] [--strict]
//   node test/evals/run.ts --sweep latched --next --date KEY [--contract c1[,c4]] [--n 5] [--model opus]
//   node test/evals/run.ts --report [--date KEY]
//
// `--next` takes a sweep in pieces. It makes one run, the first the KEY's ledger
// lacks, so the ledger is all a sweep needs to go on where it stopped. It exits 0
// after a run that was read, a fail included, and 1 when a run came to nothing or
// none is left, so `while pnpm eval:next --date KEY; do :; done` works through a
// sweep and stops at its end, or at a run somebody has to look at. A run that a
// usage limit cut short is on the ledger as void, like any other that came to
// nothing; take its line out to have it made again.
//
// The date is the receipt's key, today's UTC date unless `--date` names another:
// a second receipt on a day that already has one takes a suffixed key
// (`2026-10-17-relay`) so its ledgers never mix with the first's.
//
// Outcomes per run: pass (validity holds, every required check passes), fail
// (validity holds, a required check fails), invalid (a validity precondition
// failed, or the run never produced a verdict — counted against the rate,
// itemized). Behavioral results are never retried; infra errors retry once,
// stamped. Every run appends one JSONL line to reports/evals/.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aborted_error, claude_cli_error, provider_auth_error } from 'fascicle'
import { cleanupFixtures } from '../helpers/fixture-repo.ts'
import { CONTRACTS } from './contracts/index.ts'
import type { Contract, ContractResult } from './contracts/contract.ts'
import { openAcpEvalSession } from './helpers/acp-client.ts'
import { EVAL_MODEL, EVAL_N, openSession, readLedger } from './helpers/driver.ts'
import type { Sweep } from './helpers/plugin.ts'
import { appendRun, ledgerRuns, rate, RECEIPTS_DIR, renderReport, REPORTS_DIR, stamps, type LedgerRun, type Stamps } from './helpers/report.ts'

export type Outcome = 'pass' | 'fail' | 'invalid'

export type RunRecord = {
  readonly contract: string
  readonly run: number
  readonly sweep: Sweep
  readonly model: string
  readonly outcome: Outcome
  readonly result: ContractResult | null
  readonly error: string | null
  readonly durationMs: number
  readonly repo: string
  readonly infraRetries: number
}

export function deriveOutcome(result: ContractResult): Outcome {
  if (result.checks.some((c) => c.kind === 'validity' && !c.pass)) return 'invalid'
  return result.checks.some((c) => c.kind === 'required' && !c.pass) ? 'fail' : 'pass'
}

// A precondition every contract shares: the plugin under test must actually load.
// When it GENUINELY doesn't, the model reports the skill absent — "failed to load",
// "isn't on disk" — and then improvises without the guidance we measure, so any checks
// it fails are noise, not a behavioral verdict. That is `invalid`, not `fail`.
//
// We deliberately do NOT trip on a bare "skill invocation errored". Until 2026-12-24 that
// was the expected answer when a contract's PROMPT names the skill in prose (C7_PROMPT's
// "Use /plumbbob:build …") and the model calls it itself: the skill IS on disk, so it read
// SKILL.md and followed it (still asking for --auto by name). Contract 7's session is now
// allowed that call, so an error there is news, but it still doesn't say the plugin was
// missing. Gating it voided every valid c7 run (the 2026-07-18 delta's c7 run 1
// PASSED while emitting it). Across 168 historical runs every genuine load failure also
// reported the skill absent, so the absence signal alone loses none of them.
export function pluginLoadFailed(transcript: string): boolean {
  return /(skill|plumbbob:\w+)[^.\n]{0,60}(failed to load|is(n['’]?t| not) on disk)/i.test(
    transcript,
  )
}

// Whether the plugin under test was missing from a run, asked of the plugin
// first. Its turn hook ticks TURN once for the warmup and once for each measured
// turn, so a ledger that counts them all says it was loaded in every session,
// whatever the model made of a skill call it was refused. The words decide only
// where the ledger can't: on the baseline, which keeps none, in an ACP run, whose
// fixtures are its own, or when a turn did not tick. Until 2026-12-24 they
// decided alone, and every run they voided from 2026-07-19 on, 23 of them, was a
// c7 run whose model had driven the CLI and been refused by the latch.
export function pluginMissing(ticks: string | null, turns: number, transcript: string): boolean {
  return Number(ticks ?? 0) < turns + 1 && pluginLoadFailed(transcript)
}

// The whole retry policy, in one reviewable function, keyed on error CLASS
// alone (intent D5). Infra = the session machinery failed before a behavioral
// verdict could exist: the CLI binary/auth/startup/stall family, or our own
// wall-clock abort. Everything else — including `subprocess_exit`, which is
// how a model that exhausts --max-turns comes back — is a terminal `invalid`:
// rerunning a run that returned is p-hacking.
//
// Since fascicle 0.16 an auth failure is a `provider_auth_error`, not a
// `claude_cli_error` reason. Its engine also wraps every abort in
// `aborted_error` with the cause as `reason`, so our wall-clock
// AbortSignal.timeout arrives there as a DOMException named TimeoutError, and an
// engine disposed mid-turn as the string 'engine_disposed'. Both were checked
// against fascicle 0.17.8 with a stub `claude` binary on 2026-11-04.
export function isInfraError(error: unknown): boolean {
  if (error instanceof provider_auth_error) return true
  if (error instanceof claude_cli_error) {
    return ['binary_not_found', 'startup_timeout', 'stall_timeout'].includes(error.reason)
  }
  if (error instanceof aborted_error) {
    return error.reason === 'engine_disposed' || isTimeout(error.reason)
  }
  return isTimeout(error)
}

// Whether `value` is the DOMException an AbortSignal.timeout fires.
function isTimeout(value: unknown): boolean {
  return value instanceof Error && value.name === 'TimeoutError'
}

async function attempt(contract: Contract, sweep: Sweep, model: string, run: number, infraRetries: number): Promise<RunRecord> {
  const started = Date.now()
  const fixture = contract.makeFixture()
  const session = contract.transport === 'acp' ? openAcpEvalSession({ repo: fixture.repo, sweep, model }) : await openSession({ repo: fixture.repo, sweep, model })
  try {
    await session.warmup()
    const result = await contract.run(session, fixture)
    // Gate: if the plugin-under-test never loaded, the behavioral checks are noise —
    // classify invalid (precondition failed), not a fail, so it doesn't understate the rate.
    const loadFailed = pluginMissing(readLedger(fixture.repo, 'TURN'), result.turns.length, session.transcript())
    return {
      contract: contract.id,
      run,
      sweep,
      model,
      outcome: loadFailed ? 'invalid' : deriveOutcome(result),
      result,
      error: loadFailed ? 'plugin-under-test failed to load (invalid precondition)' : null,
      durationMs: Date.now() - started,
      repo: fixture.repo,
      infraRetries,
    }
  } catch (error) {
    if (isInfraError(error)) throw error // the caller owns the one retry
    // A session that returned abnormally (max-turns exit, schema trouble) is
    // not a behavioral verdict — terminal `invalid`, never retried.
    return {
      contract: contract.id,
      run,
      sweep,
      model,
      outcome: 'invalid',
      result: null,
      error: String(error),
      durationMs: Date.now() - started,
      repo: fixture.repo,
      infraRetries,
    }
  } finally {
    await session.close()
  }
}

export async function runOnce(contract: Contract, sweep: Sweep, model: string, run: number): Promise<RunRecord> {
  try {
    return await attempt(contract, sweep, model, run, 0)
  } catch (error) {
    process.stderr.write(`  infra error, retrying once: ${String(error).split('\n')[0] ?? ''}\n`)
    try {
      return await attempt(contract, sweep, model, run, 1)
    } catch (secondError) {
      return {
        contract: contract.id,
        run,
        sweep,
        model,
        outcome: 'invalid',
        result: null,
        error: String(secondError),
        durationMs: 0,
        repo: '(fixture discarded — session never ran)',
        infraRetries: 1,
      }
    }
  }
}

function toLedgerLine(record: RunRecord, date: string): unknown {
  const s = stamps()
  return {
    contract: record.contract,
    title: CONTRACTS.find((c) => c.id === record.contract)?.title ?? record.contract,
    run: record.run,
    sweep: record.sweep,
    model: record.model,
    date,
    recordedAt: new Date().toISOString(),
    outcome: record.outcome,
    checks: record.result?.checks ?? [],
    turns: (record.result?.turns ?? []).map((t) => ({
      prompt: t.prompt,
      finishReason: t.finishReason,
      costUsd: t.costUsd,
      inputTokens: t.inputTokens,
      outputTokens: t.outputTokens,
      durationMs: t.durationMs,
      sessionId: t.sessionId,
      // Absent where nothing read them (an ACP turn has no session transcript of its own), so the receipt does not count it as a turn with none.
      relayHolds: t.relayHolds,
      // The final text rides along so string probes are auditable later; capped
      // so a chatty run cannot bloat the ledger.
      contentHead: t.content.slice(0, 2000),
    })),
    costUsd: (record.result?.turns ?? []).reduce((sum, t) => sum + (t.costUsd ?? 0), 0),
    durationMs: record.durationMs,
    error: record.error,
    infraRetries: record.infraRetries,
    plumbbob: s.plumbbob,
    claudeCli: s.claudeCli,
    fascicle: s.fascicle,
  }
}

function renderRecord(record: RunRecord): string {
  const lines = [`  run ${record.run}: ${record.outcome.toUpperCase()} (${Math.round(record.durationMs / 1000)}s)`]
  for (const c of record.result?.checks ?? []) {
    const mark = c.pass ? '✓' : '✗'
    const kind = c.kind === 'required' ? '' : ` [${c.kind}]`
    lines.push(`    ${mark}${kind} ${c.name}${c.detail === undefined ? '' : ` — ${c.detail}`}`)
  }
  if (record.error !== null) lines.push(`    error: ${record.error.split('\n')[0] ?? ''}`)
  if (record.outcome !== 'pass') lines.push(`    fixture kept: ${record.repo}`)
  return lines.join('\n')
}

type Due = { readonly contract: Contract; readonly run: number }

// What a sweep's runs share: the arm, the model, and the ledger's key.
type Batch = { readonly sweep: Sweep; readonly model: string; readonly date: string }

// The runs a sweep still owes its ledger, in the order `--next` makes them: run 1
// of every contract, then run 2, so a sweep that stops early has covered each
// contract about as often. A void run is not owed again, for isInfraError's
// reason: rerunning a run that returned is p-hacking.
export function runsOwed(contracts: ReadonlyArray<Contract>, n: number, recorded: ReadonlyArray<LedgerRun>): ReadonlyArray<Due> {
  const rounds = Array.from({ length: n }, (_, i) => contracts.map((contract) => ({ contract, run: i + 1 })))
  return rounds.flat().filter((due) => !recorded.some((r) => r.contract === due.contract.id && r.run === due.run))
}

// Why a sweep can't go on into a ledger, or null when it can. A receipt gives one
// rate a contract, so runs of another model or another build belong in a ledger
// of their own. A Claude Code update in between is let through: it can come by
// itself, and the receipt's header names both versions.
export function ledgerMismatch(recorded: ReadonlyArray<LedgerRun>, model: string, build: Stamps['plumbbob']): string | null {
  const named = (m: string, b: LedgerRun['plumbbob']): string =>
    `${m} on ${b?.sha.slice(0, 9)}${b?.dirty === true ? ' with uncommitted changes' : ''}`
  const mine = named(model, build)
  const theirs = recorded.map((r) => named(r.model, r.plumbbob)).find((other) => other !== mine)
  return theirs === undefined ? null : `this ledger holds runs of ${theirs}, and the next would be ${mine}: give it a --date of its own`
}

// Make one run, append it to the ledger, and print what it read.
async function makeRun({ contract, run }: Due, { sweep, model, date }: Batch): Promise<RunRecord> {
  const record = await runOnce(contract, sweep, model, run)
  appendRun(date, sweep, toLedgerLine(record, date))
  process.stdout.write(`${renderRecord(record)}\n`)
  return record
}

// One run of a sweep taken in pieces, and the exit code the header explains.
async function runNext(contracts: ReadonlyArray<Contract>, n: number, batch: Batch): Promise<number> {
  const recorded = ledgerRuns(batch.date, batch.sweep)
  const mismatch = ledgerMismatch(recorded, batch.model, stamps().plumbbob)
  if (mismatch !== null) {
    process.stderr.write(`${mismatch}\n`)
    return 1
  }
  const owed = runsOwed(contracts, n, recorded)
  const [due] = owed
  if (due === undefined) {
    process.stdout.write(`nothing left to run: the ledger holds all ${contracts.length * n}\n`)
    return 1
  }
  process.stdout.write(`${due.contract.id} — ${due.contract.title}, and ${owed.length - 1} left after it\n`)
  const record = await makeRun(due, batch)
  // As in a whole sweep, a run short of a pass keeps its fixture as the evidence.
  if (record.outcome === 'pass') cleanupFixtures()
  return record.result === null ? 1 : 0
}

function flagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const i = argv.indexOf(flag)
  return i >= 0 ? argv[i + 1] : undefined
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)

  if (argv.includes('--report')) {
    const date = flagValue(argv, '--date') ?? today()
    mkdirSync(RECEIPTS_DIR, { recursive: true })
    const path = join(RECEIPTS_DIR, `${date}.md`)
    writeFileSync(path, renderReport(date))
    process.stdout.write(`report written: ${path}\n`)
    return 0
  }

  const sweepArg = flagValue(argv, '--sweep') ?? process.env.PLUMBBOB_EVAL_SWEEP
  if (sweepArg !== 'baseline' && sweepArg !== 'no-relay' && sweepArg !== 'latched') {
    process.stderr.write(
      'usage: node test/evals/run.ts --sweep baseline|no-relay|latched [--contract cN[,cM]] [--n N] [--model m] [--date KEY] [--strict]\n' +
        '       node test/evals/run.ts --sweep … --next --date KEY\n' +
        '       node test/evals/run.ts --report [--date KEY]\n',
    )
    return 1
  }
  const sweep: Sweep = sweepArg
  // One id, or a comma-separated list (`c1,c4`): the scenarios slot runs every
  // contract keyframes.md's Scenarios point at in one sweep.
  const only = flagValue(argv, '--contract')?.split(',').map((id) => id.trim())
  const n = Number.parseInt(flagValue(argv, '--n') ?? String(EVAL_N), 10)
  const model = flagValue(argv, '--model') ?? EVAL_MODEL
  const date = flagValue(argv, '--date') ?? today()
  const contracts = CONTRACTS.filter((c) => only === undefined || only.includes(c.id))
  const unknown = only?.filter((id) => !CONTRACTS.some((c) => c.id === id)) ?? []
  if (contracts.length === 0 || unknown.length > 0) {
    process.stderr.write(`no contract matches "${unknown.join(', ') || only?.join(', ')}" — known: ${CONTRACTS.map((c) => c.id).join(', ')}\n`)
    return 1
  }

  if (argv.includes('--next')) {
    // Named, never defaulted: a sweep in pieces can cross midnight, and today's
    // date would then open a second ledger half way through.
    if (flagValue(argv, '--date') === undefined) {
      process.stderr.write('--next needs --date KEY, the ledger it goes on with\n')
      return 1
    }
    return runNext(contracts, n, { sweep, model, date })
  }

  process.stdout.write(
    `eval sweep: ${sweep} · model ${model} · n=${n} · contracts: ${contracts.map((c) => c.id).join(', ')}\n`,
  )
  const records: RunRecord[] = []
  for (const contract of contracts) {
    process.stdout.write(`\n${contract.id} — ${contract.title}\n`)
    for (let run = 1; run <= n; run += 1) {
      records.push(await makeRun({ contract, run }, { sweep, model, date }))
    }
  }

  process.stdout.write('\n— summary —\n')
  for (const contract of contracts) {
    const mine = records.filter((r) => r.contract === contract.id)
    process.stdout.write(`${contract.id} ${contract.title}: ${rate(mine.map((r) => ({ outcome: r.outcome, checks: r.result?.checks ?? [] })))}\n`)
  }
  process.stdout.write(`ledger: ${join(REPORTS_DIR, `runs-${date}-${sweep}.jsonl`)}\n`)
  // A non-pass run's fixture is the evidence — keep every fixture when any run
  // needs inspecting; a fully-green sweep cleans up after itself.
  if (records.every((r) => r.outcome === 'pass')) {
    cleanupFixtures()
  } else {
    process.stdout.write('non-pass runs above — fixtures kept for inspection (temp dirs named plumbbob-*)\n')
  }
  // A sweep reports a rate and exits 0; `--strict` (the scenarios slot) makes
  // any run short of a pass a failed exit, so a check can read the verdict.
  return argv.includes('--strict') && records.some((r) => r.outcome !== 'pass') ? 1 : 0
}

// Entry only when invoked directly — the runner's exports (deriveOutcome,
// isInfraError) stay importable by the model-free unit coverage.
if (process.argv[1]?.endsWith('run.ts') === true) {
  process.exitCode = await main()
}
