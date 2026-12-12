import { describe, expect, it } from 'vitest'
import {
  buildOrderPhrase,
  clearBuildOrder,
  foldVerdict,
  formatOrientation,
  formatRunDashboard,
  formatRunHeader,
  lastLedgerSha,
  markStepDone,
  measureRange,
  normalizeDetailHeadings,
  orderSteps,
  orient,
  parkedPhrase,
  parseBuildOrder,
  parseBuildRanges,
  parseConstraintCount,
  parseDetailStep,
  parseLastCheckpoint,
  parseOpenQuestionRows,
  parseOpenQuestions,
  parseOrderedSteps,
  parseParked,
  parseParkTotals,
  parseRecap,
  parseRequestedStep,
  parseSteps,
  parseTitle,
  proofRow,
  questionsPhrase,
  questionTotals,
  rangeSpan,
  rangeStanding,
  rangeStart,
  readRunArgs,
  recapLines,
  recutPlan,
  remainingOrder,
  resolveRun,
  resolveRunArgs,
  runMove,
  runRefusalMove,
  runSteps,
  seamRowFromDiff,
  setBuildOrder,
  skippedBefore,
  spentRowValue,
  summaryCheckRow,
} from '../orient.ts'
import type { BuildRange, OrientInput, RangeInput, RangeMeasure } from '../orient.ts'
import { readTemplate } from '../templates.ts'
import type { StepList } from '../steplist.ts'

/** A request for one step, as `status --invoked` reads a bare number. */
const one = (n: number): StepList => [{ from: n, to: n }]

const INTENT = `# My Feature

## Roadmap

1. a roadmap line that is NOT a step
2. another roadmap line

## Steps

1. [x] First step — **done** (checkpoint abc1234).
   - seam: \`src/a.ts\`
2. [ ] Second step — **done when:** the thing works.
   - seam: \`src/b.ts\`
   - model: sonnet — mechanical
3. [ ] Third step

## Open questions

- Q1: *(resolved → D9)*
- Q2: a real open hole — *resolve by:* decide
- Q3: another open one
`

const BUILDLOG = `# Build log

## Park list

> instructions, not an item
- [ ] an idea
- [ ] another idea

## Harvest

- (none yet)
`

const CHECKPOINTS = 'baseline deadbeef\nstep 1 abc1234def\n'
const base = {
  intent: INTENT,
  buildLog: BUILDLOG,
  checkpoints: CHECKPOINTS,
  inFlight: null,
  spiking: false,
  requested: null,
  outOfBand: 0,
  waiting: null,
}

describe('orient parsers', () => {
  it('parseTitle takes the first heading', () => {
    expect(parseTitle(INTENT)).toBe('My Feature')
    expect(parseTitle('no heading here')).toBe(null)
  })

  it('parseTitle skips a mid-line # and normalizes internal padding', () => {
    // Prose mentioning "# something" must not be mistaken for the title, and
    // the `#   Title` spacing must not leak into the dashboard header.
    expect(parseTitle('the notes mention # nope here\n#   Padded Title')).toBe('Padded Title')
  })

  it('parseSteps returns nothing when there is no ## Steps section', () => {
    // A numbered checkbox floating outside any Steps section is not a step:
    // a fresh intent with only prose must orient as "no steps planned yet".
    expect(parseSteps('1. [ ] stray line, no section\n\n## Notes\n\ntext\n')).toEqual([])
  })

  it('parseSteps stops at the next section heading', () => {
    // Checkbox-shaped lines in a later section must never count as steps.
    const intent = '# T\n\n## Steps\n\n1. [ ] real step\n\n## Notes\n\n2. [ ] not a step\n'
    const steps = parseSteps(intent)
    expect(steps).toHaveLength(1)
    expect(steps[0]?.n).toBe(1)
  })

  it('parseSteps tolerates heading whitespace and a section ending at EOF', () => {
    // Hand-edited intents pick up trailing spaces on headings, and the Steps
    // section is often the last thing in the file with no trailing newline.
    const steps = parseSteps('## Steps   \n1. [ ] only step')
    expect(steps).toHaveLength(1)
    expect(steps[0]).toMatchObject({ n: 1, title: 'only step' })
  })

  it('parseSteps anchors at line start, reads multi-digit numbers and wide spacing', () => {
    // Indented lines and in-prose references are step-block content, not new
    // steps; long builds pass step 10 so two-digit numbers must parse.
    const intent = [
      '## Steps',
      '',
      '9.  [ ] Wide spacing after the dot',
      '   10. [ ] indented continuation, not a step',
      '12. [ ] Twelfth step',
      'see 3. [ ] for the embedded reference',
    ].join('\n')
    expect(parseSteps(intent).map((s) => s.n)).toEqual([9, 12])
  })

  it('parseSteps captures the done-when criterion exactly: trimmed, single line, tight spacing ok', () => {
    // The criterion is echoed verbatim in the dashboard and the build report,
    // so it must be the criterion alone (not the seam line, not padding).
    const intent = [
      '## Steps',
      '',
      '1. [ ] Tight — **done when:**no space after the marker',
      '2. [ ] Padded — **done when:** trailing spaces survive the parse.   ',
      '   - seam: `src/x.ts`',
    ].join('\n')
    const steps = parseSteps(intent)
    expect(steps[0]?.proof?.text).toBe('no space after the marker')
    expect(steps[1]?.proof?.text).toBe('trailing spaces survive the parse.')
    expect(parseSteps(INTENT)[1]?.proof?.text).toBe('the thing works.')
  })

  it('parseSteps reads the comma step form with a clean title — D78 (em-dash-ban)', () => {
    // The scaffold teaches `Title, **done when:**` now that the em dash is out
    // of the prose kit; the marker anchors the split, so a comma inside the
    // title survives, and the legacy dash form parses unchanged beside it.
    const intent = [
      '## Steps',
      '',
      '1. [ ] feat(scope): add a, then b, **done when:** both land',
      '   - seam: `src/x.ts`',
      '2. [ ] Legacy dash — **done when:** still parses',
    ].join('\n')
    const steps = parseSteps(intent)
    expect(steps[0]).toMatchObject({ n: 1, title: 'feat(scope): add a, then b', planned: true })
    expect(steps[0]?.proof?.text).toBe('both land')
    expect(steps[1]?.title).toBe('Legacy dash')
  })

  it('parseSteps reads only the ## Steps section, not roadmap prose', () => {
    const steps = parseSteps(INTENT)
    expect(steps).toHaveLength(3)
    expect(steps[0]).toMatchObject({ n: 1, done: true, title: 'First step', planned: false })
    expect(steps[1]).toMatchObject({ n: 2, done: false, title: 'Second step', planned: true })
    expect(steps[2]).toMatchObject({ n: 3, done: false, title: 'Third step', planned: false })
  })

  it('parseSteps scrapes the optional model recommendation verbatim, per step — D62 (model-recommendation)', () => {
    // The recommendation is advisory prose echoed back to the human, so it must
    // come through verbatim, and only from the step's own block, never a neighbor's.
    const intent = [
      '## Steps',
      '',
      '1. [ ] a — **done when:** ok',
      '   - seam: `a.ts`',
      '   - model: sonnet — mechanical, fully specified',
      '2. [ ] b — **done when:** ok',
      '   - seam: `b.ts`',
    ].join('\n')
    const steps = parseSteps(intent)
    expect(steps[0]?.model).toBe('sonnet — mechanical, fully specified')
    expect(steps[1]?.model).toBe(null)
  })

  it('parseOpenQuestionRows reads each open question with its line, its why, and its lean — D118 (questions-table)', () => {
    const intent = [
      '# Q',
      '',
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (round-lines)**: Where do the round lines go?, *resolve by:* decide | spike | ask',
      '  - *plain:* Otherwise two rounds run together. More here.',
      '  - *lean:* The reply.',
      '- <a id="q2"></a>**Q2 (cli-critic)**: *resolved:* 2026-10-30, allow it',
      '  - *plain:* a resolved question keeps its sub-lines',
      '- Q3: Is a bare opener enough?',
      '  - *plain:* It wraps',
      '    onto a second line.',
      '- <a id="q4"></a>**Q4 (slug-here)**: <the unresolved hole, framed as a question>, *resolve by:* decide',
      '  - *lean:* <the answer>',
      '',
      '## Verdicts',
      '',
    ].join('\n')
    expect(parseOpenQuestionRows(intent)).toEqual([
      {
        id: 'Q1',
        slug: 'round-lines',
        line: 5,
        question: 'Where do the round lines go?',
        why: 'Otherwise two rounds run together. More here.',
        lean: 'The reply.',
        deferred: null,
      },
      { id: 'Q3', slug: null, line: 10, question: 'Is a bare opener enough?', why: 'It wraps onto a second line.', lean: null, deferred: null },
    ])
    expect(parseOpenQuestions(intent)).toBe(2) // the count reads the same rows
  })

  it('parseOpenQuestionRows reads a *deferred:* opener as open and keeps what settles it, its date stripped — D120 (deferred-questions)', () => {
    const intent = [
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (to-answer)**: Which cache?, *resolve by:* decide',
      '- <a id="q2"></a>**Q2 (latency-budget)**: What latency budget do we hold?, *deferred:* 2026-10-31, until step 4\'s latency numbers',
      '- Q3: Is the retry worth it?, *deferred:* until the first week of traffic',
      '- Q4: How wide is the window?, *deferred:*',
      '- Q5: Do we shard?, *deferred:* 2026-10-31 until the load test',
      '- Q6: Was it worth the wait?, *deferred:* 2026-10-01, until step 2, *resolved:* 2026-10-30, yes',
      '- Q7: Which region first?, *deferred:* 2026-10-31, until the pricing question is resolved',
      '',
    ].join('\n')
    const rows = parseOpenQuestionRows(intent)
    expect(rows.map((q) => [q.id, q.question, q.deferred])).toEqual([
      ['Q1', 'Which cache?', null],
      ['Q2', 'What latency budget do we hold?', "until step 4's latency numbers"],
      ['Q3', 'Is the retry worth it?', 'until the first week of traffic'],
      ['Q4', 'How wide is the window?', ''],
      ['Q5', 'Do we shard?', 'until the load test'],
      // Q6 resolved after its deferral; Q7's "resolved" is its until-clause's own word.
      ['Q7', 'Which region first?', 'until the pricing question is resolved'],
    ])
    expect(parseOpenQuestions(intent)).toBe(6) // a deferred question is still open
    expect(questionTotals(rows)).toEqual({ toAnswer: 1, deferred: 5 })
  })

  it('parseOpenQuestionRows keeps the question clean of a *deferred:* tail left beside a *resolve by:* — D120 (deferred-questions)', () => {
    const intent = [
      '## Open questions',
      '',
      '- Q1: Which cache?, *resolve by:* decide, *deferred:* 2026-10-31, until the spike',
      '- Q2: Which store?, *deferred:* 2026-10-31, until the spike, *resolve by:* spike',
      '',
    ].join('\n')
    expect(parseOpenQuestionRows(intent).map((q) => [q.question, q.deferred])).toEqual([
      ['Which cache?', 'until the spike'],
      ['Which store?', 'until the spike'],
    ])
  })

  it('parseOpenQuestionRows defers on the literal marker only: the word in a question, or a marker on a sub-line, changes nothing — D120 (deferred-questions)', () => {
    const intent = [
      '## Open questions',
      '',
      '- Q1: Should deferred tangents count?, *resolve by:* decide',
      '  - *plain:* *deferred:* on a sub-line is talk, not a marker.',
      '- Q2: <the unresolved hole, framed as a question>, *deferred:* until never',
      '',
    ].join('\n')
    const rows = parseOpenQuestionRows(intent)
    expect(rows.map((q) => [q.id, q.deferred])).toEqual([['Q1', null]]) // Q2 is unfilled scaffold
    expect(questionTotals(rows)).toEqual({ toAnswer: 1, deferred: 0 })
  })

  it('questionsPhrase says who acts on the open questions: to answer, deferred, both, or 0 — D120 (deferred-questions)', () => {
    expect(questionsPhrase({ toAnswer: 1, deferred: 2 })).toBe('open questions 1 to answer, 2 deferred')
    expect(questionsPhrase({ toAnswer: 2, deferred: 0 })).toBe('open questions 2 to answer')
    expect(questionsPhrase({ toAnswer: 0, deferred: 2 })).toBe('open questions 2 deferred')
    expect(questionsPhrase({ toAnswer: 0, deferred: 0 })).toBe('open questions 0')
  })

  it('parseOpenQuestions counts only unresolved Q lines', () => {
    expect(parseOpenQuestions(INTENT)).toBe(2) // Q2, Q3; Q1 is resolved
  })

  it('parseOpenQuestions reads multi-digit and indented Q lines but not in-prose mentions', () => {
    const intent = [
      '## Open questions',
      '',
      '- Q10: multi-digit and still open',
      '  - Q2: indented but a real open question',
      'prose about - Q3: embedded, not a question line',
      '- Q4: was answered — resolved',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(2) // Q10 + indented Q2
  })

  it('parseOpenQuestions is unmoved by *plain:*/*lean:* sub-lines under an opener (research/08 R1)', () => {
    // The expanded question form (opener + explanation + proposal) is parser-safe:
    // the counter matches opener lines only, so the sub-lines add zero to the count.
    const intent = [
      '## Open questions',
      '',
      '- Q7: the pack check isn\'t read-only — *resolve by:* decide',
      '  - *plain:* `npm pack --dry-run` runs `prepack`/`prepare` first, so the',
      '    check can rebuild dist/ mid-wave while other slots read those files.',
      '  - *lean:* spawn pack with `--ignore-scripts` instead.',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1)
  })

  it('parseOpenQuestions drops an opener whose *resolved:* marker lands on the opener line, sub-lines and all', () => {
    // Resolution is read from the opener line: the *resolved:* marker must be on
    // the opener for the count to drop: pinning that the still-present
    // *plain:*/*lean:* scaffolding doesn't prevent it, and that a genuinely open
    // neighbor still counts.
    const intent = [
      '## Open questions',
      '',
      '- Q7: *resolved:* 2026-07-18, ignore-scripts',
      '  - *plain:* `npm pack --dry-run` runs `prepack`/`prepare` first.',
      '  - *lean:* spawn pack with `--ignore-scripts` instead.',
      '- Q8: another real open question — *resolve by:* decide',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1) // Q7 resolved, Q8 open
  })

  it('parseOpenQuestions is not resolved by the word "resolved" appearing on a sub-line', () => {
    // The parser tests each opener line in isolation (research/08 R1's noted sharp
    // edge): a *lean:* sub-line that merely discusses "resolved" downstream must
    // not silently drop the opener from the count.
    const intent = [
      '## Open questions',
      '',
      '- Q9: a real open question — *resolve by:* decide',
      '  - *plain:* explains what happens once this gets resolved downstream.',
      '  - *lean:* a proposal, not yet resolved by anyone.',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1)
  })

  it('parseOpenQuestions counts a slugged opener `- Q2 (some-slug): ...` as open (the slug-at-birth form)', () => {
    // The slug-at-birth gloss lands on the opener; the count reads through it so a
    // genuinely open slugged question still registers, sub-lines and all.
    const intent = [
      '## Open questions',
      '',
      '- Q2 (default-waves): should waves default on? — *resolve by:* decide',
      '  - *plain:* the plan leaves the default unstated, so a fresh run guesses.',
      '  - *lean:* default off; opt in per build.',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1)
  })

  it('parseOpenQuestions drops a slugged opener when *resolved:* lands on that opener', () => {
    // Slug on the opener must not shield it from resolution: a *resolved:* marker on
    // the slugged opener drops it, while a slugged open neighbor still counts.
    const intent = [
      '## Open questions',
      '',
      '- Q2 (default-waves): *resolved:* 2026-07-18, default off',
      '  - *lean:* default off; opt in per build.',
      '- Q3 (retry-budget): how many retries? — *resolve by:* decide',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1) // Q2 resolved, Q3 open
  })

  it('parseOpenQuestions counts an anchored opener `- <a id="q2"></a>**Q2 (slug)**: ...` as open', () => {
    // The citation convention gives every build-local number an anchor to link to, so
    // an opener a `[Q2 (default-waves)](#q2)` reference points at is born carrying
    // `<a id="q2"></a>` and bold markers. The counter must read straight through both:
    // an anchored question that stopped counting would silently empty the dashboard.
    const intent = [
      '## Open questions',
      '',
      '- <a id="q2"></a>**Q2 (default-waves)**: should waves default on? — *resolve by:* decide',
      '  - *plain:* the plan leaves the default unstated, so a fresh run guesses.',
      '  - *lean:* default off; opt in per build.',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1)
  })

  it('parseOpenQuestions reads an anchored opener in every partial form, and still drops a resolved one', () => {
    // An intent is hand-edited mid-build, so the three renderings coexist and the
    // anchor and the bold markers arrive independently. Every shape counts, and
    // *resolved:* on the opener still drops it whichever shape it wears.
    const intent = [
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (anchored-and-bold)**: the full form — *resolve by:* decide',
      '- <a id="q2"></a>Q2 (anchored-only): the anchor landed before the bold did',
      '- **Q3 (bold-only)**: the bold landed before the anchor did',
      '- <a id="q4"></a>**Q4 (unslugged)**: no gloss yet, still a hole',
      '- <a id="q5"></a>**Q5 (settled)**: *resolved:* 2026-08-08, default off',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(4) // Q1–Q4 open; Q5 resolved
  })

  it('parseOpenQuestions counts an opener that calls itself "unresolved" (the marker is a whole word)', () => {
    // The malign half of the substring test: a bare /resolved/ matches inside
    // "unresolved", so a hole the human deliberately marked as still open read as
    // settled and left the dashboard. The word boundary is what keeps it visible,
    // and it still drops every shape a real marker wears.
    const intent = [
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (transport-default)**: still unresolved after the spike — *resolve by:* decide',
      '- Q2: unresolved, and unslugged, and still a hole',
      '- Q3: *resolved:* 2026-08-11, native',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(2) // Q1, Q2 open; Q3 resolved
  })

  it('parseOpenQuestions drops an opener whose body is still an unfilled `<...>` fill-in', () => {
    // The scaffold rule, stated rather than inherited: a placeholder body counts as
    // nothing because it is unfilled, not because the word "unresolved" happens to
    // contain "resolved". Note that this fixture carries no "resolved" token at all,
    // so it can only pass by the rule. The rule reads the START of the body, which is
    // what leaves a real question free to mention angle brackets further along.
    const intent = [
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (slug-here)**: <the hole, framed as a question> — *resolve by:* decide',
      '  - *plain:* <what is at stake, in plain words>',
      '- Q2: does a bare `<name>` belong in the seam? — *resolve by:* decide',
    ].join('\n')
    expect(parseOpenQuestions(intent)).toBe(1) // Q1 is scaffold; Q2 is a real question
  })

  it('the real templates/intent.md parses to an open-question count of 0 (the placeholder is uncounted)', () => {
    // The scaffolded Q1 placeholder must never read as an open question: a fresh
    // build showing "open questions 1" would be shipped noise.
    expect(parseOpenQuestions(readTemplate('intent.md'))).toBe(0)
  })

  it('parseParked counts only OPEN [ ] items, not harvested [x], the placeholder, or instructions', () => {
    expect(parseParked(BUILDLOG)).toBe(2)
    expect(parseParked('## Park list\n- (none yet)\n## Harvest\n')).toBe(0)
    expect(parseParked('## Park list\n- [ ] still open\n- [x] already harvested\n## Harvest\n')).toBe(1)
  })

  it('parseLastCheckpoint returns the last step line, short sha intact', () => {
    expect(parseLastCheckpoint(CHECKPOINTS)).toEqual({ n: 1, sha: 'abc1234def' })
    expect(parseLastCheckpoint('baseline x\n')).toBe(null)
  })

  it('parseParked tolerates messy list spacing but not in-prose checkboxes', () => {
    // The park file is hand-edited mid-build; indentation and doubled spaces
    // must still count, while a checkbox quoted inside prose must not.
    const buildLog = [
      '## Park list',
      '',
      '- [ ] plain idea',
      '  - [ ] indented idea',
      '-  [ ] double space after the dash',
      '- [ ]  double space after the box',
      'note - [ ] embedded in prose, not an item',
      '- [x] harvested already',
    ].join('\n')
    expect(parseParked(buildLog)).toBe(4)
  })

  it('parseLastCheckpoint requires a line-start `step`, reads wide spacing and multi-digit steps', () => {
    // Only real checkpoint records count: "redo step N" prose must not
    // become the last checkpoint the dashboard reports.
    const checkpoints = ['baseline deadbeef', 'step 1 abc1111', '  step  12  cafe3333', 'redo step 99 ffff9999'].join(
      '\n'
    )
    expect(parseLastCheckpoint(checkpoints)).toEqual({ n: 12, sha: 'cafe3333' })
  })

  it('lastLedgerSha anchors on the last line of ANY kind — baseline, plan, or step — D66 (oob-commits-surfaced)', () => {
    expect(lastLedgerSha('baseline aaa1111\n')).toBe('aaa1111')
    expect(lastLedgerSha('baseline aaa1111\nplan bbb2222\n')).toBe('bbb2222')
    expect(lastLedgerSha('baseline aaa1111\nplan bbb2222\nstep 1 ccc3333\n')).toBe('ccc3333')
    // A garbled or empty ledger anchors nothing rather than mis-anchoring.
    expect(lastLedgerSha('')).toBe(null)
    expect(lastLedgerSha('redo step 9 ffff9999\n')).toBe(null)
  })
})

describe('markStepDone', () => {
  const MARK = `# T

2. [ ] decoy before the section

## Steps

1. [x] already done
2. [ ] the target
3. [ ] left alone

## Notes

2. [ ] decoy after the section
`

  it('flips only the target step inside ## Steps', () => {
    const out = markStepDone(MARK, 2)
    expect(out).toContain('2. [x] the target')
    // Checkbox-shaped lines outside the section, and other steps inside it,
    // must survive untouched; this is bookkeeping, not a rewrite.
    expect(out).toContain('2. [ ] decoy before the section')
    expect(out).toContain('2. [ ] decoy after the section')
    expect(out).toContain('3. [ ] left alone')
  })

  it('is a no-op when the step is already done or absent', () => {
    expect(markStepDone(MARK, 1)).toBe(MARK)
    expect(markStepDone(MARK, 7)).toBe(MARK)
  })

  it('finds the section even with trailing whitespace on the heading', () => {
    expect(markStepDone('## Steps  \n1. [ ] a\n', 1)).toContain('1. [x] a')
  })
})

describe('orient next-move inference — D15 (one-next-move)', () => {
  it('DESIGN with the next step planned → /plumbbob:build that step, with a revise hint', () => {
    const next = orient({ ...base }).next
    expect(next).toContain('/plumbbob:build')
    expect(next).toContain('step 2')
    expect(next).toContain('/plumbbob:step') // ...or revise it first
  })

  it('DESIGN with the next step unplanned → /plumbbob:step', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] done one — **done**\n2. [ ] just a rough idea\n'
    expect(orient({ ...base, intent }).next).toContain('/plumbbob:step')
  })

  it('an in-flight step (BUILD) → finish it with /plumbbob:verify', () => {
    expect(orient({ ...base, inFlight: 2 }).next).toContain('/plumbbob:verify')
  })

  it('all planned steps done, nothing parked → offers plan-next AND finish-up', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n'
    const buildLog = '## Park list\n- (none yet)\n## Harvest\n'
    const next = orient({ ...base, intent, buildLog }).next
    expect(next).toContain('/plumbbob:step') // just-in-time: plan the next step
    expect(next).toContain('/plumbbob:finish') // ...or finish up if truly done
    // With nothing parked there is no harvest preamble: the move leads with
    // finishing up, not with an empty harvest.
    expect(next).toMatch(/^finish up/)
  })

  it('all planned steps done with parked items → leads with /plumbbob:harvest', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n2. [x] b — **done**\n'
    // The count and plural read back to the human, so pin the exact phrasing.
    expect(orient({ ...base, intent }).next).toContain('harvest 2 parked ideas — `/plumbbob:harvest`; then ')
  })

  it('a single parked item reads singular', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n'
    const buildLog = '## Park list\n- [ ] one idea\n## Harvest\n'
    expect(orient({ ...base, intent, buildLog }).next).toContain('harvest 1 parked idea — `/plumbbob:harvest`; then ')
  })

  it('no steps at all → plan the first step', () => {
    expect(orient({ ...base, intent: '# T\n' }).next).toContain('plan the first step')
  })

  it('a spike in progress points at its close-out', () => {
    expect(orient({ ...base, spiking: true }).next).toContain('spike done')
  })
})

