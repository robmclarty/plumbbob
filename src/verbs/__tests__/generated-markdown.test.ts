// The gate's blind spot, covered: the repo's own markdownlint run ignores
// `.plumbbob/**` because build records are append-only, so a lint bug in the
// markdown the CLI generates never fails this repo. It fails the consumer
// whose docs gate lints everything, which is exactly how the first-park
// blank-line bug and the Stats table's mixed pipes shipped. These tests lint
// what the CLI actually writes, in a throwaway repo, under the same rules
// .markdownlint-cli2.jsonc enforces on the docs we track.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { main } from 'markdownlint-cli2'
import { start } from '../start.ts'
import { park } from '../park.ts'
import { finish } from '../finish.ts'
import { checkpoint } from '../checkpoint.ts'
import { handoff } from '../handoff.ts'
import { harvest } from '../harvest.ts'
import { appendToSection, checkpointLogLine } from '../../lib/buildlog.ts'
import {
  buildLogPath,
  bumpStepStat,
  checkpointsPath,
  detailPath,
  intentPath,
  reportPath,
  stampStepStat,
  stepPath,
  turnPath,
  writeControl,
} from '../../lib/sidecar.ts'
import { settingsPath } from '../../lib/settings.ts'
import { cleanupTempRepos, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'

afterAll(cleanupTempRepos)

// Mirror of .markdownlint-cli2.jsonc's `config` block: the default rules minus
// the five prose choices that file documents (wrapping, inline HTML, italic
// guidance, bare fences, comment openers). Inlined rather than read from the
// file, because the file is jsonc and this test should not grow a parser; when
// the config block changes, change this mirror with it.
const RULES = {
  default: true,
  MD013: false,
  MD033: false,
  MD036: false,
  MD040: false,
  MD041: false,
}

// Lint the given files with markdownlint-cli2's programmatic API and return
// the findings, one `file:line error MDxxx/...` string each. Empty means clean.
async function lintFindings(dir: string, files: ReadonlyArray<string>): Promise<ReadonlyArray<string>> {
  const findings: string[] = []
  await main({
    argv: files.map((f) => relative(dir, f)),
    directory: dir,
    logMessage: () => {},
    logError: (message) => findings.push(message),
    optionsOverride: { config: RULES },
  })
  return findings
}

describe('generated markdown lints clean under a consumer-strict gate', () => {
  it('a fresh start: the stamped build-log and intent', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Lint the templates', '--slug', 'lint-the-templates']))
    expect(await lintFindings(dir, [buildLogPath(dir), intentPath(dir)])).toEqual([])
  })

  it('the first park and the first Log line: a list opening after prose', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Park then log', '--slug', 'park-then-log']))
    captureIo(() => park(dir, ['a first idea']))
    captureIo(() => park(dir, ['a second idea']))
    // The first checkpoint's Log append, without the checkpoint fixture: the
    // verb composes exactly these two calls on the same file.
    const path = buildLogPath(dir)
    const logged = appendToSection(
      readFileSync(path, 'utf8'),
      'Log',
      checkpointLogLine('2026-08-26', 1, 'a1b2c3d4e5f6', 'First step'),
    )
    writeFileSync(path, logged as string)
    expect(await lintFindings(dir, [path])).toEqual([])
  })

  it('a checkpoint with a detail file: the record nested under the Log line, fence and lists included', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Log the record', '--slug', 'log-the-record']))
    writeFileSync(intentPath(dir), '# Log the record\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n')
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    writeFileSync(
      detailPath(dir),
      [
        '# Detail · Step 1 · First',
        '',
        '── recap · step 1 of 1 ──',
        'proof        met',
        'decisions    none exercised',
        'constraints  all honored',
        '',
        '## Summary',
        '',
        'A works now, and the story below has a list and a fence of its own.',
        '',
        '## 1 The first move',
        '',
        'The whole story, in two paragraphs.',
        '',
        '- one thing it tried',
        '- one thing it dropped',
        '',
        '```ts',
        'export const a = 1',
        '```',
        '',
        '## 2 The second move',
        '',
        '## Recommendation',
        '',
        'Approve it. Nothing is off, and one command shows it:',
        '```sh',
        'node src/a.ts',
        '```',
        'Run it before you land.',
        '',
      ].join('\n'),
    )
    await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(readFileSync(buildLogPath(dir), 'utf8')).toContain('  **Summary**: A works now')
    expect(readFileSync(buildLogPath(dir), 'utf8')).toContain('shows it:\n\n  ```sh\n  node src/a.ts\n  ```\n\n  Run it')
    expect(await lintFindings(dir, [buildLogPath(dir)])).toEqual([])
  })

  it("a stop's record: the lean table nested under the range's Log line, a pipe in a park included — D112 (lean-table), D125 (linked-park-names)", async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Record the stop', '--slug', 'record-the-stop']))
    writeFileSync(
      intentPath(dir),
      [
        '# Record the stop',
        '',
        '## Steps',
        '',
        '1. [x] First — **done when:** a works.',
        '   - seam: `src/a.ts`',
        '2. [x] Second — **done when:** b works.',
        '   - seam: `src/b.ts`',
        '',
        '## Build ranges',
        '',
        '1. `/plumbbob:build 1-2`, **stop:** review both before the next',
        '',
      ].join('\n'),
    )
    mkdirSync(join(dir, 'src'), { recursive: true })
    const shas = ['a', 'b'].map((name, i) => {
      writeFileSync(join(dir, 'src', `${name}.ts`), `export const ${name} = ${i}\n`)
      execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
      execFileSync('git', ['-C', dir, 'commit', '-q', '-m', `step ${i + 1}`], { stdio: 'ignore' })
      return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    })
    writeFileSync(checkpointsPath(dir), shas.map((sha, i) => `step ${i + 1} ${sha}\n`).join(''))
    captureIo(() => park(dir, ['test isFile()||isFIFO() first (tangent)']))
    captureIo(() => park(dir, ['a second idea']))
    writeFileSync(
      detailPath(dir),
      [
        '# Detail · Range 1 · review both before the next',
        '',
        '── recap · range 1 of 1 ──',
        'proof        met',
        '',
        '## Summary',
        '',
        'Both steps landed inside their seams.',
        '',
        '## Harvest',
        '',
        '- P1 → tangent: it can wait',
        '  - why: the check reads both kinds of file',
        '- P2 → blocker: the next range reads it',
        '',
        '## Recommendation',
        '',
        'Approve it. Both steps held.',
        '',
      ].join('\n'),
    )
    writeControl(turnPath(dir), '4\n')
    expect(captureIo(() => handoff(dir, ['--stop'])).code).toBe(0)
    writeControl(turnPath(dir), '5\n')
    expect(captureIo(() => harvest(dir, [])).code).toBe(0)
    const log = readFileSync(buildLogPath(dir), 'utf8')
    // With no title, the park's own text names it, linked to the list's heading, which the lint below resolves.
    expect(log).toContain('  | **P1**: [test isFile()\\|\\|isFIFO() first (tangent)](#park-list) | the check reads both kinds of file | tangent: it can wait |')
    expect(await lintFindings(dir, [buildLogPath(dir)])).toEqual([])
  })

  it('the detail file a pause leaves on disk: headings that ran into their bodies, settled by handoff', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Settle the detail', '--slug', 'settle-the-detail']))
    writeFileSync(intentPath(dir), '# Settle the detail\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n')
    writeControl(stepPath(dir, 'settle-the-detail'), '1\n')
    // The shape a model produces when it skips the template's blank lines.
    writeFileSync(
      detailPath(dir),
      [
        '# Detail · Step 1 · First',
        '',
        '── recap · step 1 of 1 ──',
        'proof        met',
        'decisions    none exercised',
        'constraints  all honored',
        '## Summary',
        'A works now.',
        '## 1 The first move',
        'The whole story.',
        '## Recommendation',
        'Approve it. Nothing is off.',
        '',
      ].join('\n'),
    )
    expect((await lintFindings(dir, [detailPath(dir)])).some((f) => f.includes('MD022'))).toBe(true)
    const { code } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(await lintFindings(dir, [detailPath(dir)])).toEqual([])
  })

  it('a plan commit with a cold read: the plan line and its record', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Log the read', '--slug', 'log-the-read']))
    writeFileSync(intentPath(dir), '# Log the read\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n')
    writeFileSync(detailPath(dir), '# Detail · Plan · Log the read\n\n## 1 The done-when names no test\n\nNothing in the seam is a test file.\n\n## Recommendation\n\nSharpen step 1 first. Its done-when names no test.\n')
    await captureIoAsync(() => checkpoint(dir, ['--plan']))
    expect(readFileSync(buildLogPath(dir), 'utf8')).toContain('plan committed')
    expect(await lintFindings(dir, [buildLogPath(dir)])).toEqual([])
  })

  it('the plan card with its open questions: the three-column table, a pipe in a lean included, and a Deferred line — D118 (questions-table), D120 (deferred-questions)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Ask first', '--slug', 'ask-first']))
    writeFileSync(
      intentPath(dir),
      [
        '# Ask first',
        '',
        '## Steps',
        '',
        '1. [ ] First — **done when:** a works.',
        '   - seam: `src/a.ts`',
        '',
        '## Open questions',
        '',
        '- <a id="q1"></a>**Q1 (pipe-or-not)**: Does `a | b` read as one command?, *resolve by:* decide',
        '  - *plain:* A pipe in a cell must not split its row.',
        '  - *lean:* Yes, `a | b` is one.',
        '- <a id="q2"></a>**Q2 (cache-ttl)**: How long is `a | b` cached?, *deferred:* 2026-10-31, until the first week of traffic',
        '',
      ].join('\n'),
    )
    const card = join(dir, 'card.md')
    // The plan sits above the card's rule, and the card's trailing blank line is
    // the turn's own, so the file gets a heading in place of one and ends on a newline.
    const printed = captureIo(() => handoff(dir, ['--plan'])).stdout
    writeFileSync(card, `${printed.replace(/^\n---\n\n/, '# The plan\n\n').trimEnd()}\n`)
    expect(await lintFindings(dir, [card])).toEqual([])
  })

  it('the finish report: Checkpoints and a Stats table', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Stats table', '--slug', 'stats-table']))
    writeFileSync(reportPath(dir), '# Report\n')
    stampStepStat(dir, 'stats-table', 1, 'startedAt', '2026-08-26T10:00:00Z')
    stampStepStat(dir, 'stats-table', 1, 'landedAt', '2026-08-26T10:30:00Z')
    bumpStepStat(dir, 'stats-table', 1, 'redChecks')
    captureIo(() => finish(dir))
    expect(await lintFindings(dir, [reportPath(dir)])).toEqual([])
  })

  it('the finish report: a Footprint of three lines above Checkpoints and the Stats table — D166 (finish-footprint)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Footprint lines', '--slug', 'footprint-lines']))
    writeFileSync(intentPath(dir), '# Footprint lines\n\n## Steps\n\n1. [x] First\n   - seam: `src/`\n   - proof: the page reads right\n')
    writeFileSync(settingsPath(dir), JSON.stringify({ contractPaths: ['src/shared/'] }))
    // One landed step, as a checkpoint leaves it: a commit, and its line on the ledger.
    mkdirSync(join(dir, 'src', 'shared'), { recursive: true })
    writeFileSync(join(dir, 'src', 'shared', 'types.ts'), 'export type A = 1\n')
    execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'step 1'], { stdio: 'ignore' })
    const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    writeFileSync(checkpointsPath(dir), `${readFileSync(checkpointsPath(dir), 'utf8')}step 1 ${sha}\n`)
    writeFileSync(reportPath(dir), '# Report\n')
    bumpStepStat(dir, 'footprint-lines', 1, 'redChecks')
    captureIo(() => finish(dir))
    // All three lines are in the file linted, so a clean run is not a vacuous one.
    expect(readFileSync(reportPath(dir), 'utf8')).toContain(
      '\n## Footprint\n\n- **Contract**: touched `src/shared/` (step 1)\n- **Proof**: 0 of 1 step by a command; step 1 in words\n- **Size**: 1 file, +1 -0, over 1 step\n\n## Checkpoints\n',
    )
    expect(await lintFindings(dir, [reportPath(dir)])).toEqual([])
  })
})
