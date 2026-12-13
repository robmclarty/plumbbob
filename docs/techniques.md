# Techniques: the methods behind the loop

PlumbBob is a small set of methods for building *with* an LLM while staying the one who
decides. This page is the **reference for those methods**: what each one is, the problem
it solves, and the file, command, or state that carries it. It is the middle layer of
three docs:

- [`attention-first-development.md`](attention-first-development.md) (the **why**):
  attention is the scarce resource, and the principles that follow from protecting it;
  [`why.md`](why.md) is the case for it, the edges that hold the line and the measure
  of what the latch bought.
- **This page** (the **what and how**): each named technique, on its own.
- [`happy-path.md`](happy-path.md) (the **worked example**): every technique in one
  end-to-end cycle.

You drive everything from your editor with `/plumbbob:*` skills. The skills shell out to
the CLI, so in the loop you rarely type it. It is a first-class path on its own: every verb
runs from a terminal, and a few (`use`, `handoff`, `defer`, `check`, `agent`) have no
skill of their own. [`cli-only.md`](cli-only.md) drives one build that way. New here?
Install from the [README](../README.md), read [`happy-path.md`](happy-path.md) for the
narrative, and keep this page open to look up any piece by name.

## The one law

> **Vibe to execute, never vibe to decide.**

Every technique below serves this. Vibing (generating and reacting one prompt at a time)
is fine *once every decision being carried out was already made on a surface outside the
chat*. It turns into a slot machine only when deciding and executing fuse: when the design
is still being settled while code is already flowing. The methods exist to keep those two
apart.

## Externalize the plan onto two durable surfaces

The exhaustion of working with an LLM is a working-memory problem: you cannot *produce*
your own intent and *consume* the model's output in the same moment: consuming overwrites
producing. So the plan does not live in your head (the flood erases it) or in the chat
(it is ephemeral). It lives in two plain files in the build's tracked folder
(`.plumbbob/builds/<slug>/`) that survive the flood and ride the branch into the PR.
**The chat is the hand; the docs are the head.**

- **`intent.md`: what you decided, before any code.** Your canonical intent: the Frame,
  the Decisions, the Constraints, the Steps, and any Open questions. When the model floods
  you, you read this page, not your memory.
- **`build-log.md`: the live ledger.** Where you are (Steps), what you parked (Park list),
  how you triaged it (Harvest), and the dated audit trail (Log).

Both are plain markdown you can edit by hand at any time. The skills author and maintain
them for you, but nothing is hidden; open the files and look.

## Decisions before code

The unit of work is a **decision, not a diff.** Progress is measured in choices resolved,
not lines generated; code is the *derived output* of settled decisions. `intent.md` is
structured to force that order:

- **Frame** (the problem in plain words): the **Problem**, the **smallest thing** that
  solves it, what **done looks like**, and what you are **explicitly NOT doing** (so scope
  cannot creep). You write this first, before any solution.
- **Decisions**: the settled calls, one line each, each with the *because* that mattered,
  and each **slugged where it is born** (`D1 (in-memory-bucket): single instance today`).
  The slug travels: everywhere the plan or the verify pass refers back, it copies the gloss
  (`D1 (in-memory-bucket)`), never a bare `D1`, so the reference reads on its own, without
  flipping back to look the number up.
- **Constraints**: the hard rules the build must honor (`C1 (no-new-deps): no new dependencies`),
  slugged and referenced the same way. `verify` and `refine` read the diff against these.
