// `plumbbob relay`: the relay check. Wired to the harness's Stop event, it runs
// as the model ends a turn and asks one question: did the turn carry the ending
// plumbbob printed in it? Every ending a verb prints is recorded in `RELAY`
// with its tier and the `TURN` it printed in, and the tier picks the match. A
// decision ending (a pause card, its reminder, the plan card) has to close the
// turn, with an answer allowed above it; an orientation ending (a checkpoint's
// boundary, the plan commit, finish) has to appear somewhere in the turn, since
// an approving message can carry a question the model answers after it; a
// driver ending is never checked. A `RELAY` from an earlier turn is not this
// turn's to carry, so the check runs only while its turn is the current one.
//
// It reads a relay by its parts, not line for line: the labeled parts the
// printed block has, in its order, with no paragraph inside a part that the
// block does not have there (for a decision ending, after the last part too).
// Only the measured facts are compared exactly, the Readout
// table and the Verdict line, because those are what a laundered relay would
// change; a reworded Summary or Recommendation is the model's own prose, and a
// reordered Your Call move still offers every move.
//
// On a miss it holds the turn open once, through `additionalContext`, with a
// one-line reason the model acts on and the human reads under `Stop hook
// feedback`: a decision ending is reprinted by the command `RELAY` recorded,
// because the stored card goes stale once the model keeps working, and an
// orientation ending is pasted as it printed, since it reports a commit that
// has already landed. The once is counted in `RELAY` by the turn it held,
// never by `stop_hook_active`, which checkride's gate sets on every red Stop
// and which names no hook. It never sends `continue: false`, which would cancel
// a sibling's block in the same round. A run's boundary that still owes its
// stop card is a miss however whole the boundary was, since the card is the
// run's ending, and its reason names `plumbbob handoff --stop` as the retry.
//
// A reminder can close the turn and still leave the human without the reply.
// When the reply was written before a tool call and the final message is the
// reminder alone, a client that folds text written ahead of a tool call shows
// the line and nothing else (GitHub issue #12). That shape is held once too,
// by a reason that asks for the reply again and ends on the line to type. It
// names no command, since a retry that ran one would bury the reply the same
// way (D121 (reply-after-the-tools)).
//
// The final message comes from the payload's `last_assistant_message`, never
// from the transcript, which does not yet hold that message when Stop fires;
// the transcript supplies only the turn's earlier messages, which an
// orientation ending can sit in, read from the prompt the payload's
// `prompt_id` names, or from the last one typed on a host that sends no id
// (GitHub issue #13). It ALWAYS exits 0, and anything it cannot read
// (a payload without the field, a transcript it cannot scope) degrades to no
// output: a broken check must never wedge a turn's end.

import { readFileSync } from 'node:fs'
import { findSessionRoot, holdRelay, readRelay, readTurn, relayPath, shownPath, type RelayRecord } from '../lib/sidecar.ts'
import { isNotice } from './turn.ts'

/**
 * The hook entry point: read the Stop payload, and hold the turn open once when
 * it did not carry its ending.
 *
 * Always returns 0: any failure is swallowed and degrades to no output.
 */
export function relay(cwd: string, _args: ReadonlyArray<string>): number {
  try {
    const output = relayCheck(cwd, readStdin())
    if (output !== null) process.stdout.write(output)
  } catch {
    // A broken check must never wedge a turn's end: swallow and exit 0.
  }
  return 0
}

/**
 * The hook's stdout for one Stop payload: the `additionalContext` that holds
 * the turn open, or null when the turn carried its ending or there is nothing
 * this check can judge.
 *
 * Exported because an in-process test cannot feed the hook's real stdin.
 */