describe('orient derived fields', () => {
  it('phase derives from the spike marker, then the in-flight step, then the boundary', () => {
    expect(orient({ ...base }).phase).toBe('DESIGN')
    expect(orient({ ...base, inFlight: 2 }).phase).toBe('BUILD')
    expect(orient({ ...base, spiking: true }).phase).toBe('SPIKE')
    expect(orient({ ...base, spiking: true, inFlight: 2 }).phase).toBe('SPIKE') // spike wins
  })

  it("nextLike carries the target step's like paths, and is empty without a like line", () => {
    const intent = '# T\n\n## Steps\n\n1. [ ] a\n   - seam: `src/a.ts`\n   - like: `src/throttle.ts`, `src/bucket.ts`\n2. [ ] b\n   - seam: `src/b.ts`\n'
    expect(orient({ ...base, intent }).nextLike).toEqual(['src/throttle.ts', 'src/bucket.ts'])
    expect(orient({ ...base, intent, requested: one(2) }).nextLike).toEqual([])
    expect(orient({ ...base }).nextLike).toEqual([])
  })

  it('nextSeam is empty when the next step declares no seam', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n2. [ ] rough idea\n'
    expect(orient({ ...base, intent }).nextSeam).toEqual([])
  })
})

describe('formatOrientation', () => {
  it('renders title, state, markers, counts, and the next move', () => {
    const out = formatOrientation(orient({ ...base }))
    expect(out).toContain('My Feature')
    expect(out).toContain('[DESIGN]')
    expect(out).toContain('✓ 1')
    expect(out).toContain('▸ 2')
    expect(out).toContain('← next')
    expect(out).toContain('1/3 done')
    expect(out).toContain('step 1 · abc1234')
    expect(out).toContain('parked 2 of 2 open · open questions 2 to answer')
    expect(out).toContain('next →')
  })

  it('surfaces the next undone step\'s done-when, seam, and model so the human can review it', () => {
    const out = formatOrientation(orient({ ...base }))
    expect(out).toContain('proof: the thing works.')
    expect(out).toContain('seam: src/b.ts')
    expect(out).toContain('model: sonnet — mechanical')
  })

  it('renders a like row under the seam only when the step names an exemplar', () => {
    const intent = '# T\n\n## Steps\n\n1. [ ] a\n   - seam: `src/a.ts`\n   - like: `src/throttle.ts`, `src/bucket.ts`\n   - proof: `true` passes\n'
    const out = formatOrientation(orient({ ...base, intent }))
    expect(out).toContain('        proof: `true` passes\n        seam: src/a.ts\n        like: src/throttle.ts, src/bucket.ts\n')
    expect(formatOrientation(orient({ ...base, intent: intent.replace('`src/throttle.ts`, `src/bucket.ts`', '') }))).not.toContain('like:')
    expect(formatOrientation(orient({ ...base }))).not.toContain('like:')
  })

  it('renders the whole dashboard exactly', () => {
    // The dashboard IS the interface: layout, markers, blank lines, and the
    // 7-char sha are what the human reads, so pin the rendering verbatim.
    expect(formatOrientation(orient({ ...base }))).toBe(
      [
        'PlumbBob — My Feature   [DESIGN]',
        '',
        '  steps  1/3 done',
        '  ✓ 1  First step',
        '  ▸ 2  Second step   ← next',
        '        proof: the thing works.',
        '        seam: src/b.ts',
        '        model: sonnet — mechanical',
        '    3  Third step',
        '',
        'last checkpoint  step 1 · abc1234',
        'parked 2 of 2 open · open questions 2 to answer',
        '',
        'next → build step 2 — `/plumbbob:build` (or `/plumbbob:step` to revise it first)',
      ].join('\n')
    )
  })

  it('a rough next step shows no done-when, seam, or model detail', () => {
    // "Only what's present": a rough step must not render empty detail rows.
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n2. [ ] rough idea\n'
    const out = formatOrientation(orient({ ...base, intent }))
    expect(out).not.toContain('done when:')
    expect(out).not.toContain('seam:')
    expect(out).not.toContain('model:')
  })

  it('a multi-file seam joins with commas', () => {
    const intent = '# T\n\n## Steps\n\n1. [x] a — **done**\n2. [ ] b — **done when:** works.\n   - seam: `src/a.ts`, `src/b.ts`\n'
    expect(formatOrientation(orient({ ...base, intent }))).toContain('seam: src/a.ts, src/b.ts')
  })

  it('surfaces out-of-band commits as one neutral line, just under the checkpoint — D66 (oob-commits-surfaced)', () => {
    // The count reads back to the human, so pin the phrasing and its placement:
    // the reconciliation note belongs with the ledger it reconciles.
    const out = formatOrientation(orient({ ...base, outOfBand: 3 }))
    expect(out).toContain('last checkpoint  step 1 · abc1234\n3 commits since the last checkpoint landed outside plumbbob\'s ledger.\nparked')
  })

  it('reads a single out-of-band commit as singular', () => {
    expect(formatOrientation(orient({ ...base, outOfBand: 1 }))).toContain(
      '1 commit since the last checkpoint landed outside plumbbob\'s ledger.',
    )
  })

  it('prints no reconciliation line when nothing landed out of band', () => {
    // The line appears only when the count is positive: a clean ledger stays quiet.
    expect(formatOrientation(orient({ ...base, outOfBand: 0 }))).not.toContain('outside plumbbob')
  })

  it('empty inputs degrade to placeholders, never throw', () => {
    const out = formatOrientation(
      orient({ intent: '', buildLog: '', checkpoints: '', inFlight: null, spiking: false, requested: null, outOfBand: 0, waiting: null }),
    )
    expect(out).toContain('PlumbBob — (untitled)   [DESIGN]')
    expect(out).toContain('  (no steps planned yet)')
    expect(out).toContain('last checkpoint  none yet')
    expect(out).toContain('parked 0 · open questions 0')
    expect(out).toContain('plan the first step')
  })
})

describe('parseRequestedStep', () => {
  it('reads a bare step number, ignoring flags around it', () => {
    expect(parseRequestedStep('22')).toEqual(one(22))
    expect(parseRequestedStep('  22 --auto')).toEqual(one(22))
    expect(parseRequestedStep('--auto 22')).toEqual(one(22))
  })

  it('reads a range or a list as the steps it names, the way the turn hook reads it — D16 (list-reading)', () => {
    expect(parseRequestedStep('1-3')).toEqual([{ from: 1, to: 3 }])
    expect(parseRequestedStep('22-24 --auto')).toEqual([{ from: 22, to: 24 }])
    expect(parseRequestedStep('20,5-9')).toEqual([{ from: 20, to: 20 }, { from: 5, to: 9 }])
    expect(parseRequestedStep('20, 5-9')).toEqual([{ from: 20, to: 20 }, { from: 5, to: 9 }])
  })

  it('parses no ask to null', () => {
    expect(parseRequestedStep(null)).toBe(null)
    expect(parseRequestedStep('')).toBe(null)
    expect(parseRequestedStep('--auto')).toBe(null)
    // A host that never substitutes the invocation passes the placeholder
    // through literally; that must degrade to "no ask", not a step.
    expect(parseRequestedStep('$ARGUMENTS')).toBe(null)
    expect(parseRequestedStep('0')).toBe(null)
    expect(parseRequestedStep('5-3')).toBe(null) // a range that does not parse asks for nothing
  })
})

describe('rangeStart — D16 (list-reading)', () => {
  const steps = (done: ReadonlyArray<number>, order: ReadonlyArray<number>) =>
    order.map((n) => ({ n, title: `Step ${n}`, done: done.includes(n), planned: true, proof: null, model: null, line: n }))

  it('starts a range at its first undone step in build order, however it is written', () => {
    const ordered = steps([], [20, 5, 6, 7, 8, 9])
    expect(rangeStart(ordered, [{ from: 5, to: 9 }, { from: 20, to: 20 }])).toBe(20)
    expect(rangeStart(ordered, [{ from: 20, to: 20 }, { from: 5, to: 9 }])).toBe(20)
    expect(rangeStart(steps([20, 5], [20, 5, 6, 7, 8, 9]), [{ from: 5, to: 9 }, { from: 20, to: 20 }])).toBe(6)
  })

  it('falls back to its first step in build order once every one has landed, then to the number typed', () => {
    expect(rangeStart(steps([1, 2, 3], [3, 1, 2]), [{ from: 1, to: 3 }])).toBe(3)
    expect(rangeStart(steps([], [1, 2, 3]), [{ from: 9, to: 12 }])).toBe(9)
    expect(rangeStart(steps([], [1, 2]), [])).toBeNull()
  })
})

describe('parseDetailStep', () => {
  it("reads the step a detail file's header names", () => {
    expect(parseDetailStep('# Detail · Step 2 · Add the farewell module\n\n## Summary\n\nDone.')).toBe(2)
    expect(parseDetailStep('\n# Detail · Step 14 · fix(step): mention Step 3 in passing\n')).toBe(14)
  })

  it('reads no step off a plan header, a missing header, or a header past the first line', () => {
    expect(parseDetailStep('# Detail · Plan · Checkpoint test\n\n## Recommendation\n\nApprove it.')).toBe(null)
    expect(parseDetailStep('## Summary\n\nStep 2 is done.')).toBe(null)
    expect(parseDetailStep('notes\n# Detail · Step 2 · Late header')).toBe(null)
    expect(parseDetailStep('')).toBe(null)
  })
})

