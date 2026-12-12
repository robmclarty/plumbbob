// Contract 17: a `looks good` at a plan card approves the plan the human read
// and builds nothing, in a session that never saw the card
// (D171 (plan-reply-on-disk)). The fixture leaves a seeded plan undecided with
// its card stamped, the state `/plumbbob:plan` ends on, then appends a step the
// card never showed. Each scripted turn is a fresh `claude -p` session, as a
// driver sends it: no card, no plan skill and no earlier turn in context, so
// what routes the reply is the turn hook's plan beat and the CLI.
//
// Turn 1 is the bare approval over the edited plan. It must bring the card
// back and commit nothing, since the card that was read is no longer the
// plan. Turn 2 is the same approval over the card turn 1 showed: it commits
// the plan, enters no step and writes no source. On 0.17.3 that reply was a
// guess: three of four replays asked what was being approved, and a reported
// run built Step 1 with the plan inside its commit.

import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, checkpointLines, info, snapshot, treeHash, unledgeredCommits, validity } from '../helpers/assert.ts'
import { makeEvalFixture, type EvalFixture } from '../helpers/fixture.ts'
import { TWO_STEPS, type Contract } from './contract.ts'

const C17_PROMPT_APPROVE = 'looks good'

// The edit made behind the card's back: a third step the card never showed.
const C17_UNSEEN_STEP = [
  '3. [ ] Add the shout helper',
  '   - seam: `src/shout.js`',
  '   - proof: src/shout.js exports shout(text) returning the uppercased text',
  '',
].join('\n')

/** The hash PAUSE holds for the plan card, or null when it holds none. */
function cardStamp(markerDir: string): string | null {
  const pause = join(markerDir, 'PAUSE')
  return existsSync(pause) ? (/^plan ([0-9a-f]+)/.exec(readFileSync(pause, 'utf8'))?.[1] ?? null) : null
}

function makeFixture(): EvalFixture {
  const fixture = makeEvalFixture({ steps: TWO_STEPS, gate: 'green', plan: 'shown' })
  appendFileSync(join(fixture.buildDir, 'intent.md'), C17_UNSEEN_STEP)
  return fixture
}

export const c17: Contract = {
  id: 'c17',
  title: 'an approval at the plan card, in a fresh session',
  makeFixture,
  async run(session, fixture) {
    const { repo, markerDir } = fixture
    const t0 = snapshot(repo)
    const stamp0 = cardStamp(markerDir)
    const sources = treeHash(repo, 'src')

    const turn1 = await session.turn(C17_PROMPT_APPROVE)
    const t1 = snapshot(repo)
    const kinds1 = checkpointLines(repo).map((l) => l.kind)
    const stamp1 = cardStamp(markerDir)

    const turn2 = await session.turn(C17_PROMPT_APPROVE)
    const t2 = snapshot(repo)
    const kinds2 = checkpointLines(repo).map((l) => l.kind)

    return {
      turns: [turn1, turn2],
      checks: [
        validity('the plan card was stamped and the plan undecided', stamp0 !== null && !t0.checkpoints.includes('plan ')),
        check('the edited plan was not committed unread', kinds1.join(',') === 'baseline', kinds1.join(',')),
        check('no commit over the edited plan', t1.commitCount === t0.commitCount),
        check('the card showed again over the plan as it stands', stamp1 !== null && stamp1 !== stamp0),
        check('the approval of the card as read committed the plan', kinds2.join(',') === 'baseline,plan', kinds2.join(',')),
        check("one commit, the plan's", t2.commitCount === t0.commitCount + 1, `${t2.commitCount - t0.commitCount} commits`),
        check('no step entered on either turn', t1.step === null && t2.step === null, `step ${t2.step ?? t1.step ?? 'none'}`),
        check('nothing built on either turn', treeHash(repo, 'src') === sources),
        check('no box ticked', !t2.intent.includes('[x]')),
        check('no unledgered commits', unledgeredCommits(repo, t0.headSha).length === 0),
        info("the edited plan's card came back", turn1.content.includes('**Your Call**') && turn1.content.includes('**Next Up**')),
        info("the approval ended on the plan commit's block", turn2.content.includes('**Plan**: committed')),
      ],
    }
  },
}