export function relayCheck(cwd: string, raw: string): string | null {
  const payload = parsePayload(raw)
  // A host too old to send the final message has nothing to check against.
  if (payload === null || typeof payload.last_assistant_message !== 'string') return null
  // The session the payload names, else the one the process stands in: the
  // rule the turn hook ticks by, so the two always read the same session.
  const root = (typeof payload.cwd === 'string' ? findSessionRoot(payload.cwd) : null) ?? findSessionRoot(cwd)
  if (root === null) return null
  const record = readRelay(root)
  const turn = readTurn(root)
  if (record === null || turn === null || record.turn !== turn || record.held === turn) return null
  // A run's boundary that still owes its stop card is held whatever the turn
  // relayed: the card is the run's ending, and `handoff --stop` overwrites
  // this record once it prints.
  const carried = record.owes !== undefined ? false : carriedEnding(record, payload.last_assistant_message, payload)
  if (carried === false) return hold(root, record, reason(root, record))
  // The reminder closed the turn, but the reply stood above a tool call.
  if (carried === true && buriedReply(record, payload.last_assistant_message, payload)) return hold(root, record, buriedReason(record))
  // Whole, or not this check's to judge: let the turn end.
  return null
}

/**
 * Stamp the once in `RELAY` and emit the hold with its reason, or nothing when
 * the stamp cannot land.
 */
function hold(root: string, record: RelayRecord, text: string): string | null {
  // A hold that cannot be counted could repeat, so it is no hold at all.
  if (!holdRelay(root, record)) return null
  return `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: text } })}\n`
}

// The renders a reply at a card already shown closes on: the one line that
// points back at the pause or the stop.
const REMINDERS: ReadonlySet<string> = new Set(['reminder', 'stop-reminder'])

/**
 * Whether a reminder that closed the turn left the reply above a tool call:
 * the final message is the reminder alone, with no words above its label,
 * while the turn's earlier messages carried words. The printed line itself is
 * not counted as words, since the transcript can already hold the final
 * message when Stop fires. A transcript the check cannot read or scope is no
 * evidence, and neither is a turn whose earlier messages said nothing.
 */
function buriedReply(record: RelayRecord, last: string, payload: StopPayload): boolean {
  if (!REMINDERS.has(record.render) || leadOf(last).trim().length > 0) return false
  const earlier = turnText(payload)
  if (earlier === null) return false
  return earlier.split(record.text.trim()).join('').trim().length > 0
}

/**
 * The one-line reason for a reply buried above a tool call: what happened, and
 * the line to end on, with no command to run, since a retry that ran one would
 * leave the reply above a tool call again.
 */
function buriedReason(record: RelayRecord): string {
  return (
    `plumbbob: the turn ended on the ${DECISION_NAMES[record.render] ?? 'pause reminder'} it printed, ` +
    'but the reply stood above a tool call, where a client can fold it out of sight. ' +
    'Write the reply again, in your own words, with no tool call after it, ' +
    `and end the turn on the same line, typed as it printed: ${record.text.trim()}`
  )
}

/** The Stop payload fields the check reads, every one optional on the wire. */
type StopPayload = {
  readonly cwd?: unknown
  readonly last_assistant_message?: unknown
  readonly transcript_path?: unknown
  readonly prompt_id?: unknown
}

/**
 * Whether the turn carried the recorded ending: true when it did, false when
 * it did not, and null when the tier is not checked or the turn's earlier text
 * cannot be read to tell.
 */
function carriedEnding(record: RelayRecord, last: string, payload: StopPayload): boolean | null {
  const printed = partsOf(record.text)
  // A block with no labeled part is nothing this reader can match against.
  if (printed.length === 0 || record.tier === 'driver') return null
  if (record.tier === 'decision') return closesOn(partsOf(last), printed)
  if (appearsIn(partsOf(last), printed)) return true
  const earlier = turnText(payload)
  return earlier === null ? null : appearsIn(partsOf(earlier), printed)
}

/**
 * Whether a final message closes on the printed block: read from the last
 * place it opens the block's first part, it has the same parts in the same
 * order, the same measured facts, and no paragraph in any part, the last one
 * included, that the block does not have there.
 */
function closesOn(relayed: ReadonlyArray<Part>, printed: ReadonlyArray<Part>): boolean {
  const first = printed[0]?.label
  const start = relayed.findLastIndex((p) => p.label === first)
  return start !== -1 && sameParts(relayed.slice(start), printed, printed.length)
}