describe('normalizeDetailHeadings', () => {
  it('puts a blank line between a heading and the body that runs into it, and before the next heading', () => {
    const tight = '## 1 First\nThe story.\n## 2 Second\nMore.\n## Recommendation\nApprove it.\n'
    expect(normalizeDetailHeadings(tight)).toBe(
      '## 1 First\n\nThe story.\n\n## 2 Second\n\nMore.\n\n## Recommendation\n\nApprove it.\n',
    )
  })

  it('leaves a detail that already has its blank lines exactly as it was', () => {
    const clean = '# Detail · Step 2 · Title\n\n── recap · step 2 of 3 ──\nproof        met\n\n## Summary\n\nDone.\n\n## 1 First\n\nThe story.\n'
    expect(normalizeDetailHeadings(clean)).toBe(clean)
    expect(normalizeDetailHeadings(normalizeDetailHeadings('## 1 First\nThe story.'))).toBe('## 1 First\n\nThe story.')
    expect(normalizeDetailHeadings('')).toBe('')
  })

  it('leaves a heading-shaped line inside a fenced block alone', () => {
    const fenced = '## 1 First\n\n```markdown\n## 2 not a heading\ntext\n```\nAfter the fence.\n'
    expect(normalizeDetailHeadings(fenced)).toBe(fenced)
    const tilde = '~~~\n# comment\nbody\n~~~\n'
    expect(normalizeDetailHeadings(tilde)).toBe(tilde)
  })

  it('keeps a longer fence open past a shorter fence line, and gaps a fence that opens right under a heading', () => {
    const nested = '````\n```\n## inside\nbody\n```\n````\n'
    expect(normalizeDetailHeadings(nested)).toBe(nested)
    expect(normalizeDetailHeadings('## 1 First\n```\ncode\n```\n')).toBe('## 1 First\n\n```\ncode\n```\n')
  })

  it('does not take a hash that is not a heading for one', () => {
    const prose = 'Use #hashtags freely.\n#nospace\nindented code:\n\n    # not a heading\n'
    expect(normalizeDetailHeadings(prose)).toBe(prose)
  })
})

describe('orient with an explicitly requested step', () => {
  // The whole point: an explicit `/plumbbob:build <n>` must never share the context
  // with a rival `next → build step <m>` line, whatever the plan says.
  it('the request outranks the derived suggestion and names what it skips', () => {
    // Step 3 is both a jump past undone step 2 and still rough: both notes
    // ride in one parenthetical rather than fighting for the line.
    expect(orient({ ...base, requested: one(3) }).next).toBe(
      'build step 3 — explicitly requested (skips 1 undone step; still unplanned: `/plumbbob:step` it first)',
    )
  })

  it('a request agreeing with the next undone step still reads as requested', () => {
    expect(orient({ ...base, requested: one(2) }).next).toBe('build step 2 — explicitly requested')
  })

  it('a request for a checkpointed step says so instead of pointing elsewhere', () => {
    expect(orient({ ...base, requested: one(1) }).next).toBe('build step 1 — explicitly requested (already checkpointed)')
  })

  it('a request outside the plan asks for a report, and repoints nothing', () => {
    const o = orient({ ...base, requested: one(9) })
    expect(o.next).toBe('step 9 is not in the plan (3 steps planned) — report the mismatch rather than guess')
    expect(o.requested).toBe(null)
    expect(o.nextProof).toBe('the thing works.') // detail stays with the next undone step
  })

  it('detail rows repoint at the requested step', () => {
    const o = orient({ ...base, requested: one(1) })
    expect(o.requested).toBe(1)
    expect(o.nextSeam).toEqual(['src/a.ts'])
    expect(o.nextProof).toBe(null) // step 1 carries no done-when of its own
  })

  it('a request matching the in-flight step keeps the finish move', () => {
    expect(orient({ ...base, requested: one(2), inFlight: 2 }).next).toContain('finish step 2')
  })

  it('a request colliding with a different in-flight step surfaces the collision', () => {
    expect(orient({ ...base, requested: one(3), inFlight: 2 }).next).toBe(
      'build step 3 — explicitly requested (step 2 is still in flight: `/plumbbob:verify` it or `/plumbbob:abandon` it first)',
    )
  })

  it('a spike still closes first; the request rides behind it', () => {
    expect(orient({ ...base, requested: one(3), spiking: true }).next).toBe(
      'close the spike — `plumbbob spike done`; then build step 3 (explicitly requested)',
    )
  })
})

describe('formatOrientation with an explicitly requested step', () => {
  it('moves the one arrow to the requested row, exactly', () => {
    // One arrow, always: the requested step takes the marker and the derived
    // next step loses it, so the dashboard never argues with the invocation.
    expect(formatOrientation(orient({ ...base, requested: one(3) }))).toBe(
      [
        'PlumbBob — My Feature   [DESIGN]',
        '',
        '  steps  1/3 done',
        '  ✓ 1  First step',
        '    2  Second step',
        '  ▸ 3  Third step   ← requested',
        '',
        'last checkpoint  step 1 · abc1234',
        'parked 2 of 2 open · open questions 2 to answer',
        '',
        'next → build step 3 — explicitly requested (skips 1 undone step; still unplanned: `/plumbbob:step` it first)',
      ].join('\n'),
    )
  })

  it('a requested checkpointed step keeps its ✓ and takes the arrow', () => {
    const out = formatOrientation(orient({ ...base, requested: one(1) }))
    expect(out).toContain('✓ 1  First step   ← requested')
    expect(out).toContain('seam: src/a.ts')
    expect(out).not.toContain('← next')
  })

  it('an out-of-plan request leaves the ← next marker in place', () => {
    const out = formatOrientation(orient({ ...base, requested: one(9) }))
    expect(out).toContain('▸ 2  Second step   ← next')
    expect(out).toContain('step 9 is not in the plan')
  })
})

describe('the readout rows', () => {
  it('parseSteps records each step\'s line, so a pointer can name where to read it', () => {
    // The `## Steps` heading is line 8 of INTENT, so the first opener is line 10.
    const steps = parseSteps(INTENT)
    expect(steps.map((s) => s.line)).toEqual([10, 12, 15])
    expect(INTENT.split('\n')[9]).toContain('1. [x] First step')
  })

  it('parseConstraintCount reads the declared constraints, in any glossed form', () => {
    const intent = `## Constraints

- <a id="c1"></a>**C1 (no-new-deps)**: no new dependencies.
- C2 (markdown-only): it reads as plain text too.
  - a sub-line that is not its own constraint

## Steps
`
    expect(parseConstraintCount(intent)).toBe(2)
    expect(parseConstraintCount('# no section here')).toBe(0)
  })

  it('parseRecap attaches an indented `- ` item and a `→ ` pointer to the row above', () => {
    const detail = [
      '── recap · step 2 of 3 ──',
      'constraints  bent: C1 (no-new-deps), a dep rode in',
      '             - C2 (markdown-only), the fence lost its rails',
      '             → .plumbbob/detail.md',
      'proof        met',
      '',
    ].join('\n')
    const parsed = parseRecap(detail)
    expect(parsed?.rows.constraints?.items).toEqual(['C2 (markdown-only), the fence lost its rails'])
    expect(parsed?.rows.constraints?.pointer).toBe('.plumbbob/detail.md')
    // The next label ends the previous row: a stray continuation cannot attach to it.
    expect(parsed?.rows['proof']?.items).toBeUndefined()
  })

  it('parseRecap reads the collapsed count form as green', () => {
    const detail = ['── recap · step 2 of 3 ──', 'decisions    5 of 5 honored', 'constraints  5 of 5 honored', ''].join('\n')
    expect(parseRecap(detail)?.rows.decisions?.verdict).toBe('true')
    expect(parseRecap(detail)?.rows.constraints?.verdict).toBe('true')
  })

  it('summaryCheckRow sizes a green gate by count and names what a narrowed run left out', () => {
    const ok = summaryCheckRow({ ok: true, checks: [{ name: 'lint', ok: true }, { name: 'test', ok: true }] })
    expect(ok.evidence).toBe('green: 2 of 2 checks')
    const narrowed = summaryCheckRow({
      ok: true,
      checks: [{ name: 'lint', ok: true }, { name: 'test', ok: true, skipped: true }],
    })
    expect(narrowed.evidence).toBe('green: 1 of 2 checks · without test')
  })

  it('summaryCheckRow points a single failing slot at its raw output, falling back to the summary', () => {
    const named = summaryCheckRow({ ok: false, checks: [{ name: 'types', ok: false, output_file: 'types.json' }] })
    expect(named).toMatchObject({ verdict: 'failing', evidence: 'red: types failing', pointer: '.check/types.json' })
    const unnamed = summaryCheckRow({ ok: false, checks: [{ name: 'refs', ok: false, output_file: null }] })
    expect(unnamed.pointer).toBe('.check/summary.json')
  })

  it('seamRowFromDiff sizes green by the declared tokens touched, and vanishes with nothing to measure', () => {
    expect(seamRowFromDiff(['src/a.ts'], ['src/a.ts', 'src/b.ts'])?.evidence).toBe('held: 1 of 2 declared, no strays')
    expect(seamRowFromDiff([], ['src/a.ts'])).toBe(null)
    expect(seamRowFromDiff(['src/a.ts'], [])).toBe(null)
  })

  it('seamRowFromDiff states the size of a stray and lets the paths be the evidence', () => {
    expect(seamRowFromDiff(['src/x.ts'], ['src/a.ts'])).toMatchObject({ evidence: 'strayed: 1 path outside the seam', pointer: 'src/x.ts' })
    expect(seamRowFromDiff(['src/x.ts', 'src/y.ts'], ['src/a.ts'])).toMatchObject({
      evidence: 'strayed: 2 paths outside the seam',
      items: ['src/x.ts', 'src/y.ts'],
    })
  })

  it('spentRowValue reads elapsed, turns, the gate, and the accrued counters', () => {
    expect(
      spentRowValue({
        startedAt: '2026-09-02T10:00:00.000Z',
        landedAt: '2026-09-02T11:28:00.000Z',
        now: Date.parse('2026-09-02T12:00:00.000Z'),
        turns: 3,
        redChecks: 0,
        gateMs: 63_400,
        driftWarnings: 0,
      }),
    ).toBe('88 min · 3 turns · 63s gate · green first run')
  })

  it('spentRowValue runs the clock to now while the step is open, and vanishes with nothing to count', () => {
    const open = spentRowValue({
      startedAt: '2026-09-02T10:00:00.000Z',
      now: Date.parse('2026-09-02T13:05:00.000Z'),
      turns: null,
      redChecks: 1,
      gateMs: null,
      driftWarnings: 2,
    })
    expect(open).toBe('3h 5m · 1 red run · 2 drift warnings')
    expect(spentRowValue({ now: Date.now(), turns: null, redChecks: 0, gateMs: null, driftWarnings: 0 })).toBe(null)
  })

  it('recapLines collapses the green rows and lays the continuations under their row', () => {
    const lines = recapLines(
      {
        check: { verdict: 'true', word: 'green', evidence: 'green: 3 of 3 checks' },
        proof: { verdict: 'true', word: 'met', evidence: 'met: the criterion, at length' },
        decisions: { verdict: 'true', word: 'honored', evidence: 'honored: D1 (one), D2 (two)' },
        constraints: { verdict: 'failing', word: 'bent', evidence: 'bent: C1 (no-new-deps)', items: ['C2 (markdown-only)'], pointer: '.plumbbob/detail.md' },
      },
      { diff: '+10 -2 across 1 file', spent: '3 turns', constraints: 5 },
    )
    expect(lines).toEqual([
      'check        green: 3 of 3 checks',
      'proof        met',
      'decisions    2 of 2 honored',
      'constraints  bent: C1 (no-new-deps)',
      '             - C2 (markdown-only)',
      '             → .plumbbob/detail.md',
      'diff         +10 -2 across 1 file',
      'spent        3 turns',
    ])
  })

  it('recapLines is empty when no row survived, so the caller can drop the fence and its label', () => {
    expect(recapLines({}, { diff: null, spent: null, constraints: 0 })).toEqual([])
  })
})

// INTENT with a build order putting step 3 ahead of step 2: what the plan
// reads once `plumbbob order 3 2` has run against it.
const ORDERED = `${INTENT}
## Build order

3, 2
`

describe('the build order', () => {
  it('parseBuildOrder reads the comma line, tolerating spaces and a trailing comma', () => {
    expect(parseBuildOrder('## Build order\n\n 3 ,2, 10,\n')).toEqual([3, 2, 10])
    expect(parseBuildOrder(ORDERED)).toEqual([3, 2])
  })

  it('parseBuildOrder returns [] with no section, an empty one, or guidance alone', () => {
    expect(parseBuildOrder(INTENT)).toEqual([])
    expect(parseBuildOrder('## Build order\n\n')).toEqual([])
    expect(parseBuildOrder('## Build order\n\n*(the sequence, such as `1, 2, 3`)*\n')).toEqual([])
    // The scaffold ships the section with guidance only, so a fresh build reads
    // in document order.
    expect(parseBuildOrder(readTemplate('intent.md'))).toEqual([])
  })

  it('parseBuildOrder reads the first numeric line only, verbatim, repeats and unknowns included', () => {
    expect(parseBuildOrder('## Build order\n\n2, 2, 9\n3\n\n## Open questions\n')).toEqual([2, 2, 9])
  })

  // Seven planned steps and an empty build order, for a line to be appended to.
  const SEVEN = ['## Steps', '', ...[1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. [ ] s${n}, **done when:** ok`), '', '## Build order', '', ''].join('\n')

  it('parseBuildOrder spells a span out in place, with or without a space after each comma', () => {
    expect(parseBuildOrder(`${SEVEN}1, 6, 2-4, 7, 5\n`)).toEqual([1, 6, 2, 3, 4, 7, 5])
    expect(parseBuildOrder(`${SEVEN}1,6,2-4,7,5,\n`)).toEqual([1, 6, 2, 3, 4, 7, 5])
  })

  it('parseBuildOrder stops a span past the plan at its first unknown, and reads a backward span as no order', () => {
    expect(parseBuildOrder(`${SEVEN}6, 2-100000\n`)).toEqual([6, 2, 3, 4, 5, 6, 7, 8])
    expect(parseBuildOrder(`${SEVEN}4-2, 1\n`)).toEqual([])
  })

  it('setBuildOrder replaces a hand-written line that holds a span', () => {
    const replaced = setBuildOrder(`${SEVEN}1, 6, 2-4, 7, 5\n`, [6, 1])
    expect(replaced).toContain('## Build order\n\n6, 1\n')
    expect(replaced).not.toContain('2-4')
  })

  it('orderSteps puts the landed steps the line leaves out first, then the listed steps, then the undone rest', () => {
    const steps = parseSteps(INTENT)
    // Step 1 landed before the line was written, so it reads as built ahead of it.
    expect(orderSteps(steps, [3]).map((s) => s.n)).toEqual([1, 3, 2])
    expect(orderSteps(steps, [3, 2]).map((s) => s.n)).toEqual([1, 3, 2])
  })

  it('orderSteps keeps an omitted undone step after the line, and a listed landed step in its place', () => {
    const cleared = parseSteps(INTENT.replace('1. [x]', '1. [ ]'))
    expect(orderSteps(cleared, [3]).map((s) => s.n)).toEqual([3, 1, 2])
    expect(orderSteps(parseSteps(INTENT), [3, 1]).map((s) => s.n)).toEqual([3, 1, 2])
  })

  it('orderSteps drops an unknown number, keeps the first of a repeat, and is the identity for an empty order', () => {
    const steps = parseSteps(INTENT)
    expect(orderSteps(steps, [9, 3, 3]).map((s) => s.n)).toEqual([1, 3, 2])
    expect(orderSteps(steps, [9]).map((s) => s.n)).toEqual([1, 2, 3])
    expect(orderSteps(steps, [])).toEqual(steps)
    // The steps themselves are untouched: only the sequence moves.
    expect(orderSteps(steps, [3, 2])[1]).toBe(steps[2])
  })

  it('parseOrderedSteps merges the two reads', () => {
    expect(parseOrderedSteps(ORDERED).map((s) => s.n)).toEqual([1, 3, 2])
    expect(parseOrderedSteps(INTENT).map((s) => s.n)).toEqual([1, 2, 3])
  })

  it('skippedBefore counts the undone steps ahead in build order, not the lower numbers', () => {
    const ordered = parseOrderedSteps(ORDERED)
    expect(skippedBefore(ordered, 2).map((s) => s.n)).toEqual([3])
    expect(skippedBefore(ordered, 3)).toEqual([])
    expect(skippedBefore(ordered, 9)).toEqual([])
  })

  it('remainingOrder is the undone sequence when it departs from document order, else empty', () => {
    const steps = parseSteps(INTENT)
    expect(remainingOrder(steps, [3, 2], null)).toEqual([3, 2])
    expect(remainingOrder(steps, [], null)).toEqual([])
    expect(remainingOrder(steps, [2, 3], null)).toEqual([]) // the numbering already carries it
    // With step 3 in flight and excluded, nothing is left to re-sequence.
    expect(remainingOrder(steps, [3, 2], 3)).toEqual([])
  })

  it('buildOrderPhrase writes the sequence the Order row shows, capping it and folding the rest to a count — D111 (state-table)', () => {
    // The label is the table row's now, so the phrase is the sequence alone.
    expect(buildOrderPhrase([7, 8, 5, 10, 6, 9, 11], 5)).toBe('7, 8, 5, 10, 6 (and 2 more)')
    expect(buildOrderPhrase([7, 8], 5)).toBe('7, 8')
    expect(buildOrderPhrase([7, 8, 5, 10, 6, 9, 11])).toBe('7, 8, 5, 10, 6, 9, 11')
    expect(buildOrderPhrase([])).toBe('')
  })

  it('setBuildOrder opens the section right after ## Steps when the plan has none', () => {
    expect(setBuildOrder(INTENT, [3, 2])).toContain('3. [ ] Third step\n\n## Build order\n\n3, 2\n\n## Open questions')
    // No ## Steps at all: the section lands at the end.
    expect(setBuildOrder('# T\n', [3, 2])).toBe('# T\n\n## Build order\n\n3, 2\n')
  })

  it('setBuildOrder replaces the line in place, and fills a section that holds guidance only', () => {
    const replaced = setBuildOrder(ORDERED, [2, 3])
    expect(replaced).toContain('## Build order\n\n2, 3\n')
    expect(replaced).not.toContain('3, 2')
    const guided = '# T\n\n## Steps\n\n1. [ ] a\n\n## Build order\n\n*(guidance)*\n\n## Open questions\n'
    expect(setBuildOrder(guided, [1])).toBe('# T\n\n## Steps\n\n1. [ ] a\n\n## Build order\n\n*(guidance)*\n\n1\n\n## Open questions\n')
  })

  it('clearBuildOrder drops the line, drops an emptied section, and leaves a plan with no line alone', () => {
    expect(clearBuildOrder(ORDERED)).toBe(INTENT)
    const guided = '# T\n\n## Steps\n\n1. [ ] a\n\n## Build order\n\n*(guidance)*\n\n1\n\n## Open questions\n'
    expect(clearBuildOrder(guided)).toBe('# T\n\n## Steps\n\n1. [ ] a\n\n## Build order\n\n*(guidance)*\n\n## Open questions\n')
    expect(clearBuildOrder(INTENT)).toBe(INTENT)
  })

  it('the next move follows the build order', () => {
    // Step 3 carries no done-when, so the move is to plan it: the order put it first.
    expect(orient({ ...base, intent: ORDERED }).next).toBe('plan step 3 — `/plumbbob:step`')
  })

  it('points a requested range at its first undone step in build order, not its first number', () => {
    // Step 1 is done and the order runs 3 before 2, so `1-3` starts at 3.
    expect(orient({ ...base, intent: ORDERED, requested: parseRequestedStep('1-3') }).requested).toBe(3)
    expect(orient({ ...base, intent: ORDERED, requested: parseRequestedStep('2,3') }).requested).toBe(3)
    // Document order: the same range starts at 2, its first undone step.
    expect(orient({ ...base, requested: parseRequestedStep('1-3') }).requested).toBe(2)
    expect(orient({ ...base, requested: parseRequestedStep('3,2') }).requested).toBe(2)
  })

  it("a requested step's skip count reads the build order", () => {
    expect(orient({ ...base, intent: ORDERED, requested: one(2) }).next).toBe(
      'build step 2 — explicitly requested (skips 1 undone step)',
    )
    expect(orient({ ...base, intent: ORDERED, requested: one(3) }).next).toBe(
      'build step 3 — explicitly requested (still unplanned: `/plumbbob:step` it first)',
    )
  })

  it('renders the whole dashboard exactly with a build order row', () => {
    // The marker follows the order, the step block keeps document order, and
    // the row sits between the checkpoint and the counts.
    expect(formatOrientation(orient({ ...base, intent: ORDERED }))).toBe(
      [
        'PlumbBob — My Feature   [DESIGN]',
        '',
        '  steps  1/3 done',
        '  ✓ 1  First step',
        '    2  Second step',
        '  ▸ 3  Third step   ← next',
        '',
        'last checkpoint  step 1 · abc1234',
        'build order  3, 2',
        'parked 2 of 2 open · open questions 2 to answer',
        '',
        'next → plan step 3 — `/plumbbob:step`',
      ].join('\n'),
    )
  })

  it('the build order row vanishes when the order is the numbering', () => {
    const out = formatOrientation(orient({ ...base, intent: `${INTENT}\n## Build order\n\n2, 3\n` }))
    expect(out).not.toContain('build order')
    expect(out).toContain('▸ 2  Second step   ← next')
  })
})

