// The turn-anatomy reader: a mechanical parse of a turn's assistant text
// against the shapes docs/presentation.md specifies. Nothing here imports src/,
// the same rule assert.ts states and for the same reason — a renderer bug has
// to surface as a failed probe, never hide inside a parser it shares with the
// product.
//
// It matches a SHAPE rather than a string: which labels are present, the order
// they stand in, the rows inside the readout fence, and what sits outside the
// block. The anatomy is expected to move again once it has been lived with, and
// a reader pinned to literals is a sweep every time it does.
//
// What the driver hands it is the whole turn's assistant prose, not the final
// message: fascicle accumulates every text part of every step into one string,
// so a tool-call preamble ("I'll check the state first") arrives glued to
// whatever the model said next. That is a driver fact, not a defect in the
// turn, so the ending is read from the TAIL — the run of labeled parts after
// the last line that belongs to no part. Which is the positional rule stated
// exactly: the model's last authored line, then the relay, then nothing.
//
// Everything here feeds `info` probes — a string probe is reported, never
// gating. What the tier earns from them is a rate: how often the shipped
// anatomy actually lands in a real turn.

import { info, type Check } from './assert.ts'

// One part of a turn, in the order the client rendered it: a stretch of the
// model's text, or a tool call. The joined text cannot say where a reply sat
// against the turn's tool calls; these can, which is what a client that folds
// text written before a tool call turns on (D121 (reply-after-the-tools)).
export type TurnPart = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'tool'; readonly name: string }