/**
 * Whether the printed block appears anywhere in a stretch of text: some place
 * that opens its first part runs on through the same parts in the same order,
 * with the same measured facts and nothing written inside them. Text after the
 * last part is the turn's to say, so that part's paragraphs are not counted.
 */
function appearsIn(relayed: ReadonlyArray<Part>, printed: ReadonlyArray<Part>): boolean {
  return relayed.some(
    (p, i) => p.label === printed[0]?.label && sameParts(relayed.slice(i, i + printed.length), printed, printed.length - 1),
  )
}

/**
 * Whether two runs of parts carry the same labels in order and the same
 * measured facts, with no more paragraphs than the printed block has in each
 * of the first `counted` parts.
 */
function sameParts(relayed: ReadonlyArray<Part>, printed: ReadonlyArray<Part>, counted: number): boolean {
  if (relayed.length !== printed.length || relayed.some((p, i) => p.label !== printed[i]?.label)) return false
  const crowded = relayed.slice(0, counted).some((p, i) => blockCount(p) > blockCount(printed[i] as Part))
  return !crowded && factsOf(relayed) === factsOf(printed)
}

/**
 * The facts the CLI measured, as one comparable string: the Readout table,
 * whitespace aside, and the Verdict's fact. Every other line of a block may be
 * reworded or reordered without the relay counting as missed.
 */
function factsOf(parts: ReadonlyArray<Part>): string {
  const readout = parts.find((p) => p.label === 'Readout')
  const verdict = parts.find((p) => p.label === 'Verdict')
  return `${flat(readout === undefined ? '' : tableOf(readout))}\n${flat(verdict === undefined ? '' : verdictOf(verdict))}`
}

/**
 * The Verdict's fact: the second cell of the state table's header row, where
 * a card carries it (D111 (state-table)), or the text after the label on the
 * line an older ending printed. Read as the fact, not the line, so a relay
 * that changed the spacing around the table's pipes still carries the Verdict
 * it printed.
 */
function verdictOf(part: Part): string {
  const first = part.lines[0] ?? ''
  return stateRowOf(first)?.value ?? first.replace(/^\*\*Verdict\*\*:\s*/, '')
}