describe('the dashboard ranges block', () => {
  // Twelve steps cut the way the presentation spec's running example cuts them.
  const RANGED = [
    '# Ranged',
    '',
    '## Steps',
    '',
    ...Array.from({ length: 12 }, (_, i) => `${i + 1}. [ ] Step ${i + 1}, **done when:** it works`),
    '',
    '## Build ranges',
    '',
    'Five commands drive the build.',
    '',
    "1. `/plumbbob:build 1`, **stop:** at step 1's pause, approve the schema before anything writes to it",
    '   - model: opus',
    '2. `/plumbbob:build 2-5`, **stop:** review the parser before the renderers build on it',
    '   - model: opus',
    '3. `/plumbbob:build 6-9`, **stop:** review the card on a live boundary before the skills teach it',
    '   - model: opus',
    "4. `/plumbbob:build 10`, **stop:** at step 10's pause, pick the label the docs will name",
    '   - model: fable',
    '5. `/plumbbob:build 11-12`, **stop:** the final read of the docs, then `/plumbbob:finish`',
    '   - model: opus',
    '',
  ].join('\n')

  /** RANGED with the steps in `done` ticked. */
  const ranged = (done: ReadonlyArray<number>, intent = RANGED): string =>
    done.reduce((text, n) => text.replace(`${n}. [ ]`, `${n}. [x]`), intent)

  /** The dashboard for a plan, at the boundary, nothing parked. */
  const dashboard = (intent: string, extra: Partial<OrientInput> = {}) =>
    formatOrientation(orient({ ...base, intent, buildLog: '', checkpoints: 'step 5 1a2b3c4d\n', ...extra }))

  it('renders the block beneath the steps exactly, and names the range in next →', () => {
    const out = dashboard(ranged([1, 2, 3, 4, 5]))
    expect(out.slice(out.indexOf('  ranges'))).toBe(
      [
        '  ranges  2 of 5 done',
        '  ✓ 1  /plumbbob:build 1 · opus',
        '  ✓ 2  /plumbbob:build 2-5 · opus',
        '  ▸ 3  /plumbbob:build 6-9 · opus   ← next',
        '        stop: review the card on a live boundary before the skills teach it',
        "    4  /plumbbob:build 10 · fable",
        "        stop: at step 10's pause, pick the label the docs will name",
        '    5  /plumbbob:build 11-12 · opus',
        '        stop: the final read of the docs, then `/plumbbob:finish`',
        '',
        'last checkpoint  step 5 · 1a2b3c4',
        'parked 0 · open questions 0',
        '',
        'next → run range 3 of 5 — `/plumbbob:run` (steps 6-9)',
      ].join('\n'),
    )
    // The block sits under the step list, a blank line between.
    expect(out).toContain('  ▸ 6  Step 6   ← next\n        proof: it works\n    7  Step 7')
    expect(out).toContain('   12  Step 12\n\n  ranges  2 of 5 done')
  })

  it('names what is left of the range in next →, and drops the model for a range with none', () => {
    expect(dashboard(ranged([1, 2, 3, 4, 5, 6, 7]))).toContain('next → run range 3 of 5 — `/plumbbob:run` (steps 8-9)')
    expect(dashboard(ranged([1, 2, 3, 4, 5, 6, 7, 8]))).toContain('next → run range 3 of 5 — `/plumbbob:run` (step 9)')
    expect(dashboard(ranged([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toContain('next → run range 4 of 5 — `/plumbbob:run` (step 10 to its pause)')
    const plainModel = ranged([1, 2, 3, 4, 5], RANGED.replace("   - model: fable\n", ''))
    expect(dashboard(plainModel)).toContain('    4  /plumbbob:build 10\n')
  })

  it('rides a drift row beneath the range it flags and closes on the plan rows, and the move falls back to the step', () => {
    const outgrown = ranged(
      [1, 2, 3, 4, 5],
      RANGED.replace('## Build ranges', '## Build order\n\n1, 2, 3, 4, 5, 6, 7, 11, 8\n\n## Build ranges')
        .replace(/^5\. `[\s\S]*$/m, '5. `/plumbbob:build 11`\n'),
    )
    const out = dashboard(outgrown)
    expect(out).toContain(
      [
        '  ▸ 3  /plumbbob:build 6-9 · opus   ← next',
        '        stop: review the card on a live boundary before the skills teach it',
        '        ⚠ needs a re-cut: the build order puts step 11 inside it',
        '    4  /plumbbob:build 10 · fable',
        "        stop: at step 10's pause, pick the label the docs will name",
        '  ⚠ no range names steps 11, 12',
        '  ⚠ item 5 under Build ranges does not parse',
      ].join('\n'),
    )
    expect(out).toContain('  ranges  2 of 5 done')
    expect(out).toContain('next → build step 6 — `/plumbbob:build` (or `/plumbbob:step` to revise it first)')
  })

  it('flags nothing for a build order written while a range is partly landed', () => {
    const midRange = ranged([1, 2, 3, 4, 5, 6, 7], RANGED.replace('## Build ranges', '## Build order\n\n8, 9, 10, 11, 12\n\n## Build ranges'))
    const out = dashboard(midRange)
    expect(out).not.toContain('⚠')
    expect(out.split('\n').at(-1)).toBe('next → run range 3 of 5 — `/plumbbob:run` (steps 8-9)')
  })

  it('marks the landed range whose stop card waits, keeps its stop, and drops the next row tail — D103 (stop-latched)', () => {
    const out = dashboard(ranged([1, 2, 3, 4, 5]), { waiting: 2 })
    expect(out.slice(out.indexOf('  ranges'))).toBe(
      [
        '  ranges  2 of 5 done',
        '  ✓ 1  /plumbbob:build 1 · opus',
        '  ✓ 2  /plumbbob:build 2-5 · opus   ← stop card waiting',
        '        stop: review the parser before the renderers build on it',
        '  ▸ 3  /plumbbob:build 6-9 · opus',
        '        stop: review the card on a live boundary before the skills teach it',
        '    4  /plumbbob:build 10 · fable',
        "        stop: at step 10's pause, pick the label the docs will name",
        '    5  /plumbbob:build 11-12 · opus',
        '        stop: the final read of the docs, then `/plumbbob:finish`',
        '',
        'last checkpoint  step 5 · 1a2b3c4',
        'parked 0 · open questions 0',
        '',
        "next → reply to range 2 of 5's stop card (`/plumbbob:run` records it, then runs range 3 of 5)",
      ].join('\n'),
    )
    // The step list keeps its own arrow.
    expect(out).toContain('  ▸ 6  Step 6   ← next')
    // A range that does not read as landed, or one the plan lacks, marks nothing.
    for (const waiting of [3, 9]) {
      const plain = dashboard(ranged([1, 2, 3, 4, 5]), { waiting })
      expect(plain).not.toContain('stop card')
      expect(plain).toContain('  ▸ 3  /plumbbob:build 6-9 · opus   ← next')
    }
  })

  it('puts the waiting card ahead of a request, and leaves a spike and a step in flight their own moves', () => {
    const intent = ranged([1, 2, 3, 4, 5])
    const card = "next → reply to range 2 of 5's stop card (`/plumbbob:run` records it, then runs range 3 of 5)"
    const requested = dashboard(intent, { waiting: 2, requested: one(8) })
    expect(requested).toContain('  ▸ 8  Step 8   ← requested')
    expect(requested.endsWith(card)).toBe(true)
    expect(dashboard(intent, { waiting: 2, spiking: true })).toContain('next → close the spike — `plumbbob spike done`')
    expect(dashboard(intent, { waiting: 2, inFlight: 6 })).toContain('next → finish step 6 — `/plumbbob:verify`')
  })

  it('names the finish on the last range, and the way back to the card when the next run would refuse', () => {
    const last = dashboard(ranged(Array.from({ length: 12 }, (_, i) => i + 1)), { waiting: 5 })
    expect(last).toContain('  ✓ 5  /plumbbob:build 11-12 · opus   ← stop card waiting')
    expect(last.endsWith("next → reply to range 5 of 5's stop card (`/plumbbob:finish` records it, then writes the report)")).toBe(true)
    // Range 3 cut short by the build order: the run refuses, so the card is the whole move.
    const cut = ranged([1, 2, 3, 4, 5], RANGED.replace('## Build ranges', '## Build order\n\n6, 7, 11, 8, 9, 10, 12\n\n## Build ranges'))
    expect(dashboard(cut, { waiting: 2 }).endsWith("next → reply to range 2 of 5's stop card (`show the stop` brings it back)")).toBe(true)
  })

  it('keeps the pointer as it reads today with a step in flight or a step asked for', () => {
    expect(dashboard(ranged([1, 2, 3, 4, 5]), { inFlight: 6 })).toContain('next → finish step 6 — `/plumbbob:verify`')
    expect(dashboard(ranged([1, 2, 3, 4, 5]), { requested: one(8) })).toContain('next → build step 8 — explicitly requested')
  })

  it("renders no block for a plan without ranges, or with only the template's placeholder", () => {
    const placeholder = RANGED.replace(
      /## Build ranges[\s\S]*$/,
      "## Build ranges\n\n1. `/plumbbob:build <N-M>`, **stop:** <the call that is the human's here>\n   - model: <the strongest model any step inside it recommends>\n",
    )
    for (const intent of [ranged([1], RANGED.replace(/## Build ranges[\s\S]*$/, '')), ranged([1], placeholder)]) {
      const o = orient({ ...base, intent })
      expect(o.ranges).toBeNull()
      expect(formatOrientation(o)).not.toContain('ranges')
      expect(o.next).toBe('build step 2 — `/plumbbob:build` (or `/plumbbob:step` to revise it first)')
    }
  })
})

describe('the park counts', () => {
  it('parseParkTotals counts the open items and every item; parseParked keeps its open count', () => {
    expect(parseParkTotals(BUILDLOG)).toEqual({ open: 2, total: 2 })
    expect(parseParkTotals('## Park list\n- [ ] still open\n- [x] already harvested\n## Harvest\n')).toEqual({ open: 1, total: 2 })
    expect(parseParkTotals('## Park list\n- (none yet)\n## Harvest\n')).toEqual({ open: 0, total: 0 })
    expect(parseParked('## Park list\n- [ ] still open\n- [x] already harvested\n## Harvest\n')).toBe(1)
  })

  it('parkedPhrase reads N of M open once anything was parked, and a bare 0 before', () => {
    expect(parkedPhrase({ open: 0, total: 0 })).toBe('parked 0')
    expect(parkedPhrase({ open: 2, total: 7 })).toBe('parked 2 of 7 open')
  })

  it('the dashboard reads N of M open once a park is harvested', () => {
    const buildLog = '## Park list\n- [ ] still open\n- [x] already harvested\n## Harvest\n'
    const o = orient({ ...base, buildLog })
    expect(o.parked).toBe(1)
    expect(o.parkedTotal).toBe(2)
    expect(formatOrientation(o)).toContain('parked 1 of 2 open · open questions 2 to answer')
  })
})

describe('the build ranges', () => {
  // The running example from docs/presentation.md: twelve steps cut into five ranges.
  const SECTION = `## Build ranges

Five commands drive the build. Two stops are calls made at a step's own pause, and three are reviews after a range lands.

1. \`/plumbbob:build 1\`, **stop:** at step 1's pause, approve the schema before anything writes to it
   - model: opus
2. \`/plumbbob:build 2-5\`, **stop:** review the parser before the renderers build on it
   - model: opus
   - note: run long jobs in the foreground while the range is live
3. \`/plumbbob:build 6-9\`, **stop:** review the card on a live boundary before the skills teach it
   - model: opus
4. \`/plumbbob:build 10\`, **stop:** at step 10's pause, pick the label the docs will name
   - model: fable
5. \`/plumbbob:build 11-12\`, **stop:** the final read of the docs, then \`/plumbbob:finish\`
   - model: opus
`

  // The template's placeholder, exactly as the spec fixes it.
  const PLACEHOLDER = `## Build ranges

1. \`/plumbbob:build <N-M>\`, **stop:** <the call that is the human's here: a decision the plan leaves open, a review before later steps build on what landed, or a thing only a human can do>
   - model: <the strongest model any step inside it recommends>
`

  /** A plan of `count` steps, those in `done` landed, under an optional build order and ranges section. */
  const plan = (opts: { count?: number; done?: ReadonlyArray<number>; order?: ReadonlyArray<number>; ranges?: string }): string => {
    const count = opts.count ?? 12
    const steps = Array.from({ length: count }, (_, i) => {
      const n = i + 1
      return `${n}. [${opts.done?.includes(n) === true ? 'x' : ' '}] Step ${n}, **done when:** it works`
    })
    const order = opts.order === undefined ? '' : `## Build order\n\n${opts.order.join(', ')}\n\n`
    return `# Ranged\n\n## Steps\n\n${steps.join('\n')}\n\n${order}${opts.ranges ?? ''}\n## Open questions\n`
  }

  /** The steps 1 through `n`. */
  const through = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1)

  /** A section of the given items under the heading, no intro. */
  const items = (...lines: string[]): string => `## Build ranges\n\n${lines.join('\n')}\n`

  /** Where the build stands from `step`, read the way every surface reads it. */
  const standing = (intent: string, step: number | null) =>
    rangeStanding(parseBuildRanges(intent), parseOrderedSteps(intent), step)

  describe('parseBuildRanges', () => {
    it('reads each item: its number, its steps, its form, its stop, its model, and its line', () => {
      const intent = plan({ ranges: SECTION })
      const lineOf = (opener: string) => intent.split('\n').findIndex((l) => l.startsWith(opener)) + 1
      const { ranges, malformed } = parseBuildRanges(intent)
      expect(malformed).toEqual([])
      expect(ranges.map((r) => r.item)).toEqual([1, 2, 3, 4, 5])
      expect(ranges[1]).toEqual({
        item: 2,
        command: '/plumbbob:build 2-5',
        steps: [{ from: 2, to: 5 }],
        bare: false,
        stop: 'review the parser before the renderers build on it',
        model: 'opus',
        line: lineOf('2. `'),
      })
      expect(ranges[3]).toEqual({
        item: 4,
        command: '/plumbbob:build 10',
        steps: [{ from: 10, to: 10 }],
        bare: true,
        stop: "at step 10's pause, pick the label the docs will name",
        model: 'fable',
        line: lineOf('4. `'),
      })
      expect(ranges[4]?.stop).toBe('the final read of the docs, then `/plumbbob:finish`')
    })

    it('joins a stop wrapped across lines and ends it at the first sub-line, leaving a note to the reader', () => {
      const { ranges } = parseBuildRanges(
        plan({
          ranges: items(
            '1. `/plumbbob:build 1-3`, **stop:** review the parser',
            '   before the renderers build on it,',
            'and before the docs name it',
            '   - note: watch the hook',
            '   - model: sonnet (the parser is small)',
          ),
        }),
      )
      expect(ranges[0]?.stop).toBe('review the parser before the renderers build on it, and before the docs name it')
      expect(ranges[0]?.model).toBe('sonnet (the parser is small)')
    })

    it('reads a list or a span the way the turn hook reads a typed range, and a lone number as bare', () => {
      const { ranges } = parseBuildRanges(
        plan({
          ranges: items(
            '1. `/plumbbob:build 20,5-9`, **stop:** review it',
            '2. `/plumbbob:build 20, 5-9`, **stop:** review it',
            '3. `/plumbbob:build 9-9`, **stop:** review it',
            '4. `/plumbbob:build 7`, **stop:** decide it',
          ),
        }),
      )
      expect(ranges.map((r) => [r.steps, r.bare])).toEqual([
        [[{ from: 20, to: 20 }, { from: 5, to: 9 }], false],
        [[{ from: 20, to: 20 }, { from: 5, to: 9 }], false],
        [[{ from: 9, to: 9 }], false],
        [[{ from: 7, to: 7 }], true],
      ])
      expect(ranges.every((r) => r.model === null)).toBe(true)
    })

    it("reads no ranges from a plan without the section, a record under another heading, or the template's placeholder", () => {
      const older = '## Build runs\n\n1. `/plumbbob:build 1-3`, **stop:** review it\n\n## Ranges\n\n1. `/plumbbob:build 4-6`, **stop:** review it\n'
      for (const intent of [plan({}), plan({ ranges: older }), plan({ ranges: PLACEHOLDER })]) {
        expect(parseBuildRanges(intent)).toEqual({ ranges: [], malformed: [] })
        expect(standing(intent, 6)).toEqual({ count: 0, holding: null, command: null, flag: null, completed: null, drift: [] })
      }
    })

    it('reads an item whose command or stop still holds a fill-in as scaffold, and a placeholder model as none', () => {
      const intent = plan({
        ranges: items(
          '1. `/plumbbob:build <N-M>`, **stop:** review the parser',
          '2. `/plumbbob:build 2-5`, **stop:** <the call that is the human here>',
          '3. `/plumbbob:build 6-9`, **stop:** review the card',
          '   - model: <the strongest model any step inside it recommends>',
        ),
      })
      const { ranges, malformed } = parseBuildRanges(intent)
      expect(malformed).toEqual([])
      expect(ranges.map((r) => [r.item, r.model])).toEqual([[3, null]])
    })

    it('reports an item that fails the grammar by its number, and never throws', () => {
      const intent = plan({
        ranges: items(
          '1. /plumbbob:build 1, **stop:** no backticks',
          '2. `/plumbbob:build 2`',
          '3. `/plumbbob:build 3`, **stop:**',
          '4. `/plumbbob:build 9-6`, **stop:** a span that runs backwards',
          '5. `/plumbbob:build 5 6`, **stop:** two bare numbers',
          '6. `/plumbbob:build --auto`, **stop:** a flag and no steps',
          '7. `/build 7`, **stop:** another command',
          '8. `/plumbbob:build 8 then review`, **stop:** words after the steps',
          '9. `/plumbbob:build 1-12`, **stop:** the one that parses',
        ),
      })
      const { ranges, malformed } = parseBuildRanges(intent)
      expect(malformed).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      expect(ranges.map((r) => r.item)).toEqual([9])
      expect(standing(intent, 1).count).toBe(9)
      expect(standing(intent, 1).drift.at(-1)).toEqual({ kind: 'malformed', item: 8, words: 'item 8 under Build ranges does not parse' })
    })
  })

  describe('rangeStanding', () => {
    it('names the range holding a step and the command that runs it, in document order', () => {
      const intent = plan({ ranges: SECTION })
      const at6 = standing(intent, 6)
      expect(at6.count).toBe(5)
      expect(at6.holding?.item).toBe(3)
      expect(at6.command).toBe('/plumbbob:build 6-9')
      expect([at6.flag, at6.completed, at6.drift]).toEqual([null, null, []])
      expect(standing(intent, 1).command).toBe('/plumbbob:build 1')
      expect(standing(intent, 2).command).toBe('/plumbbob:build 2-5')
      expect(standing(intent, 10).command).toBe('/plumbbob:build 10')
      expect(standing(intent, null)).toEqual({ count: 5, holding: null, command: null, flag: null, completed: null, drift: [] })
    })

    it('names what is left from the step: a run resumed, its last step written to land, and a step pause', () => {
      expect(standing(plan({ done: through(7), ranges: SECTION }), 8).command).toBe('/plumbbob:build 8-9')
      expect(standing(plan({ done: through(8), ranges: SECTION }), 9).command).toBe('/plumbbob:build 9-9')
      // Step 6 in flight: Next Up names step 7, so the command is what is left once 6 lands.
      expect(standing(plan({ done: through(5), ranges: SECTION }), 7).command).toBe('/plumbbob:build 7-9')
      // A landed step's range with nothing left names no command.
      expect(standing(plan({ done: through(9), ranges: SECTION }), 9).command).toBeNull()
    })

    it('writes a list range in build order however it is written, under a re-sequenced build order', () => {
      const runs = (list: string) =>
        items('1. `/plumbbob:build 1-4`, **stop:** review it', `2. \`/plumbbob:build ${list}\`, **stop:** review it`, '3. `/plumbbob:build 10-19`, **stop:** review it')
      // Step 20 joined the plan late, and the build order puts it before step 5.
      const order = [1, 2, 3, 4, 20]
      for (const list of ['20,5-9', '5-9,20']) {
        const intent = plan({ count: 20, done: through(4), order, ranges: runs(list) })
        expect(standing(intent, 20).command).toBe('/plumbbob:build 20,5-9')
        expect(standing(intent, 20).drift).toEqual([])
      }
      const resumed = plan({ count: 20, done: [...through(4), 20], order, ranges: runs('5-9,20') })
      expect(standing(resumed, 5).command).toBe('/plumbbob:build 5-9')
      // A span the build order re-sequences is written in build order too.
      const whole = standing(plan({ count: 20, order, ranges: items('1. `/plumbbob:build 1-20`, **stop:** review it') }), 1)
      expect(whole).toMatchObject({ command: '/plumbbob:build 1-4,20,5-19', drift: [] })
    })

    it('names the range a landing completed, whichever step lands last and however it landed', () => {
      expect(standing(plan({ done: through(9), ranges: SECTION }), 9).completed?.item).toBe(3)
      expect(standing(plan({ done: through(8), ranges: SECTION }), 8).completed).toBeNull()
      // Landed by hand out of order: step 8 lands after 9, and finishes the range.
      expect(standing(plan({ done: [...through(7), 9, 8], ranges: SECTION }), 8).completed?.item).toBe(3)
      expect(standing(plan({ done: [...through(7), 9], ranges: SECTION }), 9).completed).toBeNull()
      // A bare range completes too; the caller drops the Stop part for it.
      expect(standing(plan({ done: through(10), ranges: SECTION }), 10).completed).toMatchObject({ item: 4, bare: true })
      // An undone step completes nothing.
      expect(standing(plan({ done: [...through(5), 7, 8, 9], ranges: SECTION }), 6).completed).toBeNull()
      // Under a re-sequenced build order, the range completes when its last undone step lands.
      const runs = items('1. `/plumbbob:build 1-4`, **stop:** review it', '2. `/plumbbob:build 20,5-9`, **stop:** review it')
      expect(standing(plan({ count: 20, done: through(9), order: [1, 2, 3, 4, 20], ranges: runs }), 9).completed).toBeNull()
      expect(standing(plan({ count: 20, done: [...through(9), 20], order: [1, 2, 3, 4, 20], ranges: runs }), 20).completed?.item).toBe(2)
    })

    it('flags a range naming steps the plan lacks, a span of any width read without counting it out', () => {
      const one = standing(plan({ ranges: items('1. `/plumbbob:build 1-12`, **stop:** review it', '2. `/plumbbob:build 14`, **stop:** decide it') }), 1)
      expect(one.drift).toEqual([{ kind: 'missing', item: 2, words: 'step 14 is not in the plan' }])
      const wide = plan({ ranges: items('1. `/plumbbob:build 1-10`, **stop:** review it', '2. `/plumbbob:build 11-1000000000`, **stop:** review it') })
      expect(standing(wide, 11).drift).toEqual([{ kind: 'missing', item: 2, words: 'steps 13-1000000000 are not in the plan' }])
      // A flagged range gets no command, and the words say why.
      expect(standing(wide, 11)).toMatchObject({ command: null, flag: 'steps 13-1000000000 are not in the plan' })
    })

    it('flags two ranges naming one step, each naming the other, landed or not', () => {
      const ranges = items(
        '1. `/plumbbob:build 1-5`, **stop:** review it',
        '2. `/plumbbob:build 5-9`, **stop:** review it',
        '3. `/plumbbob:build 10-12`, **stop:** review it',
      )
      const fresh = standing(plan({ ranges }), 5)
      expect(fresh.drift).toEqual([
        { kind: 'shared', item: 1, words: 'step 5 is also in range 2' },
        { kind: 'shared', item: 2, words: 'step 5 is also in range 1' },
      ])
      expect(fresh).toMatchObject({ holding: { item: 1 }, command: null, flag: 'step 5 is also in range 2' })
      const landed = standing(plan({ done: through(5), ranges }), 6)
      expect(landed).toMatchObject({ holding: { item: 2 }, command: null, flag: 'step 5 is also in range 1' })
    })

    it('flags a range the build order cuts short, and passes it once the range names the step', () => {
      // Checkride's case: step 76 joined late, and the build order puts it between 51 and 52.
      const order = [...through(51), 76]
      const cut = (second: string, rest: ReadonlyArray<string>) =>
        items('1. `/plumbbob:build 1-47`, **stop:** review it', `2. \`/plumbbob:build ${second}\`, **stop:** review it`, ...rest)
      const flagged = plan({ count: 76, done: through(47), order, ranges: cut('48-57', ['3. `/plumbbob:build 58-75`, **stop:** review it', '4. `/plumbbob:build 76`, **stop:** decide it']) })
      expect(standing(flagged, 48)).toMatchObject({
        holding: { item: 2 },
        command: null,
        flag: 'the build order puts step 76 inside it',
        drift: [{ kind: 'inside', item: 2, words: 'the build order puts step 76 inside it' }],
      })
      const passed = plan({ count: 76, done: through(47), order, ranges: cut('48-57,76', ['3. `/plumbbob:build 58-75`, **stop:** review it']) })
      expect(standing(passed, 48)).toMatchObject({ command: '/plumbbob:build 48-51,76,52-57', flag: null, drift: [] })
      // Step 76 ordered ahead of the range builds first and cuts nothing, and neither does a landed 76 inside it.
      const own76 = ['3. `/plumbbob:build 58-75`, **stop:** review it', '4. `/plumbbob:build 76`, **stop:** decide it']
      const ahead = plan({ count: 76, done: through(47), order: [...through(47), 76], ranges: cut('48-57', own76) })
      expect(standing(ahead, 76)).toMatchObject({ command: '/plumbbob:build 76', drift: [] })
      const landed = plan({ count: 76, done: [...through(51), 76], order, ranges: cut('48-57', own76) })
      expect(standing(landed, 52)).toMatchObject({ command: '/plumbbob:build 52-57', drift: [] })
      // A run that halted at 51 leaves the range flagged until step 76 lands; the card names 76's range meanwhile.
      const halted = plan({ count: 76, done: through(51), order, ranges: cut('48-57', own76) })
      expect(standing(halted, 76)).toMatchObject({ command: '/plumbbob:build 76', drift: [{ kind: 'inside', item: 2 }] })
    })

    it('reads the lines `plumbbob order` writes, which list undone steps alone, without a false cut', () => {
      const own76 = ['3. `/plumbbob:build 58-75`, **stop:** review it', '4. `/plumbbob:build 76`, **stop:** decide it']
      const ranges = items('1. `/plumbbob:build 1-47`, **stop:** review it', '2. `/plumbbob:build 48-57`, **stop:** review it', ...own76)
      /** The steps `from` through `to`. */
      const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i)
      const cutLine = [...span(48, 51), 76, ...span(52, 75)]
      const inside = [{ kind: 'inside', item: 2, words: 'the build order puts step 76 inside it' }]
      // Written before the range started, and still read once the run halted at 51: step 76 cuts it both times.
      expect(standing(plan({ count: 76, done: through(47), order: cutLine, ranges }), 48).drift).toEqual(inside)
      expect(standing(plan({ count: 76, done: through(51), order: cutLine, ranges }), 76).drift).toEqual(inside)
      // Written after the halt: 48-51 landed before the line, and 76 still sits inside the range.
      expect(standing(plan({ count: 76, done: through(51), order: [76, ...span(52, 75)], ranges }), 76).drift).toEqual(inside)
      // Step 76 moved past the range's last undone step cuts nothing.
      const past = plan({ count: 76, done: through(51), order: [...span(52, 57), 76, ...span(58, 75)], ranges })
      expect(standing(past, 52)).toMatchObject({ command: '/plumbbob:build 52-57', flag: null, drift: [] })
    })

    it('ends a range at its last undone step, so a step built early ahead of an outsider cuts nothing', () => {
      const ranges = items('1. `/plumbbob:build 1-3`, **stop:** review it', "2. `/plumbbob:build 4`, **stop:** at step 4's pause, decide it")
      const early = plan({ count: 4, done: [3], order: [1, 2, 4, 3], ranges })
      expect(standing(early, 1)).toMatchObject({ command: '/plumbbob:build 1-2', drift: [] })
    })

    it('flags the undone steps no range names, once a real range parses', () => {
      const four = SECTION.replace(/^5\. [\s\S]*$/m, '')
      const open = standing(plan({ ranges: four }), 11)
      expect(open.drift).toEqual([{ kind: 'uncovered', item: null, words: 'no range names steps 11, 12' }])
      expect(open).toMatchObject({ holding: null, command: null, flag: 'no range names step 11' })
      // A landed step outside every range is not flagged.
      expect(standing(plan({ done: [11], ranges: four }), 12).drift).toEqual([{ kind: 'uncovered', item: null, words: 'no range names step 12' }])
      // With no range that parses, no step sits outside one: only the item is reported.
      const broken = standing(plan({ ranges: items('1. `/plumbbob:build 1-12`') }), 1)
      expect(broken).toMatchObject({ count: 1, flag: null, drift: [{ kind: 'malformed', item: 1, words: 'item 1 under Build ranges does not parse' }] })
    })

    it('keeps the command as the plan wrote it, spacing and all', () => {
      const { ranges } = parseBuildRanges(plan({ ranges: items('1. `/plumbbob:build 20, 5-9`, **stop:** review it') }))
      expect(ranges[0]?.command).toBe('/plumbbob:build 20, 5-9')
    })

    it("lists each range's reports in the plan's order, then the steps no range names, then the items that do not parse", () => {
      const intent = plan({
        ranges: items(
          '1. `/plumbbob:build 1-5`, **stop:** review it',
          '2. `/plumbbob:build 6-9,14`, **stop:** review it',
          '3. `/plumbbob:build 10-11`',
        ),
      })
      expect(standing(intent, 6).drift.map((d) => [d.kind, d.item])).toEqual([
        ['missing', 2],
        ['uncovered', null],
        ['malformed', 3],
      ])
    })
  })

  describe('readRunArgs — D96 (plan-names-the-grant)', () => {
    it('reads a range number, and anything else as the range holding the next step', () => {
      expect(readRunArgs('')).toEqual({ item: null })
      expect(readRunArgs('3')).toEqual({ item: 3 })
      expect(readRunArgs('  4  ')).toEqual({ item: 4 })
      expect(readRunArgs('3.')).toEqual({ item: 3 })
      expect(readRunArgs('3, then review the card')).toEqual({ item: 3 })
      expect(readRunArgs('range 3')).toEqual({ item: null })
      // A host that never substitutes the invocation passes the placeholder through.
      expect(readRunArgs('$ARGUMENTS')).toEqual({ item: null })
    })

    it('passes over --auto, which adds nothing', () => {
      expect(readRunArgs('--auto')).toEqual({ item: null })
      expect(readRunArgs('--auto 3')).toEqual({ item: 3 })
      expect(readRunArgs('3 --auto')).toEqual({ item: 3 })
      expect(readRunArgs('3 4')).toEqual({ item: 3 })
    })

    it('reads a span or a list of ranges as a form no run defines', () => {
      for (const text of ['2-4', '2,3', '2, 3', '2-', '1-3.']) {
        expect(readRunArgs(text)).toBeNull()
      }
    })
  })

  describe('resolveRun — D95 (run-verb), D97 (run-refuses)', () => {
    /** The run a plan names, nothing in flight and no spike unless given. */
    const run = (intent: string, opts: { item?: number | null; inFlight?: number | null; spiking?: boolean } = {}) =>
      resolveRun({ intent, inFlight: opts.inFlight ?? null, spiking: opts.spiking ?? false, item: opts.item ?? null })

    it('names the range holding the next undone step and what is left of it, in document order', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const r = run(intent)
      expect(r).toMatchObject({ ok: true, range: { item: 3, bare: false }, count: 5, left: [6, 7, 8, 9], steps: '6-9', grant: 'steps 6-9' })
      expect(r.ok && r.range.stop).toBe('review the card on a live boundary before the skills teach it')
      expect(run(plan({ done: through(1), ranges: SECTION }))).toMatchObject({ ok: true, range: { item: 2 }, left: [2, 3, 4, 5], grant: 'steps 2-5' })
      expect(run(plan({ done: through(7), ranges: SECTION }))).toMatchObject({ ok: true, range: { item: 3 }, left: [8, 9], steps: '8-9', grant: 'steps 8-9' })
    })

    it('names range N when one is typed, whatever step comes next', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      expect(run(intent, { item: 5 })).toMatchObject({ ok: true, range: { item: 5 }, left: [11, 12], steps: '11-12', grant: 'steps 11-12' })
      expect(run(intent, { item: 3 })).toMatchObject({ ok: true, range: { item: 3 }, steps: '6-9' })
    })

    it('mints nothing for a bare range, which builds its step to the pause, and carries its stop', () => {
      const r = run(plan({ done: through(9), ranges: SECTION }))
      expect(r).toMatchObject({ ok: true, range: { item: 4, bare: true }, left: [10], steps: '10', grant: null })
      expect(r.ok && r.range.stop).toBe("at step 10's pause, pick the label the docs will name")
      expect(run(plan({ ranges: SECTION }), { item: 4 })).toMatchObject({ ok: true, range: { item: 4 }, grant: null })
      // Range 1 is bare too: the run names it whole at the plan's start.
      expect(run(plan({ ranges: SECTION }))).toMatchObject({ ok: true, range: { item: 1, bare: true }, steps: '1', grant: null })
    })

    it('writes a range down to one step as that step, and grants it alone', () => {
      expect(run(plan({ done: through(8), ranges: SECTION }))).toMatchObject({ ok: true, range: { item: 3 }, left: [9], steps: '9', grant: 'steps 9' })
    })

    it('writes what is left in build order under a re-sequenced build order, and grants it in the normal form', () => {
      const runs = (list: string) =>
        items('1. `/plumbbob:build 1-4`, **stop:** review it', `2. \`/plumbbob:build ${list}\`, **stop:** review it`, '3. `/plumbbob:build 10-19`, **stop:** review it')
      const order = [1, 2, 3, 4, 20]
      for (const list of ['20,5-9', '5-9,20']) {
        const r = run(plan({ count: 20, done: through(4), order, ranges: runs(list) }))
        expect(r).toMatchObject({ ok: true, range: { item: 2 }, left: [20, 5, 6, 7, 8, 9], steps: '20,5-9', grant: 'steps 5-9,20' })
      }
      expect(run(plan({ count: 20, done: [...through(4), 20], order, ranges: runs('5-9,20') }))).toMatchObject({ steps: '5-9', grant: 'steps 5-9' })
    })

    it('walks a partly landed range under a line written mid-range, and still flags a real cut', () => {
      const ranges = items('1. `/plumbbob:build 1-3`, **stop:** review the parser', '2. `/plumbbob:build 4-5`, **stop:** review the card')
      const midRange = (order: ReadonlyArray<number>) => plan({ count: 5, done: [1], order, ranges })
      // The sequence unchanged: step 1 landed before the line, so nothing cuts range 1.
      expect(standing(midRange([2, 3, 4, 5]), 2)).toMatchObject({ command: '/plumbbob:build 2-3', drift: [] })
      expect(run(midRange([2, 3, 4, 5]))).toMatchObject({ ok: true, range: { item: 1 }, steps: '2-3', grant: 'steps 2-3' })
      // Re-sequenced inside the range.
      expect(standing(midRange([3, 2, 4, 5]), 3)).toMatchObject({ command: '/plumbbob:build 3,2', drift: [] })
      expect(run(midRange([3, 2, 4, 5]))).toMatchObject({ ok: true, range: { item: 1 }, steps: '3,2', grant: 'steps 2-3' })
      // Steps 3 and 4 swapped cut both ranges.
      expect(standing(midRange([2, 4, 3, 5]), 2).drift).toEqual([
        { kind: 'inside', item: 1, words: 'the build order puts step 4 inside it' },
        { kind: 'inside', item: 2, words: 'the build order puts step 3 inside it' },
      ])
    })

    it('walks a list range such as 70,1-3,5 from its first step in build order', () => {
      const order = [70, 1, 2, 3, 5, 4]
      const ranges = items('1. `/plumbbob:build 70,1-3,5`, **stop:** review it', '2. `/plumbbob:build 4,6-69`, **stop:** review it')
      const fresh = run(plan({ count: 70, order, ranges }))
      expect(fresh).toMatchObject({ ok: true, range: { item: 1 }, left: [70, 1, 2, 3, 5], steps: '70,1-3,5', grant: 'steps 1-3,5,70' })
      expect(run(plan({ count: 70, done: [70, 1], order, ranges }))).toMatchObject({ steps: '2-3,5', grant: 'steps 2-3,5' })
      expect(run(plan({ count: 70, done: [70, 1, 2, 3, 5], order, ranges }))).toMatchObject({ range: { item: 2 }, steps: '4,6-69', grant: 'steps 4,6-69' })
    })

    it('names the range holding the step in flight, and leads what is left with it', () => {
      // At step 6's pause the run is that pause's approval and the rest of range 3.
      expect(run(plan({ done: through(5), ranges: SECTION }), { inFlight: 6 })).toMatchObject({ ok: true, range: { item: 3 }, steps: '6-9', grant: 'steps 6-9' })
      // At the pause on a range's last step, only that step is left.
      expect(run(plan({ done: through(8), ranges: SECTION }), { inFlight: 9 })).toMatchObject({ ok: true, left: [9], grant: 'steps 9' })
      // Entered out of order: step 12 in flight while step 6 is undone names range 5, led by 12.
      const ahead = run(plan({ done: through(5), ranges: SECTION }), { inFlight: 12 })
      expect(ahead).toMatchObject({ ok: true, range: { item: 5 }, left: [12, 11], steps: '12,11', grant: 'steps 11-12' })
      // Entered out of order inside its own range: step 8 leads, then 6, 7, and 9.
      const inside = run(plan({ done: through(5), ranges: SECTION }), { inFlight: 8 })
      expect(inside).toMatchObject({ ok: true, range: { item: 3 }, left: [8, 6, 7, 9], steps: '8,6-7,9', grant: 'steps 6-9' })
      // A number naming the range that holds the step in flight walks it the same way.
      expect(run(plan({ done: through(5), ranges: SECTION }), { inFlight: 12, item: 5 })).toMatchObject({ ok: true, left: [12, 11] })
    })

    it('refuses a number naming a range other than the one holding the step in flight', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      expect(run(intent, { inFlight: 12, item: 3 })).toEqual({ ok: false, kind: 'in-flight', step: 12, holding: 5, count: 5 })
      // A step in flight that no range names leaves no range to name.
      const four = plan({ done: through(5), ranges: SECTION.replace(/^5\. [\s\S]*$/m, '') })
      expect(run(four, { inFlight: 11, item: 3 })).toEqual({ ok: false, kind: 'in-flight', step: 11, holding: null, count: 4 })
      expect(run(four, { inFlight: 11 })).toEqual({ ok: false, kind: 'uncovered', step: 11, words: 'no range names step 11' })
    })

    it('refuses every run while a spike is open, ahead of every other case', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      expect(run(intent, { spiking: true })).toEqual({ ok: false, kind: 'spike' })
      expect(run(intent, { spiking: true, item: 3 })).toEqual({ ok: false, kind: 'spike' })
      expect(run(plan({ done: through(12), ranges: SECTION }), { spiking: true })).toEqual({ ok: false, kind: 'spike' })
    })

    it("refuses a plan without ranges, or with only the template's placeholder, naming the step a build would take", () => {
      for (const ranges of [undefined, PLACEHOLDER]) {
        expect(run(plan({ done: through(5), ranges }))).toEqual({ ok: false, kind: 'no-ranges', step: 6 })
        expect(run(plan({ done: through(5), ranges }), { item: 2 })).toEqual({ ok: false, kind: 'no-ranges', step: 6 })
        expect(run(plan({ done: through(5), ranges }), { inFlight: 8 })).toEqual({ ok: false, kind: 'no-ranges', step: 8 })
      }
    })

    it('refuses nothing left, ahead of the ranges', () => {
      expect(run(plan({ done: through(12), ranges: SECTION }))).toEqual({ ok: false, kind: 'finished' })
      expect(run(plan({ done: through(12), ranges: SECTION }), { item: 3 })).toEqual({ ok: false, kind: 'finished' })
      expect(run(plan({ done: through(12) }))).toEqual({ ok: false, kind: 'finished' })
    })

    it('refuses a range that has landed or that the plan lacks, naming the run a bare /plumbbob:run names instead', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const instead = run(intent)
      expect(run(intent, { item: 2 })).toEqual({ ok: false, kind: 'landed', item: 2, count: 5, instead })
      expect(run(intent, { item: 7 })).toEqual({ ok: false, kind: 'missing', item: 7, instead })
      expect(run(intent, { item: 0 })).toEqual({ ok: false, kind: 'missing', item: 0, instead })
      expect(instead).toMatchObject({ ok: true, range: { item: 3 } })
      // The run named instead can itself refuse.
      const four = plan({ done: through(10), ranges: SECTION.replace(/^5\. [\s\S]*$/m, '') })
      expect(run(four, { item: 2 })).toMatchObject({ kind: 'landed', instead: { ok: false, kind: 'uncovered', step: 11 } })
    })

    it('refuses a step no range names and a flagged range with the drift words, by number or not', () => {
      const four = plan({ done: through(10), ranges: SECTION.replace(/^5\. [\s\S]*$/m, '') })
      expect(run(four)).toEqual({ ok: false, kind: 'uncovered', step: 11, words: 'no range names step 11' })
      const cut = plan({
        done: through(5),
        order: [1, 2, 3, 4, 5, 6, 7, 11, 8],
        ranges: SECTION,
      })
      const flagged = { ok: false, kind: 'flagged', item: 3, count: 5, words: 'the build order puts step 11 inside it' }
      expect(run(cut)).toEqual(flagged)
      expect(run(cut, { item: 3 })).toEqual(flagged)
      // The build order cuts range 5 too (steps 8 to 10 fall between 11 and 12),
      // while range 4 is whole, so naming it walks it.
      expect(run(cut, { item: 5 })).toMatchObject({ ok: false, kind: 'flagged', item: 5 })
      expect(run(cut, { item: 4 })).toMatchObject({ ok: true, steps: '10' })
      // An item that does not parse is flagged by its number.
      const broken = plan({ ranges: items('1. `/plumbbob:build 1-6`, **stop:** review it', '2. `/plumbbob:build 7-12`') })
      expect(run(broken, { item: 2 })).toEqual({ ok: false, kind: 'flagged', item: 2, count: 2, words: 'item 2 under Build ranges does not parse' })
      // A section where nothing parses leaves the next step in no range, and says which item to fix.
      expect(run(plan({ ranges: items('1. `/plumbbob:build 1-12`') }))).toEqual({
        ok: false,
        kind: 'uncovered',
        step: 1,
        words: 'item 1 under Build ranges does not parse',
      })
    })

    it('reads raw arguments the way the hook does, and refuses a span or a list of ranges with the run named instead', () => {
      const build = { intent: plan({ done: through(5), ranges: SECTION }), inFlight: null, spiking: false }
      expect(resolveRunArgs('', build)).toEqual(run(build.intent))
      expect(resolveRunArgs('5 --auto', build)).toEqual(run(build.intent, { item: 5 }))
      expect(resolveRunArgs('2-4', build)).toEqual({ ok: false, kind: 'span', instead: run(build.intent) })
    })

    it('names the range the card names, read through rangeStanding', () => {
      for (const done of [0, 1, 5, 7, 9, 10]) {
        const intent = plan({ done: through(done), ranges: SECTION })
        const next = done + 1
        const r = run(intent)
        expect(r.ok && r.range.item).toBe(standing(intent, next).holding?.item)
        expect(r.ok && r.count).toBe(standing(intent, next).count)
      }
    })
  })

  describe('recutPlan — D109 (ranges-follow-the-order)', () => {
    // Three ranges over nine steps: at range 1's stop, a harvest has just added step 10.
    const THREE = items(
      '1. `/plumbbob:build 1-3`, **stop:** review the parser',
      '2. `/plumbbob:build 4-6`, **stop:** review the card',
      '3. `/plumbbob:build 7-9`, **stop:** the final read',
    )

    /** Each range's command once the plan is re-cut, by item. */
    const commands = (intent: string): string[] =>
      parseBuildRanges(recutPlan(intent).intent).ranges.map((r) => `${r.item} ${r.command.replace('/plumbbob:build ', '')}`)

    /** The run a bare `/plumbbob:run` names, nothing in flight. */
    const run = (intent: string) => resolveRun({ intent, inFlight: null, spiking: false, item: null })

    it('puts a step no range names, ordered next at a stop, in the range it builds ahead of, so the run starts on it', () => {
      const intent = plan({ count: 10, done: through(3), order: [10, 4, 5, 6, 7, 8, 9], ranges: THREE })
      // As written, the run refuses: no range names step 10.
      expect(run(intent)).toEqual({ ok: false, kind: 'uncovered', step: 10, words: 'no range names step 10' })
      const { intent: recut, recut: changed } = recutPlan(intent)
      expect(changed).toEqual([{ item: 2, steps: [10, 4, 5, 6] }])
      expect(commands(intent)).toEqual(['1 1-3', '2 10,4-6', '3 7-9'])
      expect(run(recut)).toMatchObject({ ok: true, range: { item: 2 }, steps: '10,4-6', grant: 'steps 4-6,10' })
      expect(standing(recut, 10).drift).toEqual([])
    })

    it('moves a step filed under the last range to the range the order builds it with', () => {
      const filed = THREE.replace('build 7-9', 'build 7-10')
      const intent = plan({ count: 10, done: through(3), order: [10, 4, 5, 6, 7, 8, 9], ranges: filed })
      expect(run(intent)).toMatchObject({ ok: false, kind: 'flagged', item: 3, words: 'the build order puts steps 4, 5, 6 inside it' })
      expect(recutPlan(intent).recut).toEqual([
        { item: 2, steps: [10, 4, 5, 6] },
        { item: 3, steps: [7, 8, 9] },
      ])
      expect(run(recutPlan(intent).intent)).toMatchObject({ ok: true, range: { item: 2 }, steps: '10,4-6' })
    })

    it('puts a step among a range’s steps in that range, one between two ranges in the one after, and one after every range in the last', () => {
      const at = (order: ReadonlyArray<number> | undefined) => commands(plan({ count: 10, done: through(3), order, ranges: THREE }))
      expect(at([4, 5, 10, 6, 7, 8, 9])).toEqual(['1 1-3', '2 4-5,10,6', '3 7-9'])
      expect(at([4, 5, 6, 10, 7, 8, 9])).toEqual(['1 1-3', '2 4-6', '3 10,7-9'])
      // With no line the plan reads in document order, and step 10 builds last.
      expect(at(undefined)).toEqual(['1 1-3', '2 4-6', '3 7-10'])
      // Two new steps in a row join one range together.
      const two = commands(plan({ count: 11, done: through(3), order: [10, 11, 4, 5, 6, 7, 8, 9], ranges: THREE }))
      expect(two).toEqual(['1 1-3', '2 10-11,4-6', '3 7-9'])
    })

    it('re-cuts a step the order moves out of its range by the fewest steps moved between ranges', () => {
      // Step 7 moved between 4 and 5 joins range 2, and step 10 after every range joins range 3.
      expect(commands(plan({ count: 10, done: through(3), order: [4, 7, 5, 6, 8, 9, 10], ranges: THREE }))).toEqual(['1 1-3', '2 4,7,5-6', '3 8-10'])
      // Step 6 moved past range 3 joins it, so the review of range 2 still comes before range 3 builds.
      expect(commands(plan({ count: 9, done: through(3), order: [4, 5, 7, 8, 9, 6], ranges: THREE }))).toEqual(['1 1-3', '2 4-5', '3 7-9,6'])
      // Moving step 8 into range 2 moves one step; splitting range 2 around it would move two.
      const halves = items('1. `/plumbbob:build 4-7`, **stop:** review it', '2. `/plumbbob:build 8-11`, **stop:** review it')
      expect(commands(plan({ count: 11, done: through(3), order: [4, 5, 8, 6, 7, 9, 10, 11], ranges: halves }))).toEqual(['1 4-5,8,6-7', '2 9-11'])
    })

    it('leaves ranges the order re-sequences whole, or within themselves, as written', () => {
      for (const order of [[7, 8, 9, 4, 5, 6], [6, 4, 5, 9, 8, 7]]) {
        const intent = plan({ count: 9, done: through(3), order, ranges: THREE })
        expect(recutPlan(intent)).toEqual({ intent, recut: [] })
      }
    })

    it('leaves a tangle as written when two re-cuts move as few steps, so the dashboard still flags it', () => {
      // Range 2 holds two steps, and step 6 sits between them: either step 6 joins range 2, or step 5 joins range 3.
      const pair = items('1. `/plumbbob:build 4-5`, **stop:** review it', '2. `/plumbbob:build 6-10`, **stop:** review it')
      const intent = plan({ count: 10, done: through(3), order: [4, 6, 5, 7, 8, 9, 10], ranges: pair })
      expect(recutPlan(intent)).toEqual({ intent, recut: [] })
      expect(standing(intent, 4).drift.map((d) => d.words)).toEqual([
        'the build order puts step 6 inside it',
        'the build order puts step 5 inside it',
      ])
      // A step no range names beside the tangle waits for its re-cut too.
      const beside = plan({ count: 11, done: through(3), order: [4, 6, 5, 11, 7, 8, 9, 10], ranges: pair })
      expect(recutPlan(beside).recut).toEqual([])
    })

    it('never gives a landed range a step, or a bare range a second one', () => {
      const bareNext = items('1. `/plumbbob:build 1-3`, **stop:** review it', "2. `/plumbbob:build 4`, **stop:** at step 4's pause, decide it", '3. `/plumbbob:build 5-7`, **stop:** review it')
      // Ahead of a bare range, with only a landed range before it, step 8 has nowhere to go.
      const ahead = plan({ count: 8, done: through(3), order: [8, 4, 5, 6, 7], ranges: bareNext })
      expect(recutPlan(ahead).recut).toEqual([])
      expect(run(ahead)).toMatchObject({ ok: false, kind: 'uncovered', step: 8 })
      // Between a landing range and a bare one, it joins the landing range before it.
      const bareAfter = items('1. `/plumbbob:build 4-6`, **stop:** review it', "2. `/plumbbob:build 7`, **stop:** at step 7's pause, decide it", '3. `/plumbbob:build 8-9`, **stop:** review it')
      expect(commands(plan({ count: 10, done: through(3), order: [4, 5, 6, 10, 7, 8, 9], ranges: bareAfter }))).toEqual(['1 4-6,10', '2 7', '3 8-9'])
      // A bare step the order puts inside a landing range is a call the human places, so both stay as written.
      const inside = plan({ count: 9, done: through(3), order: [4, 7, 5, 6, 8, 9], ranges: bareAfter })
      expect(recutPlan(inside).recut).toEqual([])
      // Once every range has landed, a new step waits for a range of its own.
      const landed = plan({ count: 10, done: through(9), order: [10], ranges: THREE })
      expect(recutPlan(landed).recut).toEqual([])
      expect(standing(landed, 10).drift).toEqual([{ kind: 'uncovered', item: null, words: 'no range names step 10' }])
    })

    it('keeps a partly landed range’s landed steps in its command, and writes a range landing one step as N-N', () => {
      const partly = plan({ count: 10, done: through(4), order: [10, 5, 6, 7, 8, 9], ranges: THREE })
      expect(commands(partly)).toEqual(['1 1-3', '2 4,10,5-6', '3 7-9'])
      expect(run(recutPlan(partly).intent)).toMatchObject({ ok: true, range: { item: 2 }, steps: '10,5-6' })
      // Step 9 moved into range 1 leaves range 2 its one step, written to land rather than pause.
      const pair = items('1. `/plumbbob:build 4-8`, **stop:** review it', '2. `/plumbbob:build 9-10`, **stop:** review it')
      expect(commands(plan({ count: 10, done: through(3), order: [4, 5, 9, 6, 7, 8, 10], ranges: pair }))).toEqual(['1 4-5,9,6-8', '2 10-10'])
    })

    it('leaves a re-cut that would move the bulk of a range for the human', () => {
      // Steps 9 and 10 moved into range 1 are most of range 2, so moving them would re-cut what its stop reviews.
      const wide = items('1. `/plumbbob:build 4-8`, **stop:** review it', '2. `/plumbbob:build 9-11`, **stop:** review it')
      const intent = plan({ count: 11, done: through(3), order: [4, 5, 9, 10, 6, 7, 8, 11], ranges: wide })
      expect(recutPlan(intent)).toEqual({ intent, recut: [] })
      expect(standing(intent, 4).drift.map((d) => d.words)).toEqual([
        'the build order puts steps 9, 10 inside it',
        'the build order puts steps 6, 7, 8 inside it',
      ])
    })

    it('re-cuts nothing when an item does not parse, an open range names a step the plan lacks, or two open ranges name one undone step', () => {
      const order = [10, 4, 5, 6, 7, 8, 9]
      for (const ranges of [
        `${THREE}4. \`/plumbbob:build 10\`\n`,
        THREE.replace('build 7-9', 'build 7-9,14'),
        THREE.replace('build 4-6', 'build 4-7'),
      ]) {
        const intent = plan({ count: 10, done: through(3), order, ranges })
        expect(recutPlan(intent)).toEqual({ intent, recut: [] })
      }
      // A step a landed range shares with an open one has landed, so it settles nothing either way.
      const shared = plan({ count: 10, done: through(4), order: [10, 5, 6, 7, 8, 9], ranges: THREE.replace('build 1-3', 'build 1-4') })
      expect(commands(shared)).toEqual(['1 1-4', '2 4,10,5-6', '3 7-9'])
    })

    it('rewrites the command alone, leaving the stop, the model, the notes, and the paragraph as written, and settles once', () => {
      // Step 13 joined the plan, and the order builds it between steps 7 and 8.
      const intent = plan({ count: 13, done: through(5), order: [6, 7, 13, 8, 9, 10, 11, 12], ranges: SECTION })
      const { intent: recut } = recutPlan(intent)
      expect(recut).toBe(intent.replace('`/plumbbob:build 6-9`', '`/plumbbob:build 6-7,13,8-9`'))
      expect(recutPlan(recut)).toEqual({ intent: recut, recut: [] })
    })

    it('writes nothing when an opener does not hold its command where the re-cut can find it', () => {
      // The command wraps onto the line beneath its number, so no backticks sit on the opener.
      const wrapped = THREE.replace('2. `/plumbbob:build 4-6`', '2. \n   `/plumbbob:build 4-6`')
      expect(parseBuildRanges(plan({ ranges: wrapped })).ranges.map((r) => r.item)).toEqual([1, 2, 3])
      const intent = plan({ count: 10, done: through(3), order: [10, 4, 5, 6, 7, 8, 9], ranges: wrapped })
      expect(recutPlan(intent)).toEqual({ intent, recut: [] })
    })

    it('leaves a tangle too wide to search to the human', () => {
      // Eight ranges of twenty-five steps, interleaved one by one, would take the search seconds.
      const count = 200
      const order = Array.from({ length: count }, (_, i) => (i % 8) * 25 + Math.floor(i / 8) + 1)
      const ranges = items(...Array.from({ length: 8 }, (_, r) => `${r + 1}. \`/plumbbob:build ${r * 25 + 1}-${r * 25 + 25}\`, **stop:** review it`))
      const intent = plan({ count, order, ranges })
      const started = performance.now()
      expect(recutPlan(intent).recut).toEqual([])
      expect(performance.now() - started).toBeLessThan(1000)
    })
  })

  describe('the run header and its pointers — D98 (card-names-the-run), D97 (run-refuses)', () => {
    /** The run a plan names, nothing in flight and no spike unless given. */
    const run = (intent: string, opts: { item?: number | null; inFlight?: number | null; spiking?: boolean } = {}) =>
      resolveRun({ intent, inFlight: opts.inFlight ?? null, spiking: opts.spiking ?? false, item: opts.item ?? null })

    /** The run, asserted to name a range it can walk. */
    const walkable = (r: ReturnType<typeof run>) => {
      if (!r.ok) throw new Error(`expected a run, got ${r.kind}`)
      return r
    }

    const STOP3 = 'review the card on a live boundary before the skills teach it'

    it('writes the bracket and the pointer for a landing range, a range down to one step, a list, and a bare range', () => {
      const r3 = walkable(run(plan({ done: through(5), ranges: SECTION })))
      expect(runSteps(r3)).toBe('steps 6-9')
      expect(runMove(r3)).toBe('run range 3 of 5 — `/plumbbob:run` (steps 6-9)')
      expect(runMove(walkable(run(plan({ done: through(8), ranges: SECTION }))))).toBe('run range 3 of 5 — `/plumbbob:run` (step 9)')
      expect(runMove(walkable(run(plan({ done: through(9), ranges: SECTION }))))).toBe('run range 4 of 5 — `/plumbbob:run` (step 10 to its pause)')
      const list = items('1. `/plumbbob:build 1-4`, **stop:** review it', '2. `/plumbbob:build 20,5-9`, **stop:** review it', '3. `/plumbbob:build 10-19`, **stop:** review it')
      expect(runSteps(walkable(run(plan({ count: 20, done: through(4), order: [1, 2, 3, 4, 20], ranges: list }))))).toBe('steps 20,5-9')
    })

    it('prints the header for a landing range and a bare one, with each form of the grant line', () => {
      const r3 = walkable(run(plan({ done: through(5), ranges: SECTION })))
      expect(formatRunHeader(r3, 'steps 6-9')).toBe(
        ['run  range 3 of 5 · steps 6-9 · ends at step 9\'s boundary', `     stop: ${STOP3}`, '     grant: steps 6-9'].join('\n'),
      )
      expect(formatRunHeader(r3, null).split('\n')[2]).toBe('     grant: none')
      expect(formatRunHeader(r3, 'range 9').split('\n')[2]).toBe('     grant: range 9, unlike the run')
      expect(formatRunHeader(r3, 'steps 11-12').split('\n')[2]).toBe('     grant: steps 11-12, unlike the run')
      const bare = walkable(run(plan({ done: through(9), ranges: SECTION })))
      expect(formatRunHeader(bare, null)).toBe(
        [
          "run  range 4 of 5 · step 10 · ends at step 10's pause",
          "     stop: at step 10's pause, pick the label the docs will name",
          '     grant: none, as a bare range builds to its pause',
        ].join('\n'),
      )
      expect(formatRunHeader(bare, 'auto').split('\n')[2]).toBe('     grant: auto, unlike the run')
    })

    it('ends the header where the walk ends, after the step in flight leads it', () => {
      const inside = walkable(run(plan({ done: through(5), ranges: SECTION }), { inFlight: 8 }))
      expect(formatRunHeader(inside, 'steps 6-9').split('\n')[0]).toBe("run  range 3 of 5 · steps 8,6-7,9 · ends at step 9's boundary")
      const one = walkable(run(plan({ done: through(8), ranges: SECTION }), { inFlight: 9 }))
      expect(formatRunHeader(one, 'steps 9').split('\n')[0]).toBe("run  range 3 of 5 · step 9 · ends at step 9's boundary")
    })

    it('words each refusal as the dashboard pointer with its remedy', () => {
      const pointer = (r: ReturnType<typeof run>) => (r.ok ? null : runRefusalMove(r))
      const at5 = plan({ done: through(5), ranges: SECTION })
      const four = plan({ done: through(10), ranges: SECTION.replace(/^5\. [\s\S]*$/m, '') })
      const cut = plan({ done: through(5), order: [1, 2, 3, 4, 5, 6, 7, 11, 8], ranges: SECTION })
      expect(pointer(run(plan({ done: through(5) })))).toBe(
        'cut the ranges — `/plumbbob:refine ranges` (the plan declares none; `/plumbbob:build` builds step 6 alone)',
      )
      expect(pointer(run(four))).toBe('re-cut the ranges — `/plumbbob:refine ranges` (no range names step 11)')
      expect(pointer(run(cut))).toBe(
        're-cut the ranges — `/plumbbob:refine ranges` (range 3 of 5 needs a re-cut: the build order puts step 11 inside it)',
      )
      expect(pointer(run(at5, { item: 2 }))).toBe('run range 3 of 5 — `/plumbbob:run` (steps 6-9; range 2 of 5 has landed)')
      expect(pointer(run(at5, { item: 7 }))).toBe('run range 3 of 5 — `/plumbbob:run` (steps 6-9; the plan has no range 7)')
      expect(pointer(run(plan({ done: through(12), ranges: SECTION })))).toBeNull()
      expect(pointer(run(at5, { inFlight: 12, item: 3 }))).toBe(
        'finish step 12 — `/plumbbob:verify` (or `/plumbbob:abandon` it; a run names range 5 of 5, which holds it)',
      )
      expect(pointer(run(at5, { spiking: true }))).toBe('close the spike — `plumbbob spike done`')
      // Two the spec's list leaves to the code: a span typed, and a step in flight no range names.
      const build = { intent: at5, inFlight: null, spiking: false }
      expect(pointer(resolveRunArgs('2-4', build))).toBe('run range 3 of 5 — `/plumbbob:run` (steps 6-9; a run names one range)')
      expect(pointer(run(plan({ done: through(5), ranges: SECTION.replace(/^5\. [\s\S]*$/m, '') }), { inFlight: 11, item: 3 }))).toBe(
        'finish step 11 — `/plumbbob:verify` (or `/plumbbob:abandon` it; no range names it)',
      )
      // A refusal whose stand-in refuses too points at the stand-in's refusal.
      expect(pointer(run(four, { item: 2 }))).toBe('re-cut the ranges — `/plumbbob:refine ranges` (no range names step 11)')
    })

    /** The dashboard input for a plan at the boundary, nothing parked. */
    const input = (intent: string, extra: Partial<OrientInput> = {}): OrientInput => ({
      ...base,
      intent,
      buildLog: '',
      checkpoints: 'step 5 1a2b3c4d\n',
      ...extra,
    })

    it('prints the header above the dashboard, the run marked requested and the pointer naming it', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const out = formatRunDashboard(input(intent), run(intent), 'steps 6-9')
      expect(out.startsWith(
        [
          "run  range 3 of 5 · steps 6-9 · ends at step 9's boundary",
          `     stop: ${STOP3}`,
          '     grant: steps 6-9',
          '',
          'PlumbBob — Ranged   [DESIGN]',
        ].join('\n'),
      )).toBe(true)
      expect(out).toContain('  ▸ 6  Step 6   ← requested')
      expect(out).not.toContain('← next\n        done when')
      expect(out.endsWith('next → run range 3 of 5 — `/plumbbob:run` (steps 6-9)')).toBe(true)
    })

    it('marks range N requested at its first undone step, and the step in flight when one leads the run', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const five = formatRunDashboard(input(intent), run(intent, { item: 5 }), 'steps 11-12')
      expect(five).toContain('  ▸ 11  Step 11   ← requested')
      expect(five.endsWith('next → run range 5 of 5 — `/plumbbob:run` (steps 11-12)')).toBe(true)
      const paused = formatRunDashboard(input(intent, { inFlight: 8 }), run(intent, { inFlight: 8 }), 'steps 6-9')
      expect(paused).toContain('  ▸ 8  Step 8   ← requested')
      expect(paused).toContain('PlumbBob — Ranged   [BUILD]')
      expect(paused.endsWith('next → run range 3 of 5 — `/plumbbob:run` (steps 8,6-7,9)')).toBe(true)
    })

    it('prints no header for a refusal: the dashboard as without the flag, its pointer the refusal', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const plain = formatOrientation(orient(input(intent)))
      const refused = formatRunDashboard(input(intent), run(intent, { item: 2 }), null)
      expect(refused).not.toContain('run  range')
      expect(refused).toBe(plain.replace(/next → .*$/, 'next → run range 3 of 5 — `/plumbbob:run` (steps 6-9; range 2 of 5 has landed)'))
      // Nothing left keeps the dashboard's own ending.
      const done = plan({ done: through(12), ranges: SECTION })
      expect(formatRunDashboard(input(done), run(done), null)).toBe(formatOrientation(orient(input(done))))
    })

    it('needs no special case for a waiting card: the run keeps its pointer, and nothing left keeps the card — D103 (stop-latched)', () => {
      const intent = plan({ done: through(5), ranges: SECTION })
      const walkable = formatRunDashboard(input(intent, { waiting: 2 }), run(intent), 'steps 6-9')
      expect(walkable).toContain('  ✓ 2  /plumbbob:build 2-5 · opus   ← stop card waiting')
      expect(walkable.endsWith('next → run range 3 of 5 — `/plumbbob:run` (steps 6-9)')).toBe(true)
      const done = plan({ done: through(12), ranges: SECTION })
      expect(formatRunDashboard(input(done, { waiting: 5 }), run(done), null).endsWith(
        "next → reply to range 5 of 5's stop card (`/plumbbob:finish` records it, then writes the report)",
      )).toBe(true)
      const refused = formatRunDashboard(input(intent, { waiting: 2 }), run(intent, { item: 2 }), null)
      expect(refused.endsWith('next → run range 3 of 5 — `/plumbbob:run` (steps 6-9; range 2 of 5 has landed)')).toBe(true)
    })

    it('prints no header for a plan without ranges, only the pointer that says to cut them', () => {
      for (const ranges of [undefined, PLACEHOLDER]) {
        const intent = plan({ done: through(5), ranges })
        const out = formatRunDashboard(input(intent), run(intent), null)
        expect(out).not.toContain('run  range')
        expect(out).not.toContain('  ranges')
        expect(out.endsWith('next → cut the ranges — `/plumbbob:refine ranges` (the plan declares none; `/plumbbob:build` builds step 6 alone)')).toBe(true)
      }
    })
  })
})