- **Open questions**: holes you could *not* settle on paper. They are never guessed into a
  Decision; the opener says how it resolves (`*resolve by:*` decide, spike, or ask), and
  an unresolved fork becomes a spike instead. A real one expands in place: an opener plus
  a `*plain:*` sub-line (a cold-reader explanation, stakes included) and a `*lean:*`
  sub-line (the model's proposed resolution), so you can answer it without a round-trip
  back to the chat, and it self-collapses to one line once resolved. The plan card tables
  them, a row per question (the question linked to its entry, why it matters, the lean),
  and one reply, `yes to all leans`, settles the lot
  ([D118 (questions-table)](decisions.md#d118)). A question the work will answer is
  deferred rather than guessed: `plumbbob defer Q3 "<what settles it>"` marks the opener
  `*deferred:*`, and the question stays open but counts apart from the ones that wait on
  you ([D120 (deferred-questions)](decisions.md#d120),
  [D123 (defer-records)](decisions.md#d123)).

The shape underneath is one rule: **compress what's settled, expand what's pending.**
Decisions and Constraints stay terse because they are re-injected into every step: those
tokens recur; an open question's prose is read once, by a human deciding, so it earns the
room to explain itself.

This is also what lets you look back and say the calls were yours: they were written down,
as decisions, before any code existed.

## Steps as small, verifiable increments

Under `## Steps`, the plan is a numbered list where **every step carries two things**: a
**proof** and a **seam**.

```markdown
1. [ ] feat(limiter): add a token-bucket limiter
   - seam: `src/limiter.ts`, `test/limiter.test.ts`
   - proof: `pnpm vitest run limiter` passes; the 6th request in 60s returns 429
```

- The **proof** is a falsifiable criterion the verify pass can actually check: ideally
  a test or check result. When the line opens on a command in backticks, as this one
  does, `plumbbob checkpoint` runs that command once the gate is green, and a red proof
  refuses the checkpoint the way a red check does. A proof that opens on words (`proof:
  the 6th request in 60s returns 429`) runs nothing, and the verify pass judges it.
- The **seam** is the exact set of paths the step will touch.

`/plumbbob:plan` authors the **whole** list up front, so the happy path is to plan once and
build per step. Only **one step is in flight at a time.** Later steps may be fuzzier than
the first; that is fine; you sharpen the next one just-in-time with `/plumbbob:step` (empty
input auto-syncs it to what the build has already taught you) right before you build it.

### The seam is awareness, not a lock

The seam is the step's declared blast radius. When you enter a step, the CLI records it in
the build folder's `SEAM` marker (and the step number in `STEP`) so the dashboard can show
what is in flight. The seam is **orientation only**: a label on the map, not a fence. It tells you
and the model where the
step is supposed to live, so straying out of it is a visible signal rather than a silent
sprawl.

### The step title is the commit subject

A step's title line is not just a label; it *is* the Conventional-Commit subject that
lands when the step checkpoints (`type(scope): description`). Author it once, as a
plain single line: an author-written prefix (`fix(parser): handle empty seam`) is
honored verbatim, while a bare prose title (`Add the token bucket`) defaults to `feat`
and gets de-capitalised to match Conventional style. Load-bearing detail (file paths,
module names) stays out of the title and lives in the step's **seam** instead: the
title has to read as plain English and as a clean subject line at the same time, and a
jammed-in path breaks that. Aim for **≤72 characters** (GitHub's subject convention):
a soft guideline, not a lint.

The **scope** (the `(scope)` in `type(scope): description`) resolves through a
fallback chain, most specific first: a scope named in the title itself, then the
build's own default (a `**Scope:**` header authored once in `intent.md` at plan time),
then the build's slug, then no scope at all. A step's own `(scope)` should name the
code area it touches (`plan`, `commitmsg`); the build-default names the feature as
the catch-all. A build that sets neither behaves exactly as it always has: slug-derived
scope, `feat` default.

If the diff drifts from the planned title before the verify pause, `/plumbbob:build` and
`/plumbbob:verify` present a reconciled subject for your explicit approval rather than
silently swapping it in; with nothing presented, the deterministic title-derived
subject lands.

## The build loop and the verify tick

Plan once, then repeat one tick per step until the list is done. The tick (whether
`/plumbbob:build` runs it or you run `/plumbbob:verify` over your own edits) is always the
same five beats:

```text
check  →  self-review  →  validate  →  PAUSE  →  checkpoint
```

1. **Check**: run the heavy gate (`plumbbob check`). Red stops the tick; there is nothing
   to approve yet.
2. **Self-review**: read the diff against the step's proof, the Decisions, and the
   Constraints in one structured pass. Surface every mismatch; fix nothing here.
3. **Validate**: state, yes or no, whether the proof is met, with the evidence.
4. **Pause**: present all of it and **stop**, waiting for your explicit approval.
5. **Checkpoint**: *only after you approve*, run the gate again and then the proof's
   command when it has one, commit the work, record the SHA, flip the step to `[x]`, and
   return to DESIGN.

### The pause is a clock, not a lock

The pause is the whole product. A hard file lock (one that *refuses* edits in the wrong
state) buys nothing: a determined model routes around it, so its only product is forced
ritual. PlumbBob uses a **clock** instead: nothing blocks
your edits, but the loop does a step's labor and then *pulls up to a line* (the verify
pause) and idles there until you approve. **Pull, not block.** You stay the decider not
because a wall refuses you, but because the system stops and waits for you to be the clock.
Re-firing the next run, or the next build, *is* the clock tick.

The plan is held the same way. Nothing stops an edit to `intent.md` in the middle of a
step, by you or by the model. PlumbBob keeps a copy of the plan as it was last approved,
and when the file differs from that copy at a pause, the card says so in a `plan` row of
its own and shows the diff beneath the Readout. A run you granted stops at that step
instead of landing it, because the grant was for the plan as it stood when you typed it
([D162 (plan-edit-shown)](decisions.md#d162)). The edit is never refused; it is never
carried past you either.

What the loop pulls up to has a fixed shape ([the turn anatomy](presentation.md)): a
**Summary** of the outcome, a **Readout** of measured rows (the check, the proof, the
decisions and constraints, the seam, the diff with each changed file beneath it, what the
step spent), the **Your Call** block naming the replies, a state table headed by the
**Verdict** on a four-rung ladder (`● Plumb`, `◐ A hair off`, `○ Out of plumb`,
`✗ Not standing`) with the step **Now** in flight and **Next Up** beneath it, then the
model's **Recommendation** and one link to the rest of its story. The CLI measures whatever can be measured and the
model supplies only the judgment, so the block reads the same from any model on any day.
You reply with one of four moves: `looks good` lands the step; `expand` (or any question)
shows more and changes nothing, closing on a one-line reminder rather than the whole block
again (`show the pause` brings it back); anything that reads as direction is taken as the
fix, answered with what moved and closed on the same line, and nothing lands until you say
`looks good`; `revert` winds the work back.

> **Unattended option: `--auto`.** `/plumbbob:build --auto` lets the agent self-review and
> approve in your place, then chain to the next step until done. It halts the moment the
> check goes red or the self-review finds a mismatch, and at each bare range's pause, a call
> the plan reserves for you ([D94 (auto-and-stops)](decisions.md#d94)). A step range like `/plumbbob:build 1-3`
> is a bounded `--auto`: it self-approves through step 3, then stops, and a run (below) is
> the same walk over a range the plan cut. These are the only paths that checkpoint without
> a human pause, and only because you asked for it by name.

### Build ranges say where the clock stops

**The plan says where you will be asked, before any code.** A pause at every step is the
right clock for a short build and an expensive one for a long build, where most steps need
no call from anyone: checkride's polyglot build cut its last 45 steps into six ranges. A
typed range runs a stretch on your word, but which stretches are safe to run is judgment,
and it used to live in your head. The plan writes it down instead, under
`## Build ranges`, one item per range: the command that defines it, then `**stop:**` and
the call that ends it.

```markdown
1. `/plumbbob:build 1`, **stop:** at step 1's pause, pick refill-on-read or a timer
   - model: opus
2. `/plumbbob:build 2-3`, **stop:** try six logins yourself, then `/plumbbob:finish`
   - model: sonnet
```

A range ends where a human call is due (a decision the plan leaves open, a review before
later steps build on what landed, or a thing only you can do) and nowhere else. The
command's form says which kind: a bare `1` builds the step to its pause, so the call is
made before it lands, and a span lands every step it names and stops at the boundary after
the last. `/plumbbob:plan` cuts the ranges with the steps, and `/plumbbob:step`,
`/plumbbob:refine`, and `/plumbbob:harvest` keep them true as the plan changes
([D92 (build-ranges)](decisions.md#d92)). `plumbbob order` re-cuts them to follow the
build order it writes, so a step moved by `/plumbbob:order` lands in the range that now
holds its neighbours; only a drift no order can settle is flagged, with
`/plumbbob:refine ranges` as the move ([D109 (ranges-follow-the-order)](decisions.md#d109)).

**You type the run; the plan names the steps.** `/plumbbob:run` runs what is left of the
range holding the next step, and `/plumbbob:run 2` runs range 2 by its item number, so the
step numbers stay the plan's to know ([D95 (run-verb)](decisions.md#d95)). The card names
the run on the range line beneath Next Up, with the steps it will land beside it
(`|  | **Range 2** on Sonnet: /plumbbob:run (steps 2-3) |`). A range grants nothing on its own: the turn
hook mints the run's grant from the plan as you type it, frozen at the keystroke, and the
latch lands only those steps ([D96 (plan-names-the-grant)](decisions.md#d96)). A bare
range's run builds its step to the pause the plan reserved. A span's run lands each step on
green with no pause between them and ends on the **stop card**: the range's review, measured
across its steps, with every open park in a table beneath it, why it matters and a lean
proposed for each ([D100 (stop-card)](decisions.md#d100)). One reply settles the card:
`looks good` records the review and every lean, a change is answered in the model's words
and closes on the one-line reminder, and `/plumbbob:run` records it and runs the next
range. `/plumbbob:build` stays the granular move, one step to its pause whatever
the ranges say. [`runs.md`](runs.md) walks a plan through its runs, a blocker that re-cuts
a range included, and sets each beside the manual moves it replaces.

### The pluggable executor reads the diff, not the author

`/plumbbob:build` is the default way to turn a planned step into code, but it is
**swappable**.
Implement a step by hand, in a vibe session, or with another harness, and run
`/plumbbob:verify` instead; it runs the identical tick and **reads the diff, not who wrote
it.** PlumbBob is the harness-agnostic spine; how the diff appears is a slot you fill
however you like.

## Checkpoints and reverts as the safety net

A **checkpoint** is one commit per verified step. `plumbbob start` records the baseline
HEAD, and each checkpoint appends `step N <git-sha>` to the build's `checkpoints` file. The
git footprint is **additive only**: cheap Conventional-Commit markers (`<type>(<scope>):
<description>`, with a `plumbbob step N` line in the body) on your feature branch that your
normal squash-merge collapses at PR time. PlumbBob never rewrites pushed history.

**Revert** is the undo. `/plumbbob:revert` does a `git reset --hard` to the last checkpoint
(or `--to <n>` for a specific step, with the baseline as the fallback), discarding the
half-done step. It is careful about two things:

- **Your plan survives.** The build folder is tracked now, so a bare `reset --hard` *would*
  discard it; `revert` snapshots `builds/<slug>/` to a temp dir before the reset and
  restores it after ([**C4 (never-destroy)**](decisions.md#c4)), so park lines and intent edits made during the step are not
  lost, even reverting to a baseline that predates the folder.
- **Only the step's work is removed.** Untracked files *inside the seam* are cleaned up;
  files outside it are left alone.

A step in flight has a third exit beside checkpoint and revert. `/plumbbob:abandon` drops
the attempt and keeps the working-tree diff exactly where it is, clearing only the
in-flight markers, so the step stays planned and the work stays yours to rework or commit
by hand ([D79 (abandon-keeps-work)](decisions.md#d79)).

## Capture, don't chase: park and harvest

Attention has momentum, and breaking focus to chase a new idea costs far more than the idea
is worth in the moment. So mid-step ideas are **captured, not acted on.**

- **Park** (`/plumbbob:park <idea>`, or bare to use the idea you just raised) composes one tidy,
  tagged line, shows it to you for a quick OK, then appends it to the Park list in
  `build-log.md`; then you go straight back to the step. Capture is the only thing that
  happens; the idea is out of your head and the step in flight stays protected.
- **Harvest** (`/plumbbob:harvest`) runs at a **step boundary** (back in DESIGN, never
  mid-step) and triages the list. Each item gets exactly one class:

| Class | Meaning | Action |
| ------- | --------- | -------- |
| **blocker** | the plan was wrong or incomplete; cannot proceed | fold into `intent.md`, handle now |
| **tangent** | a different path, not clearly better (the default) | defer or kill |
| **pivot signal** | real evidence the whole approach is wrong | stop and replan |

You call each one; the skill only proposes. Almost everything that *feels* like a pivot is
a tangent; require a failed assumption, not a shinier idea, before you pivot.

A range piles up parks, since no harvest runs between the steps inside it, so a run's stop
card carries the harvest: every open park under its handle (`P3`, the third line ever
parked) with a lean proposed, and one reply calls them all. `looks good` locks in each lean;
`make P3 a blocker` changes one first. `plumbbob harvest` records the result either way.

## Spikes: when the design will not settle

Some forks cannot be decided on paper. A **spike** is a throwaway experiment for exactly
that. `/plumbbob:spike <slug>` creates a sibling git worktree and branch per option
(`spike/<slug>-a`, `spike/<slug>-b` by default) *outside* the repo, where you try each fork
in isolation while the main tree stays put; `/plumbbob:spike done` removes every spike
worktree and branch and returns you to DESIGN. The point is not the code you write in there;
it is the **verdict**: which option won and why, recorded back in `intent.md` before you
build for real. Every spike also leaves a durable receipt: `spike-NN-<slug>.md` in the
build folder, scaffolded from `templates/spike-report.md` the moment the worktrees open,
so the findings accrue while the experiment is live and outlive the teardown. A planned
step that *is* the experiment (one titled `spike: …`) gets the same receipt without the
worktrees from `/plumbbob:spike report <slug>` (the verb is `plumbbob spike report <slug>`).

## Refine: keep intent true

`intent.md` is only useful while it is honest. `/plumbbob:refine` keeps it that way, in three
modes (`[focus | ranges]`):

- **Attack**: give the Frame and Decisions a cold, adversarial read and surface holes:
  ambiguities, unhandled edge cases, hidden assumptions, collisions with existing code.
  Each becomes a one-line **Open question**, never a Decision, because resolving a hole is
  your convergence, not the model's.
- **Repair**: when the plan has drifted from what the code actually does, propose the edits
  that bring it back in line, shown before/after and written only on your approval.
- **Ranges** (`/plumbbob:refine ranges`): re-cut the whole `## Build ranges` section
  against the plan as it stands, by the rule `/plumbbob:plan` cuts it with, for the drifts
  `plumbbob order` cannot settle. A landed range stays as written, since its call was made.

Where `/plumbbob:step` sharpens the *next step*, `refine` works the *whole plan*. Reach for
it right after planning to stress-test a fresh frame, or mid-build when a blocker rewrites
the design. The plan pause already carries refine's tip: `/plumbbob:plan` gives the framed
plan one cold read under the same lens, surfacing without appending, and its
recommendation says `Approve it` or names the worst hole and points at refine for the
rest. Refine is where the real adversary looks; the recommendation is an estimate.

## Position is derived, not stored

PlumbBob stores no state machine. The phase the dashboard shows is *derived* from what is
on disk:

- **DESIGN** (at a boundary): planning, reviewing, or between steps (no step in flight).
- **BUILD**: a `STEP` file is present, so a step is in flight.
- **SPIKE** (the `SPIKE` marker is present): experimenting in throwaway worktrees.

The phase **gates nothing.** It is computed by `/plumbbob:status` to tell you where you
are and what to do next; it is a position on a map, not a locked door. `.plumbbob/.state/STATE`
itself is the session sentinel and the active-build cursor in one: its presence means a
session is live, and its content names the build every verb acts on (`plumbbob use` moves
it). `status` is the move you fire any time you are unsure: it prints the dashboard (the
title and phase, the step list, the ranges block, the last checkpoint, the build order when
it departs from the numbering, and the park and question counts, the questions split into
the ones to answer and the ones deferred) and names the single next move.

## Two tiers of checks

The checks come in two tiers with different jobs:

- **Light** (the `post-edit` hook): a non-blocking, file-scoped lint pass that runs after
  each edit and injects any findings into the model's context so it self-corrects in flow.
  It never blocks an edit, and it exists because the model cannot see your editor's LSP, so
  the light tier *serves the model*. It is gated on an active build: a repo with an empty or
  absent `.plumbbob/.state/STATE` (no active-build cursor) behaves like plain Claude Code.
- **Heavy** (the full project check): checkride ([D32 (checkride-gate)](decisions.md#d32); in this repo: tsc, oxlint,
  ast-grep, fallow, vitest, markdownlint-cli2, vale, cspell, a citation scanner, the
  built-in link check, the keyframes check of the root `keyframes.md`, and the publish build
  that emits `dist/`), overridable per repo via the
  `"check"` key in `.plumbbob/settings.json`. It is **not** a hook; it runs *inside* the verify tick, which
  refuses to checkpoint while it is red. The hard gate lives on the deliberate boundary, not
  on every keystroke. The per-turn gate behind the Stop hook runs the same checks minus
  vitest (`gate.skip: ["test"]` in `checkride.config.json`, since the suite is about 53 of
  the full check's 56 seconds); `pnpm check` and the checkpoint still run it.

## Calibration: size the process to the work

Ceremony destroys attention too, so the amount of process scales with the work. Knowing how
much a task deserves is itself the skill; when in doubt, smaller.

- **Tiny** (a typo, a one-liner): no session. Just fix it.
- **Small** (a contained bug or change): a short Frame, two or three decisions, one or two
  steps; build, verify, checkpoint.
- **Medium** (a feature touching a few modules): the full loop above.
- **Large or architectural**: out of scope for PlumbBob; that is a job for a fully
  autonomous build.

## Finish: close out without ceremony

When the goal is done, `/plumbbob:finish` ends the build. It writes a `report.md` **by
default** (what shipped, the decisions and why, what was parked and how it was classified,
the final status, and the deferred tangents that become future work), but there is **no
refuse-without-report gate**; guidance offers the artifact, it does not wall the exit. Then
`plumbbob finish` appends a `## Footprint` section (the contract paths touched, how the
steps were proved, and the size; [D166 (finish-footprint)](decisions.md#d166)), a
`## Checkpoints` list of the SHAs and a `## Stats` table (a row
per step: red checks, drift warnings, reverts, wall-clock, and plan edits when a step
landed with an edited plan) to the report, makes the final
commit (subject `chore(<scope>): finish`), and clears the control state. It writes **no
separate archive copy**: the build's `builds/<slug>/` folder is tracked, so it merges into
`main` with the branch and rides into the PR.

## Where each technique lives

Every method maps to a skill you fire, the mechanical verb it shells (if any), and the
artifact it reads or writes. The skills are all `disable-model-invocation`, so *you* fire
every move and `/plumbbob:status` always names the next one.

| Technique | Skill | CLI verb | Artifact / state |
| ----------- | ------- | ---------- | ------------------ |
| Frame and plan the goal | `/plumbbob:plan` | `plumbbob start` | `intent.md`, session opened |
| Sharpen the next step | `/plumbbob:step` | `plumbbob order` when the new step must land before an existing one | `intent.md` `## Steps` |
| Stress-test or repair the plan | `/plumbbob:refine` | none (edits markdown) | `intent.md` |
| Say where the build stops | `/plumbbob:plan` (kept true by step, refine, harvest, order) | `plumbbob order` (re-cuts `## Build ranges` to follow `## Build order`) | `intent.md` `## Build ranges` |
| Set the build order | `/plumbbob:order` | `plumbbob order` | `intent.md` `## Build order`, `## Build ranges` |
| Leave a question to the work | a `defer Q3 until …` reply at the plan card or refine | `plumbbob defer` | `intent.md` `## Open questions` |
| Run a range | `/plumbbob:run` | `plumbbob status --run`, the turn hook | `GRANT`, `RUN` |
| Review a landed range | `/plumbbob:run` | `plumbbob handoff --stop`, `plumbbob harvest` | the build's `detail.md`, `build-log.md` Log and Harvest |
| Build a step | `/plumbbob:build` | `plumbbob build` | `SEAM`, `STEP` (in-flight) |
| Verify and checkpoint | `/plumbbob:verify` | `plumbbob check`, `plumbbob checkpoint` | `checkpoints` |
| Render the pause | `/plumbbob:build`, `/plumbbob:verify` | `plumbbob handoff` | the build's `detail.md` |
| Orient | `/plumbbob:status` | `plumbbob status` | reads everything |
| Capture an idea | `/plumbbob:park` | `plumbbob park` | `build-log.md` Park list |
| Triage parked ideas | `/plumbbob:harvest` | `plumbbob harvest` | `build-log.md` Harvest |
| Experiment on a fork | `/plumbbob:spike` | `plumbbob spike` | worktrees, `SPIKE` marker |
| Undo a step | `/plumbbob:revert` | `plumbbob revert` | `git reset`, `checkpoints` |
| Drop a step, keep its work | `/plumbbob:abandon` | `plumbbob abandon` | the in-flight markers, `build-log.md` Log |
| Reconcile the session's state | `/plumbbob:recover` | `plumbbob recover` | the untracked control files |
| Switch or resume a build | none (CLI verb) | `plumbbob use` | `STATE` cursor |
| Close out the goal | `/plumbbob:finish` | `plumbbob finish` | `builds/<slug>/report.md` |

---

*New to PlumbBob? Install from the [README](../README.md), read
[`happy-path.md`](happy-path.md) to see one full cycle, and keep this page as the reference
for any piece you want to understand. The philosophy underneath (attention as the scarce
resource) is in [`attention-first-development.md`](attention-first-development.md).*