/** The `text` fence inside the Readout part, rails included, or '' when it has none. */
function tableOf(part: Part): string {
  const open = part.lines.findIndex((l) => /^`{3,}text\s*$/.test(l))
  if (open === -1) return ''
  const rail = /^`+/.exec(part.lines[open] ?? '')?.[0] ?? '```'
  const close = part.lines.findIndex((l, i) => i > open && l.trim() === rail)
  return part.lines.slice(open, close === -1 ? undefined : close + 1).join('\n')
}

/**
 * How many blocks a part holds: runs of lines between blank lines, a fence
 * counted whole, and the items of one list counted once even when a relay
 * spaced them apart. A paragraph after a part's last block is the model
 * talking past the ending.
 */
function blockCount(part: Part): number {
  let count = 0
  let open = false
  let listing = false
  let inFence = false
  for (const line of part.lines) {
    if (/^\s*`{3,}/.test(line)) inFence = !inFence
    if (line.trim().length === 0 && !inFence) {
      open = false
      continue
    }
    const item = /^\s*(?:[-*]|\d+\.)\s/.test(line)
    if (!open && !(item && listing)) count += 1
    open = true
    listing = item
  }
  return count
}

/** One labeled part of an ending: the bold label it opens on, and every line through the next. */
type Part = { readonly label: string; readonly lines: ReadonlyArray<string> }

/**
 * An ending's labeled parts, in order: each opens on a line that starts with a
 * bold label and a colon, or on a row of the state table, outside a fence, and
 * runs to the next. Text before the first label is not part of any.
 */
function partsOf(text: string): ReadonlyArray<Part> {
  return readEnding(text).parts
}

/** The text above an ending's first labeled part: the words a reply wrote above the line it closes on. */
function leadOf(text: string): string {
  return readEnding(text).lead.join('\n')
}

/**
 * One walk over a stretch of text: the lines before its first labeled part,
 * and the parts themselves, each run to the next, with a fence read as one
 * stretch so a label inside it opens nothing.
 */
function readEnding(text: string): { readonly lead: ReadonlyArray<string>; readonly parts: ReadonlyArray<Part> } {
  const lead: string[] = []
  const parts: Array<{ label: string; lines: string[] }> = []
  const keep = (line: string): void => {
    const last = parts.at(-1)
    if (last === undefined) lead.push(line)
    else last.lines.push(line)
  }
  let rail: string | null = null
  for (const line of text.split('\n')) {
    const fence = /^\s*(`{3,})/.exec(line)?.[1]
    if (rail === null && fence !== undefined) {
      rail = fence
    } else if (rail !== null && fence !== undefined && fence.length >= rail.length && line.trim() === fence) {
      rail = null
      keep(line)
      continue
    }
    const label = rail === null ? labelOf(line) : undefined
    if (label !== undefined) {
      parts.push({ label, lines: [line] })
    } else {
      keep(line)
    }
  }
  return { lead, parts }
}

/**
 * The label a line opens a part on, or undefined when it opens none: a bold
 * label and a colon at the line's start, or a state-table row, whose first
 * cell is its label. Each row of the table is a part of its own, so the
 * table's rows are read in order as the labeled lines were.
 */
function labelOf(line: string): string | undefined {
  return /^\*\*([^*\n]+)\*\*:(?:\s|$)/.exec(line)?.[1] ?? stateRowOf(line)?.label
}

/**
 * A state-table row's label and fact, or null for any other line: a table row
 * of two cells, its label with the bold stripped. The delimiter row and the
 * lean table's three-cell rows are no state row, so they stay inside the part
 * above them.
 */
function stateRowOf(line: string): { readonly label: string; readonly value: string } | null {
  const cells = tableCells(line)
  const [label, value] = cells ?? []
  if (cells === null || cells.length !== 2 || label === undefined || value === undefined || /^:?-{3,}:?$/.test(label)) return null
  return { label: label.replace(/^\*\*(.*)\*\*$/, '$1').trim(), value }
}

/** The cells of a markdown table row, split on unescaped pipes, or null when the line is not one. */
function tableCells(line: string): string[] | null {
  const text = line.trim()
  if (text.length < 2 || !text.startsWith('|') || !text.endsWith('|')) return null
  return text.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim())
}

/**
 * The one-line reason the model acts on and the human reads in full: what the
 * turn missed, and the command or block that puts it back.
 */
function reason(root: string, record: RelayRecord): string {
  if (record.owes !== undefined) {
    const { range, count, step } = record.owes
    return (
      `plumbbob: the turn ended on Step ${step}'s boundary, and range ${range} of ${count}'s stop card is still owed. ` +
      "Write the range's detail file, run `plumbbob handoff --stop`, and end the turn on its output, whole, with nothing after it."
    )
  }
  if (record.tier === 'decision') {
    const command = record.command ?? 'plumbbob handoff --full'
    return (
      `plumbbob: the turn did not close on the ${DECISION_NAMES[record.render] ?? 'pause'} it printed. ` +
      `Run \`${command}\` and end the turn on its output, whole, with nothing after it.`
    )
  }
  const verb = ORIENTATION_VERBS[record.render] ?? 'plumbbob handoff'
  return (
    `plumbbob: the turn did not relay the block \`${verb}\` printed. ` +
    `Paste that block whole, exactly as it printed (it is stored below the header in \`${shownPath(root, relayPath(root))}\`).`
  )
}

// What a decision ending is called in the reason, by its render.
const DECISION_NAMES: Readonly<Record<string, string>> = {
  card: 'pause card',
  reminder: 'pause reminder',
  stop: 'stop card',
  'stop-reminder': 'stop reminder',
  plan: 'plan card',
}

// The command that printed an orientation ending, by its render, so the reason
// names the block the model already has in front of it.
const ORIENTATION_VERBS: Readonly<Record<string, string>> = {
  checkpoint: 'plumbbob checkpoint',
  'plan-commit': 'plumbbob checkpoint --plan',
  harvest: 'plumbbob harvest',
  finish: 'plumbbob finish',
}