describe('the range readout', () => {
  // Four steps, the first three a landing range with a seam each, the fourth a
  // bare range still to come.
  const RANGED = `# Ranged

## Steps

1. [x] Step 1, **done when:** it works
   - seam: \`src/one.ts\`
2. [x] Step 2, **done when:** it works
   - seam: \`src/two.ts\`, \`test/two.test.ts\`
3. [x] Step 3, **done when:** it works
   - seam: \`src/three/\`
4. [ ] Step 4, **done when:** it works
   - seam: \`src/four.ts\`

## Build ranges

1. \`/plumbbob:build 1-3\`, **stop:** review the three before step 4 builds on them
2. \`/plumbbob:build 4\`, **stop:** at step 4's pause, decide
`

  /** A full sha made of one character, so its short form is easy to read back. */
  const sha = (c: string): string => c.repeat(40)
  const LEDGER = [`baseline ${sha('a')}`, `plan ${sha('b')}`, `step 1 ${sha('1')}`, `step 2 ${sha('2')}`, `step 3 ${sha('3')}`].join('\n')
  const STATS = {
    '1': { startedAt: '2026-10-18T10:00:00.000Z', landedAt: '2026-10-18T10:20:00.000Z' },
    '2': { startedAt: '2026-10-18T10:21:00.000Z', landedAt: '2026-10-18T10:50:00.000Z' },
    '3': { startedAt: '2026-10-18T10:51:00.000Z', landedAt: '2026-10-18T11:30:00.000Z' },
  }
  const COMMITS = {
    [sha('1')]: [
      { path: 'src/one.ts', added: 10, removed: 2 },
      { path: '.plumbbob/builds/x/build-log.md', added: 5, removed: 1 },
    ],
    [sha('2')]: [
      { path: 'src/two.ts', added: 20, removed: 0 },
      { path: 'test/two.test.ts', added: 30, removed: 0 },
    ],
    [sha('3')]: [{ path: 'src/three/a.ts', added: 4, removed: 4 }],
  }
  const GREEN = { ok: true, total_duration_ms: 60_000, checks: [{ name: 'lint', ok: true }, { name: 'test', ok: true }] }
  // The model's three judgment rows, as a range's detail writes them.
  const JUDGED = parseRecap(
    ['── recap · range 1 of 2 ──', 'proof        met', 'decisions    honored: D1 (one), D2 (two)', 'constraints  all honored', ''].join('\n'),
    'range',
  )?.rows

  /** The range readout measured from the fixture, with any field swapped. */
  const measure = (over: Partial<RangeInput> = {}) =>
    measureRange({
      range: parseBuildRanges(RANGED).ranges[0] as BuildRange,
      intent: RANGED,
      checkpoints: LEDGER,
      stats: STATS,
      commits: COMMITS,
      between: [sha('3'), sha('2'), sha('1')],
      summary: GREEN,
      ...over,
    })

  /** The fence and the Verdict a stop card would render from a measure and the model's rows. */
  const render = (m: RangeMeasure) => {
    const rows = { ...JUDGED, ...m.rows }
    const { ladder, worst } = foldVerdict(rows, m.stats, 'range')
    return {
      lines: recapLines(rows, { steps: m.steps, diff: m.diff, spent: m.spent, constraints: 4 }),
      verdict: `${ladder.glyph} ${ladder.state}${worst === null ? '' : ` (${worst})`}`,
    }
  }

  it('measures a clean range: every step landed, held to its own seam, the diff summed, and the time spent', () => {
    const { lines, verdict } = render(measure())
    expect(lines).toEqual([
      'steps        3 of 3 landed',
      '             - 1 1111111 · 2 2222222 · 3 3333333',
      'check        green: 2 of 2 checks, 3 landings',
      'proof        met',
      'decisions    2 of 2 honored',
      'constraints  4 of 4 honored',
      'seam         held: 3 of 3 steps, no strays',
      'diff         +64 -6 across 4 files',
      'spent        90 min · green first run at every landing',
    ])
    expect(verdict).toBe('● Plumb')
  })

  it("holds each step to its own seam, so a path in a neighbor's seam is still a stray", () => {
    const commits = { ...COMMITS, [sha('3')]: [...(COMMITS[sha('3')] ?? []), { path: 'src/one.ts', added: 1, removed: 1 }] }
    const m = measure({ commits })
    expect(m.rows.seam).toEqual({
      verdict: 'advisory',
      word: 'strayed',
      evidence: "strayed: 1 path outside step 3's seam",
      pointer: 'src/one.ts',
    })
    const { lines, verdict } = render(m)
    expect(lines).toContain("seam         strayed: 1 path outside step 3's seam")
    expect(lines).toContain('             → src/one.ts')
    // The file two commits touched counts once; its lines count in both.
    expect(lines).toContain('diff         +65 -7 across 4 files')
    expect(verdict).toBe('◐ A hair off (seam strayed)')
  })

  it('names each strayed step on its own line when two or more strayed', () => {
    const commits = {
      ...COMMITS,
      [sha('1')]: [...(COMMITS[sha('1')] ?? []), { path: 'src/x.ts', added: 1, removed: 0 }],
      [sha('3')]: [...(COMMITS[sha('3')] ?? []), { path: 'src/one.ts', added: 1, removed: 1 }, { path: 'src/y.ts', added: 2, removed: 0 }],
    }
    expect(measure({ commits }).rows.seam).toEqual({
      verdict: 'advisory',
      word: 'strayed',
      evidence: "strayed: 3 paths outside 2 steps' seams",
      items: ['step 1: src/x.ts', 'step 3: src/one.ts, src/y.ts'],
    })
  })

  it('fits a strayed step to its line by count, never a cut', () => {
    const long = Array.from({ length: 6 }, (_, i) => ({ path: `src/a/rather/long/path/number-${i}.ts`, added: 1, removed: 0 }))
    const commits = { ...COMMITS, [sha('1')]: long, [sha('3')]: [{ path: 'src/z.ts', added: 1, removed: 0 }] }
    const items = measure({ commits }).rows.seam?.items ?? []
    expect(items).toEqual(['step 1: src/a/rather/long/path/number-0.ts and 5 others', 'step 3: src/z.ts'])
  })

  it('carries a red run along the way on the spent row and the Verdict, never the check row', () => {
    const stats = { ...STATS, '2': { ...STATS['2'], redChecks: 2 } }
    const m = measure({ stats })
    expect(m.rows.check?.evidence).toBe('green: 2 of 2 checks, 3 landings')
    expect(m.spent).toBe('90 min · 2 red runs')
    expect(render(m).verdict).toBe('◐ A hair off (2 red runs before green)')
  })

  it('counts a step landed by hand on every row but the clock', () => {
    // Step 3 went through /plumbbob:verify: a checkpoint, a landedAt, and the
    // red run its gate refused, but no startedAt from `build`.
    const stats = { '1': STATS['1'], '2': STATS['2'], '3': { landedAt: '2026-10-18T15:00:00.000Z', redChecks: 1 } }
    const m = measure({ stats })
    expect(m.steps.items).toEqual(['1 1111111 · 2 2222222 · 3 3333333'])
    expect(m.rows.seam?.evidence).toBe('held: 3 of 3 steps, no strays')
    expect(m.diff).toBe('+64 -6 across 4 files')
    // The clock stops at step 2's landing; the red run still reads on both surfaces.
    expect(m.spent).toBe('50 min · 1 red run')
    expect(render(m).verdict).toBe('◐ A hair off (1 red run before green)')
  })

  it('reads `no checkpoint` for a step the ledger holds no commit for, and measures the rest', () => {
    const checkpoints = LEDGER.split('\n').filter((l) => !l.startsWith('step 2')).join('\n')
    const m = measure({ checkpoints })
    expect(m.steps).toEqual({ evidence: '3 of 3 landed', items: ['1 1111111 · 2 no checkpoint · 3 3333333'] })
    expect(m.rows.check?.evidence).toBe('green: 2 of 2 checks, 2 landings')
    expect(m.rows.seam?.evidence).toBe('held: 2 of 3 steps, no strays')
    expect(m.diff).toBe('+14 -6 across 2 files')
  })

  it('lists the steps in build order, the last landing of a step landed twice, and packs them by width', () => {
    const ordered = RANGED.replace('## Build ranges', '## Build order\n\n3, 1, 2, 4\n\n## Build ranges')
    const relanded = `${LEDGER}\nstep 1 ${sha('9')}`
    expect(measure({ intent: ordered, checkpoints: relanded }).steps.items).toEqual(['3 3333333 · 1 9999999 · 2 2222222'])
    // A landed step the line leaves out landed before the line was written, so it leads.
    const midRange = RANGED.replace('## Build ranges', '## Build order\n\n3, 2, 4\n\n## Build ranges')
    expect(measure({ intent: midRange }).steps.items).toEqual(['1 1111111 · 3 3333333 · 2 2222222'])
    const eight = `# Eight\n\n## Steps\n\n${Array.from({ length: 8 }, (_, i) => `${i + 1}. [x] Step ${i + 1}`).join('\n')}\n\n## Build ranges\n\n1. \`/plumbbob:build 1-8\`, **stop:** review them\n`
    const ledger = Array.from({ length: 8 }, (_, i) => `step ${i + 1} ${sha(String(i + 1))}`).join('\n')
    const items = measureRange({
      range: parseBuildRanges(eight).ranges[0] as BuildRange,
      intent: eight,
      checkpoints: ledger,
      stats: {},
      commits: {},
      between: [],
      summary: null,
    }).steps.items
    expect(items).toEqual(['1 1111111 · 2 2222222 · 3 3333333 · 4 4444444 · 5 5555555', '6 6666666 · 7 7777777 · 8 8888888'])
    expect(items.every((line) => `             - ${line}`.length <= 80)).toBe(true)
  })

  it('folds a revert and a commit outside the ledger across the range', () => {
    const reverted = measure({ stats: { ...STATS, '1': { ...STATS['1'], reverts: 1 } } })
    expect(render(reverted).verdict).toBe('◐ A hair off (1 revert in the range)')
    const outside = measure({ between: [sha('3'), sha('f'), sha('2'), sha('1')] })
    expect(outside.stats.outOfBand).toBe(1)
    expect(render(outside).verdict).toBe('◐ A hair off (1 commit outside the ledger)')
    // A step's fold keeps its own words.
    expect(foldVerdict({}, { driftWarnings: 0, redChecks: 0, reverts: 2, outOfBand: 0 }).worst).toBe('2 reverts on this step')
  })

  it('leaves out what it cannot measure: no summary, no seam, nothing countable', () => {
    const bare = RANGED.replace(/\n {3}- seam: .*$/gm, '')
    const m = measure({ intent: bare, summary: null, stats: {} })
    expect(m.rows).toEqual({})
    expect(m.spent).toBe(null)
    expect(m.diff).toBe('+64 -6 across 4 files')
    // At a stop the diff row never vanishes, even when the commits changed nothing.
    expect(measure({ commits: {} }).diff).toBe('+0 -0 across 0 files')
  })

  it('reads the range a span covers on the ledger, from the line before its first landing', () => {
    const ranges = parseBuildRanges(RANGED).ranges
    expect(rangeSpan(LEDGER, ranges[0] as BuildRange)).toEqual({ from: sha('b'), to: sha('3') })
    expect(rangeSpan(LEDGER, ranges[1] as BuildRange)).toBe(null)
    expect(rangeSpan(`step 1 ${sha('1')}`, ranges[0] as BuildRange)).toBe(null)
  })

  it("reads a range's recap only under the range scope, and a step's only under the step's", () => {
    const range = ['── recap · range 3 of 5 ──', 'proof        met', ''].join('\n')
    const step = ['── recap · step 2 of 3 ──', 'proof        met', ''].join('\n')
    expect(parseRecap(range, 'range')).toMatchObject({ n: 3, total: 5 })
    expect(parseRecap(range)).toBe(null)
    expect(parseRecap(step, 'range')).toBe(null)
    expect(parseRecap(step)).toMatchObject({ n: 2, total: 3 })
  })
})