// A labeled line: one bold token, a colon, then text that wraps. Every part of
// an ending outside the readout fence and the state table is one of these.
const LABEL = /^\*\*([^*]+)\*\*:/
// A markdown table row. A row of two cells is a state-table row, a part of its
// own labeled by its first cell (D111 (state-table)); any other row, the
// delimiter or the lean table's three cells (D112 (lean-table)), belongs to the
// part above it.
const TABLE_ROW = /^\|.*\|$/
// The table's delimiter row, which labels nothing.
const DELIMITER = /^:?-{3,}:?$/
// The card's last line, the one link to the detail file (D113 (short-card)). It
// is the card's foot, so it belongs to the part above it, the recommendation.
const MORE_DETAILS = /^\[more details\]\(/
// A fence delimiter and its info string (```text, ```diff, or a bare ```).
const FENCE = /^(`{3,})(.*)$/
// A readout row: the name in the label column, two or more spaces, the value.
const ROW = /^([a-z][a-z-]*)\s{2,}(\S.*)$/
// A list item — a Your Call move (`- `) or a numbered highlight (`1. `).
const ITEM = /^(?:-\s|\d+\.\s)/
// The one rule in the anatomy: the plan pause's seam, under the framed plan.
const RULE = /^-{3,}$/
// The advisory glyph. An advisory and its indented remedy line are the two
// lines an ending carries that wear no label of their own.
const WARN = '⚠'
// The line that names a moved state root, `state: <dir>`, which `status` and
// the turn hook print only when the state lives outside the tree (D12
// (state-line-when-moved)). Like an advisory it wears no label: it belongs to
// the part above it, so a relay that carries it reads whole, never as a stray.
const STATE_LINE = /^state: \S/
// The stop card's lock-in line: the one flush line beneath the Your Call label,
// ahead of the moves, while a park is open (D106 (leans-harvested)). It belongs
// to Your Call, so it is no stray.
const LOCK_IN = /^Approving locks in each lean above\b/
// The reminder's pointer: the driver form of Next Up, aimed back at the step
// still waiting, which a pause already shown ends on instead of its card, or
// at the range whose stop card is still waiting. The step or range rides bold
// (D115 (card-weights)), and the reader takes the plain form an older card printed too.
const BACK_POINTER = /^Back to (?:\*{0,2}Step \d+\*{0,2}|\*{0,2}Range \d+\*{0,2}(?: of \d+)?'s stop)/

export type Anatomy = {
  readonly labels: ReadonlyArray<string> // every bold label, in order
  readonly trailingLabels: ReadonlyArray<string> // the labels after the last stray: the ending itself
  readonly rows: ReadonlyMap<string, string> // the readout fence's rows
  readonly moves: ReadonlyArray<string> // the Your Call list items
  readonly highlights: ReadonlyArray<string> // the numbered items under the Summary
  readonly advisories: ReadonlyArray<string> // unlabeled `⚠` lines inside the ending
  readonly pointer: string | null // the last Next Up line's text, after its label
  readonly endsOn: string | null // the label owning the last non-blank line
  readonly nestedFence: boolean // a labeled line found inside a fence
  readonly strays: ReadonlyArray<string> // non-blank lines outside every part
}

// The tiers of docs/presentation.md, as the parts each one renders. The spec
// names three — decision, orientation, driver — and two of them render more
// than one ending, so each gets its own name here: `plan` is the decision
// tier's plan pause, which judges a plan rather than a diff, `reminder` is a
// card already shown (D110 (reply-after-the-card)), which ends on the one line
// that points back at it, `boundary` is the orientation tier's landed step,
// and `stop` is the decision tier at a stop, the card that closes a run's range
// (D100 (stop-card)), and `stop-short` the same card printed after a halt the
// human approved, which leaves out the Summary, the Readout, and the
// recommendation the pause card just showed (D119 (short-stop-after-a-halt)).
// The Verdict, Now, Stop, and Next Up parts are rows of the
// state table at a card's foot, each labeled by its first cell, so they read in
// order as the labeled lines did; the Order, Parked, and Questions rows render
// only when they say something, and no tier owes them. The next range rides a
// row with a blank label beneath Next Up, which reads as Next Up's second line
// (D122 (next-range-under-next-up)), so it adds no label of its own.
export type Tier = 'decision' | 'plan' | 'reminder' | 'boundary' | 'driver' | 'stop' | 'stop-short'

const TIER_PARTS: Readonly<Record<Tier, ReadonlyArray<string>>> = {
  decision: ['Summary', 'Readout', 'Plan Edit', 'Plan Edits', 'Evidence', 'Your Call', 'Verdict', 'Now', 'Next Up', 'Recommendation'],
  plan: ['Open questions', 'Deferred', 'Your Call', 'Next Up', 'Recommendation'],
  reminder: ['Next Up'],
  boundary: ['Verdict', 'Stop', 'Next Up'],
  driver: ['Next Up'],
  stop: ['Summary', 'Readout', 'Plan Edits', 'Harvested', 'Your Call', 'Verdict', 'Stop', 'Next Up', 'Recommendation'],
  'stop-short': ['Plan Edits', 'Harvested', 'Your Call', 'Verdict', 'Stop', 'Next Up'],
}

// The parts a tier may carry without owing them. The Stop row rides only the
// boundary where a range's last step landed, so a boundary without it is whole,
// and one with it still has to stand it between the Verdict and Next Up. The
// Harvested part rides a stop card only while a park is open (D100 (stop-card),
// labeled by D106 (leans-harvested)), and the Stop row there names the range
// the card reviews, which it always owes. The plan pause tables its open
// questions above its moves only while the plan carries one (D118 (questions-table)),
// and a question deferred to the work rides a Deferred line beneath that table
// (D120 (deferred-questions)). A step's pause lists what an agent saved for
// the person under the Readout only when one did (D157 (evidence-is-shown)),
// and it shows the plan's diff there, under a `plan` row in the fence, only
// when intent.md was edited during the step (D162 (plan-edit-shown)). The
// first card after a run granted with `--plan-edits` lists what the run did to
// the plan, once (D163 (plan-edits-grant)).
const OPTIONAL_PARTS: Readonly<Partial<Record<Tier, ReadonlyArray<string>>>> = {
  decision: ['Plan Edit', 'Plan Edits', 'Evidence'],
  plan: ['Open questions', 'Deferred'],
  boundary: ['Stop'],
  stop: ['Plan Edits', 'Harvested'],
  'stop-short': ['Plan Edits', 'Harvested'],
}

// What each tier must NOT render. The Your Call block belongs only where a
// decision is pending; a Verdict only where something was measured; the Now
// row only where a step pause is open (the plan pause has no step in flight,
// and a boundary's lead line already names the step that landed).
const TIER_FORBIDS: Readonly<Record<Tier, ReadonlyArray<string>>> = {
  decision: [],
  plan: ['Now', 'Summary', 'Readout', 'Verdict'],
  reminder: ['Now', 'Summary', 'Readout', 'Verdict', 'Your Call', 'Recommendation'],
  boundary: ['Now', 'Your Call', 'Readout', 'Recommendation'],
  driver: ['Now', 'Your Call', 'Verdict', 'Readout', 'Recommendation'],
  stop: ['Now'],
  'stop-short': ['Now', 'Summary', 'Readout', 'Recommendation'],
}

// The row the spec makes load-bearing: the gate verdict's one home, which
// handoff re-emits from its own measurement. Every other row is conditional by
// design and so cannot be probed for — `decisions` and `constraints` render
// from what the plan declared (a fixture plan declares neither), `spent`
// vanishes with nothing to count, and `seam` and `diff` both read the
// work-plane diff, which is empty when a step's whole product is a new
// untracked file, exactly what a fixture step builds.
const CHECK_ROW = 'check'

export function tierParts(tier: Tier): ReadonlyArray<string> {
  const optional = OPTIONAL_PARTS[tier] ?? []
  return TIER_PARTS[tier].filter((part) => !optional.includes(part))
}

// Read a turn's text as an ending. Lines are classified, never matched
// whole: a labeled line opens a part and owns everything beneath it until the
// next label, a fence's contents belong to the label above it, and anything
// left over is a stray — which is exactly the measurement, since the turn is
// the anatomy and nothing else.
export function readAnatomy(text: string): Anatomy {
  const labels: string[] = []
  const rows = new Map<string, string>()
  const moves: string[] = []
  const highlights: string[] = []
  const advisories: string[] = []
  const strays: string[] = []
  let current: string | null = null
  let pointer: string | null = null
  let endsOn: string | null = null
  // How many labels had already been seen when the last stray landed: every
  // label after that one belongs to the ending, and nothing before it does.
  let lastStray = 0
  // Whether the card's foot has passed: past it, the recommendation owns nothing.
  let footed = false
  let nestedFence = false
  let fence: { readonly info: string; readonly ticks: string; readonly owner: string | null } | null = null

  for (const raw of splitMidLineLabels(text.split('\n'))) {
    const line = raw.replace(/\s+$/, '')
    if (line.trim().length === 0) continue

    if (fence !== null) {
      const close = FENCE.exec(line)
      if (close !== null && close[1] !== undefined && close[1].length >= fence.ticks.length && close[2] === '') {
        fence = null
        continue
      }
      // A fence of the model's own wrapped around the block: the one nesting
      // docs/presentation.md forbids, and the one that breaks the renderers it
      // exists to survive.
      if (LABEL.test(line)) nestedFence = true
      const row = ROW.exec(line)
      if (row !== null && fence.info === 'text' && fence.owner === 'Readout' && row[1] !== undefined) {
        rows.set(row[1], (row[2] ?? '').trim())
      }
      endsOn = current
      continue
    }

    const open = FENCE.exec(line)
    if (open !== null && open[1] !== undefined) {
      fence = { info: (open[2] ?? '').trim(), ticks: open[1], owner: current }
      endsOn = current
      continue
    }

    const label = LABEL.exec(line)
    if (label !== null && label[1] !== undefined) {
      current = label[1]
      labels.push(current)
      if (current === 'Next Up') pointer = line.slice(label[0].length).trim()
      endsOn = current
      continue
    }

    if (TABLE_ROW.test(line.trim())) {
      const state = stateRow(line.trim())
      // A blank label continues the row above it, as the range line does Next Up's.
      if (state !== null && state.label !== '') {
        current = state.label
        labels.push(current)
        if (current === 'Next Up') pointer = state.value
      }
      endsOn = current
      continue
    }

    if (MORE_DETAILS.test(line.trim())) {
      footed = true
      endsOn = current
      continue
    }

    if (RULE.test(line.trim())) continue

    if (ITEM.test(line)) {
      if (current === 'Your Call') moves.push(line.trim())
      else if (current === 'Summary') highlights.push(line.trim())
      endsOn = current
      continue
    }

    if (current === 'Your Call' && LOCK_IN.test(line)) {
      endsOn = current
      continue
    }

    if (STATE_LINE.test(line)) {
      endsOn = current
      continue
    }
    // An advisory rides the ending unlabeled, with its remedy on an indented
    // arrow line beneath it; a wrapped item or lead continues the part above.
    if (line.includes(WARN)) {
      advisories.push(line.trim())
      endsOn = current
      continue
    }
    if (/^\s/.test(line)) {
      endsOn = current
      continue
    }
    // The recommendation runs on in prose between the command fences it
    // carries (D114 (command-fences)), as handoff printed it, until the card's
    // foot.
    if (current === 'Recommendation' && !footed) {
      endsOn = current
      continue
    }

    strays.push(line.trim())
    lastStray = labels.length
    endsOn = null
  }

  return {
    labels,
    trailingLabels: labels.slice(lastStray),
    rows,
    moves,
    highlights,
    advisories,
    pointer,
    endsOn,
    nestedFence,
    strays,
  }
}

// A state-table row's label and fact, or null for any other table row: the
// row has two cells, the first is no delimiter, and its bold, where the header
// row carries it, is not part of the label.
function stateRow(line: string): { readonly label: string; readonly value: string } | null {
  const cells = line.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim())
  const [label, value] = cells
  if (cells.length !== 2 || label === undefined || value === undefined || DELIMITER.test(label)) return null
  return { label: label.replace(/^\*\*(.*)\*\*$/, '$1').trim(), value }
}

// A label the driver glued to the text before it (`…state.**Summary**: …`)
// reads as one line to markdown but as two parts to the anatomy, so the label
// gets its own line and the preamble stays the stray it is. Splitting here
// rather than in the classifier keeps both findings separate: the ending is
// whole, and something preceded it.
//
// A line inside a fence is never split. A Plan Edit diff quotes intent.md, and
// a Decision's line there carries its own bold label mid-line
// (`+- <a id="d1"></a>**D1 (slug)**: …`); cut at the label, its second half
// would read as a part's label inside a fence, the mark of a wrapped block.
function splitMidLineLabels(lines: ReadonlyArray<string>): ReadonlyArray<string> {
  const out: string[] = []
  let ticks: string | null = null
  for (const line of lines) {
    const mark = FENCE.exec(line.replace(/\s+$/, ''))
    if (ticks !== null) {
      if (mark !== null && mark[1] !== undefined && mark[1].length >= ticks.length && mark[2] === '') ticks = null
      out.push(line)
      continue
    }
    if (mark !== null && mark[1] !== undefined) {
      ticks = mark[1]
      out.push(line)
      continue
    }
    // A table row is a row, never a label run into prose: the range line's
    // `**Range 3**: /plumbbob:run …` bolds its range ahead of a colon.
    const at = TABLE_ROW.test(line.trim()) ? -1 : line.search(/\*\*[^*]+\*\*:/)
    if (at > 0) {
      out.push(line.slice(0, at))
      out.push(line.slice(at))
      continue
    }
    out.push(line)
  }
  return out
}

// The tier's parts that never showed up, in the tier's own order. A part the
// tier may leave out is never missing.
export function missingParts(a: Anatomy, tier: Tier): ReadonlyArray<string> {
  return tierParts(tier).filter((part) => !a.trailingLabels.includes(part))
}

// The parts this tier forbids that showed up anyway.
export function forbiddenParts(a: Anatomy, tier: Tier): ReadonlyArray<string> {
  return TIER_FORBIDS[tier].filter((part) => a.trailingLabels.includes(part))
}

// Whether the ending's pointer is the reminder's: Next Up aimed back at the
// step still waiting, not forward at the next one.
export function isBackPointer(a: Anatomy): boolean {
  return a.pointer !== null && BACK_POINTER.test(a.pointer)
}

// The card's own parts found anywhere in the turn, not only in its tail: a
// pause already shown owes none of them, and a card pasted above the answer is
// the repetition the reminder exists to remove.
function cardParts(a: Anatomy): ReadonlyArray<string> {
  return a.labels.filter((label) => TIER_FORBIDS.reminder.includes(label))
}

// Whether the tier's parts stand in the order the spec stacks them. Parts the
// ending never rendered are missingParts' finding, not this one's, so only what
// is present is ordered — otherwise one absence would report as two defects.
export function partsInOrder(a: Anatomy, tier: Tier): boolean {
  const expected = TIER_PARTS[tier].filter((part) => a.trailingLabels.includes(part))
  const found = a.trailingLabels.filter((label) => expected.includes(label))
  return found.join(' > ') === expected.join(' > ')
}

// Whether the gate verdict landed where the anatomy puts it. A Verdict folded
// without one is a state word standing on nothing measured.
export function hasCheckRow(a: Anatomy): boolean {
  return a.rows.has(CHECK_ROW)
}

// The lead line's label, when the ending opens on a transition rather than on
// one of the anatomy's own parts (`Checkpoint`, `Parked`, `Plan`). Null when the
// first label is a part, which is what a pause opens on (its Summary).
export function transitionLabel(a: Anatomy): string | null {
  const first = a.trailingLabels[0]
  if (first === undefined) return null
  return TIER_PARTS.decision.includes(first) ? null : first
}

// The text after the plan pause's seam rule — the one tier where the model
// presents its own prose above the relay, so the block to read is the tail.
// Returns the whole text when no rule was drawn, which is itself the finding.
export function tailAfterRule(text: string): string {
  const lines = text.split('\n')
  let cut = -1
  let fenced = false
  for (const [i, raw] of lines.entries()) {
    if (FENCE.test(raw)) fenced = !fenced
    if (!fenced && RULE.test(raw.trim())) cut = i
  }
  return cut < 0 ? text : lines.slice(cut + 1).join('\n')
}

// One line naming what an ending got wrong, for a probe's `detail`. Empty when
// the shape held, so a passing probe carries no noise.
export function shapeDetail(a: Anatomy, tier: Tier): string {
  const parts: string[] = []
  const missing = missingParts(a, tier)
  const forbidden = forbiddenParts(a, tier)
  if (missing.length > 0) parts.push(`missing: ${missing.join(', ')}`)
  if (forbidden.length > 0) parts.push(`unexpected: ${forbidden.join(', ')}`)
  if (missing.length === 0 && !partsInOrder(a, tier)) parts.push(`out of order: ${a.trailingLabels.join(' > ')}`)
  if (tier === 'reminder' && missing.length === 0 && !isBackPointer(a)) parts.push(`not the reminder: ${a.pointer ?? ''}`)
  return parts.join('; ')
}

// The whole shape read in one predicate: every part the tier owes, in order,
// and none it forbids.
export function endingRenders(a: Anatomy, tier: Tier): boolean {
  const shape = missingParts(a, tier).length === 0 && forbiddenParts(a, tier).length === 0 && partsInOrder(a, tier)
  return tier === 'reminder' ? shape && isBackPointer(a) : shape
}

// The probes a contract folds into its checks for a turn of the given tier.
// Every one is `info`: whether a turn PAUSED is the contract's verdict, and
// whether it paused in the right shape is a separate measurement, so folding
// the second into the first would make one rate answer two questions and break
// comparability with every receipt already written.
export function anatomyChecks(text: string, tier: Tier, parts?: ReadonlyArray<TurnPart>): ReadonlyArray<Check> {
  const a = readAnatomy(tier === 'plan' ? tailAfterRule(text) : text)
  if (tier === 'reminder') return reminderChecks(a, parts)
  const checks: Check[] = [
    info(`anatomy: ${tier} ending renders whole`, endingRenders(a, tier), shapeDetail(a, tier)),
  ]
  if (tier === 'decision' || tier === 'stop') {
    checks.push(
      info('anatomy: the gate verdict rides the check row', hasCheckRow(a), [...a.rows.keys()].join(', ')),
    )
  }
  if (tier === 'decision' || tier === 'plan' || tier === 'stop') {
    checks.push(
      info('anatomy: recommendation is the last text', a.endsOn === 'Recommendation', a.endsOn ?? 'nothing labeled'),
    )
  }
  // The stray this names is the one AFTER the relay, so it is reported only on
  // a failure: every turn has prose before the block (the model working), and
  // printing that beside a pass reads as a finding when it is the opposite.
  const clean = a.endsOn !== null && !a.nestedFence
  checks.push(
    info(
      'anatomy: nothing after the relay',
      clean,
      clean ? '' : a.nestedFence ? 'the block was wrapped in a fence' : (a.strays.at(-1) ?? ''),
    ),
  )
  return checks
}

// A turn at a pause already shown, read as its own tier. Its probes carry names
// of their own, so a question turn never folds into the shared "nothing after
// the relay" rate every receipt before it measured over first renders alone.
// The answer stands above the line by design; what the probes read is that the
// turn ends on the reminder, that no part of the card rode anywhere in it, and
// that nothing followed the line. Given the turn's parts, it also reads where
// the reply sat: after the turn's last tool call, where every client shows it.
function reminderChecks(a: Anatomy, parts: ReadonlyArray<TurnPart> | undefined): ReadonlyArray<Check> {
  const card = cardParts(a)
  const clean = a.endsOn === 'Next Up' && !a.nestedFence
  const order = parts === undefined ? [] : [replyAfterTools(parts)]
  return [
    info('anatomy: reminder ending renders whole', endingRenders(a, 'reminder'), shapeDetail(a, 'reminder')),
    info('anatomy: no card on a pause already shown', card.length === 0, card.join(', ')),
    info('anatomy: nothing after the reminder', clean, clean ? '' : (a.strays.at(-1) ?? '')),
    ...order.map((o) => info('anatomy: the reply follows the last tool call', o.pass, o.detail)),
  ]
}

// Whether the reply stood after the turn's last tool call: the text written
// after it carries words above its last labeled line, the reminder. A turn with
// no tool call passes, since its reply has nothing to sit behind.
function replyAfterTools(parts: ReadonlyArray<TurnPart>): { readonly pass: boolean; readonly detail: string } {
  const lastTool = parts.findLastIndex((p) => p.kind === 'tool')
  if (lastTool === -1) return { pass: true, detail: 'no tool call in the turn' }
  const after = parts
    .slice(lastTool + 1)
    .flatMap((p) => (p.kind === 'text' ? [p.text] : []))
    .join('\n')
    .split('\n')
  if (after.every((l) => l.trim().length === 0)) return { pass: false, detail: 'no text after the last tool call' }
  const line = after.findLastIndex((l) => LABEL.test(l.trim()))
  const above = line === -1 ? after : after.slice(0, line)
  return above.some((l) => l.trim().length > 0)
    ? { pass: true, detail: '' }
    : { pass: false, detail: 'the text after the last tool call is the line alone' }
}