/**
 * The text of the turn's messages already on disk: every assistant text part
 * after the human prompt that opened the turn.
 *
 * Null when the transcript cannot be read or that prompt is not in it: a turn
 * the check cannot scope is a turn it does not judge. A line that does not
 * parse is skipped, since the one being written as Stop fires is the final
 * message, which the payload carries already.
 */
function turnText(payload: StopPayload): string | null {
  if (typeof payload.transcript_path !== 'string') return null
  let lines: ReadonlyArray<string>
  try {
    lines = readFileSync(payload.transcript_path, 'utf8').split('\n')
  } catch {
    return null
  }
  const entries = lines.map(parseEntry).filter((e): e is TranscriptEntry => e !== null)
  const start = turnStart(entries, payload.prompt_id)
  if (start === -1) return null
  return entries
    .slice(start + 1)
    .filter((e) => e.type === 'assistant')
    .flatMap((e) => {
      const content = e.message?.content
      return Array.isArray(content) ? (content as ReadonlyArray<ContentPart | null>) : []
    })
    .flatMap((part) => (part?.type === 'text' && typeof part.text === 'string' ? [part.text] : []))
    .join('\n')
}

/**
 * Where the turn opens in the transcript, or -1 when it cannot tell: the
 * prompt the payload's `prompt_id` names, else the last prompt the human
 * typed. A host can hold a turn open and still send no id (Claude Code 2.1.163
 * does both), and without the fallback a reply buried above a tool call there
 * would never be read.
 */
function turnStart(entries: ReadonlyArray<TranscriptEntry>, promptId: unknown): number {
  if (typeof promptId === 'string') {
    return entries.findIndex((e) => e.type === 'user' && e.promptId === promptId && e.isMeta !== true)
  }
  return entries.findLastIndex(isTypedPrompt)
}

/**
 * Whether a transcript entry is a prompt the human typed: a user entry that is
 * no meta line, carries no tool's result, and does not open on the frame of a
 * background notice. A hook's feedback is filed as an attachment, so it is
 * never one.
 */
function isTypedPrompt(entry: TranscriptEntry): boolean {
  if (entry.type !== 'user' || entry.isMeta === true) return false
  const content = entry.message?.content
  if (typeof content === 'string') return !isNotice(content)
  if (!Array.isArray(content)) return false
  const parts = content as ReadonlyArray<ContentPart | null>
  if (parts.some((p) => p?.type === 'tool_result')) return false
  const first = parts.find((p) => p?.type === 'text')?.text
  return typeof first !== 'string' || !isNotice(first)
}

/** One part of a message's content, as loose as the JSONL that carries it. */
type ContentPart = { readonly type?: unknown; readonly text?: unknown }

/** The transcript fields the scope reads, as loose as the JSONL that carries them. */
type TranscriptEntry = {
  readonly type?: unknown
  readonly promptId?: unknown
  readonly isMeta?: unknown
  readonly message?: { readonly content?: unknown }
}

/** One transcript line as an entry, or null when it is blank or does not parse. */
function parseEntry(line: string): TranscriptEntry | null {
  if (line.trim().length === 0) return null
  try {
    const entry = JSON.parse(line) as unknown
    return typeof entry === 'object' && entry !== null ? (entry as TranscriptEntry) : null
  } catch {
    return null
  }
}

/** The Stop payload, or null when stdin is not a JSON object. */
function parsePayload(raw: string): StopPayload | null {
  try {
    const parsed = JSON.parse(raw) as unknown
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as StopPayload) : null
  } catch {
    return null
  }
}

/**
 * Text with every run of whitespace collapsed to one space and the ends
 * trimmed, so a measured fact still matches when a relay rewrapped it.
 */
function flat(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * The hook payload from stdin, or '' on a TTY or any read failure: a check
 * that cannot read its payload judges nothing.
 */
function readStdin(): string {
  if (process.stdin.isTTY === true) return ''
  try {
    return readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}