describe('the proof line', () => {
  const NEW = [
    '# Proofs',
    '',
    '## Steps',
    '',
    '1. [ ] feat(limiter): read the cap from RATE_LIMIT_MAX',
    '   - seam: `src/limiter.ts`',
    '   - proof: `pnpm vitest run limiter` passes; the 6th request',
    '     in 60s returns 429',
    '2. [ ] docs: say what is done when the cap is hit',
    '   - seam: `README.md`',
    '3. [ ] Old form, **done when:** it still reads',
    '   - proof: the line wins',
    '',
  ].join('\n')

  it('parseSteps reads the proof line, its command, and the whole opener as the title', () => {
    const steps = parseSteps(NEW)
    expect(steps[0]).toMatchObject({ n: 1, title: 'feat(limiter): read the cap from RATE_LIMIT_MAX', planned: true })
    expect(steps[0]?.proof).toEqual({
      command: 'pnpm vitest run limiter',
      text: '`pnpm vitest run limiter` passes; the 6th request in 60s returns 429',
    })
  })

  it('every older spelling of the clause still reads as planned', () => {
    const old = [
      '## Steps',
      '',
      '1. [ ] On a sub-bullet',
      '   - **done when:** it works',
      '2. [ ] Bare on the opener, done when: it works',
      '3. [ ] The last step',
      '   - seam: `a.ts`',
      '',
      '- proof: `false` trailing prose, no part of step 3',
      '',
    ].join('\n')
    const steps = parseSteps(old)
    expect(steps[0]).toMatchObject({ planned: true, proof: { command: null, text: 'it works' } })
    expect(steps[1]).toMatchObject({ planned: true, proof: { command: null, text: 'it works' } })
    expect(steps[2]).toMatchObject({ planned: false, proof: null })
  })

  it('a step with no proof is unplanned, whatever words its title holds', () => {
    // The title says "done when" in passing; only a proof makes a step planned.
    expect(parseSteps(NEW)[1]).toMatchObject({ title: 'docs: say what is done when the cap is hit', planned: false, proof: null })
  })

  it('the proof line wins over the older clause, which still cuts the title', () => {
    expect(parseSteps(NEW)[2]).toMatchObject({ title: 'Old form', planned: true, proof: { command: null, text: 'the line wins' } })
  })

  it('the dashboard shows the next step under a proof row', () => {
    const out = formatOrientation(orient({ ...base, intent: NEW, buildLog: '', checkpoints: '' }))
    expect(out).toContain('        proof: `pnpm vitest run limiter` passes; the 6th request in 60s returns 429')
    expect(out).not.toContain('done when:')
  })

  it('parseRecap reads the row under its older done-when label as the proof row', () => {
    const detail = ['── recap · step 2 of 3 ──', 'done-when    not met: the sixth request passed', 'decisions    none exercised', ''].join('\n')
    expect(parseRecap(detail)?.rows.proof).toEqual({ verdict: 'failing', word: 'not met', evidence: 'not met: the sixth request passed' })
    expect(foldVerdict(parseRecap(detail)?.rows ?? {}, { driftWarnings: 0, redChecks: 0, reverts: 0, outOfBand: 0 }).worst).toBe('proof not met')
  })

  it('proofRow states the command, its exit and its time, and a green one keeps them through the collapse', () => {
    const green = proofRow({ command: 'pnpm vitest run limiter', exitCode: 0, durationMs: 4210 })
    expect(green).toEqual({ verdict: 'true', word: 'met', evidence: 'met: `pnpm vitest run limiter` · exit 0 · 4.2s', measured: true })
    const lines = recapLines({ proof: green }, { diff: null, spent: null, constraints: 0 })
    expect(lines).toEqual(['proof        met: `pnpm vitest run limiter` · exit 0 · 4.2s'])
  })

  it('a red proofRow fails the fold and points at the captured output', () => {
    const red = proofRow({ command: 'false', exitCode: 1, durationMs: 12, output: '.plumbbob/.state/check/proof.txt' })
    expect(red).toEqual({
      verdict: 'failing',
      word: 'not met',
      evidence: 'not met: `false` · exit 1 · 0.0s',
      pointer: '.plumbbob/.state/check/proof.txt',
      measured: true,
    })
    expect(recapLines({ proof: red }, { diff: null, spent: null, constraints: 0 })).toEqual([
      'proof        not met: `false` · exit 1 · 0.0s',
      '             → .plumbbob/.state/check/proof.txt',
    ])
    expect(foldVerdict({ proof: red }, { driftWarnings: 0, redChecks: 0, reverts: 0, outOfBand: 0 })).toEqual({
      ladder: { glyph: '○', state: 'Out of plumb' },
      worst: 'proof not met',
    })
  })

  it('proofRow cuts a long command so the value fits the 67 columns', () => {
    const row = proofRow({ command: `node ${'x'.repeat(120)}`, exitCode: 0, durationMs: 1000 })
    expect(row.evidence.length).toBe(67)
    expect(row.evidence).toMatch(/…` · exit 0 · 1\.0s$/)
  })

  it('red proofs before green are an advisory, behind the red runs, and ride the spent row', () => {
    const stats = { driftWarnings: 0, redChecks: 0, redProofs: 2, reverts: 1, outOfBand: 0 }
    expect(foldVerdict({}, stats)).toEqual({ ladder: { glyph: '◐', state: 'A hair off' }, worst: '2 red proofs before green' })
    expect(foldVerdict({}, { ...stats, redChecks: 1 }).worst).toBe('1 red run before green')
    expect(spentRowValue({ now: Date.now(), turns: null, redChecks: 0, redProofs: 1, gateMs: 2000, driftWarnings: 0 })).toBe(
      '2s gate · green first run · 1 red proof',
    )
  })
})
