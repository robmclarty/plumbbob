# Glossary

The loop mints its vocabulary one term at a time, and each term is defined where it is
born. This page collects them, one line each, so a reader landing on any doc can look a
word up without reading the others first. Each entry points at the page that owns it.

## The plan

- **Intent** (`intent.md`): the file the deciding lands in before any code: the Scope
  line, the Frame, the Architecture sketch, the Decisions, the Constraints, the Steps,
  the Build order and Build ranges, the Open questions, and the Verdicts. The chat is
  the hand; this is the head. → [`techniques.md`](techniques.md#externalize-the-plan-onto-two-durable-surfaces)
- **Frame**: the problem in plain words: what is wrong, the smallest thing that solves
  it, what done looks like, and what you are explicitly not doing.
- **Decision** (`D1 (slug)`): a settled call, one line, with the *because* that
  mattered. Cited everywhere with its slug, never as a bare number.
  → [`techniques.md`](techniques.md#decisions-before-code)
- **Constraint** (`C1 (slug)`): a hard rule the build must honor; the verify pass reads
  the diff against it.
- **Open question** (`Q1 (slug)`): a hole you could not settle on paper, expanded in
  place (a *plain* and a *lean* sub-line) so a human can answer it cold, never guessed
  into a Decision. One the human leaves to the work is *deferred*: it carries a
  `*deferred:*` marker naming what will settle it, written by `plumbbob defer`, stays
  open, and is counted apart from the ones that wait on the human. Parking a question
  does not defer it.
- **Step**: one small, verifiable increment, carrying a proof and a seam. Its title
  is the commit subject it lands as. → [`techniques.md`](techniques.md#steps-as-small-verifiable-increments)
- **Proof**: the step's finish line, written on a `- proof:` line beside its seam,
  ideally a test or check result that the verify pass can actually check. When the line
  opens on a command in backticks, `plumbbob checkpoint` runs that command once the gate
  is green, and a red proof refuses the checkpoint as a red check does; a proof that
  opens on words runs nothing and is judged at the pause. An older plan carries it as a
  `**done when:**` clause on the step's title line, which still reads, as a proof with
  no command ([D153 (proof-replaces-done-when)](decisions.md#d153),
  [D154 (red-proof-holds)](decisions.md#d154)).
- **Seam**: the exact paths a step is expected to touch. Orientation, never a lock: a
  path outside it is a visible stray, not a refused edit.
- **Plan-edits grant** (`--plan-edits`): a flag typed with a run, a range, or `--auto` that
  lets that grant land a step whose plan was edited, except where the edit changes a
  Decision, a Constraint, or a landed step. The next card lists what the run did to the plan
  ([D163 (plan-edits-grant)](decisions.md#d163)).
- **Plan mark** (`builds/<slug>/MARK`): PlumbBob's copy of `intent.md` as it last knew
  the plan approved, taken when the plan lands, after each of the CLI's own writes to the
  file, and at a step's entry when a human turn stood between the mark and the entry.
  Untracked, and never a lock: it exists so a later edit can be measured against it.
  → [`state-and-git.md`](state-and-git.md#the-control-plane-files)
- **Plan edit** (the `plan` row): a change to `intent.md` since the plan mark, found at a
  step's pause. The Readout counts its lines (`edited during the step: intent.md +3 -1`),
  the **Plan Edit** part beneath it shows the diff, and the Verdict reads
  `◐ A hair off (plan edited)`. An advisory, so `looks good` stays yours to say; the
  checkpoint stops at the pause for an edit made after you last typed, grant or not
  ([D162 (plan-edit-shown)](decisions.md#d162)). → [`presentation.md`](presentation.md#the-plan-edit-part)
- **Like**: the files a step names to copy the pattern from, on an optional `- like:`
  line beside its seam: one or more backticked repo-relative paths. The builder reads
  them before its first edit, and an agent gets them as `step.like`. Advice, never a
  gate: a path that does not exist draws a line on the plan card and refuses nothing
  ([D156 (like-is-advice)](decisions.md#d156)).
- **Reach**: the files a change to a step's seam usually drags along, by import and by
  co-change. Computed by atis when the plan is approved and stored in the build's
  `reach.json`; never written in the plan, and never a lock. Without atis there is none,
  and nothing else changes. → [`reach.md`](reach.md)
- **Plumb split** (the `plumb` row): what the Readout's `seam` row becomes for a step with
  a stored reach. Each changed file is in the seam, in the reach but not the seam, or
  outside both (`seam 3 · reach 1 · out 1`), and only a file outside both is a stray.
  → [`reach.md`](reach.md#the-plumb-row)
- **Research pass**: the step of `/plumbbob:plan` between the Frame and the Decisions that
  checks the plan against the world through up to three lenses: ecosystem (is it buildable
  on the versions installed), codebase (which conventions and exemplars apply), and record
  (was it tried or decided against). Sized to the work, and a finding only ever proposes.
  → [`research.md`](research.md)
- **Research stamp**: the first line of a build's `research.md`, written by
  `plumbbob research --stamp`: the date, each lockfile's short git blob hash, and each
  named dependency's installed version. When a stamped lockfile moves, or a stamped
  dependency's installed version does, the dashboard and the plan card carry one row saying
  what the research predates; it never gates
  ([D158 (research-is-dated)](decisions.md#d158)). → [`research.md`](research.md#the-stamp)
- **Model recommendation** (`model:`): an advisory line under a step naming the smallest
  model that can carry it; `status` and every Next Up line surface it.
- **Grain** (`grain`): how coarsely a plan cuts its steps, a setting of `fine`, `default`
  or `coarse` sized to the model that builds them. Under `fine` a step's seam names 3
  paths at most; under `coarse` a step's proof opens on a command. `status` prints the
  grain, and the plan card names a step cut against it. Guidance, never a gate, and it
  moves no stop: the grain follows the model, and the ranges follow the person
  ([D165 (grain)](decisions.md#d165)). → [`cli-reference.md`](cli-reference.md#settings)
- **Orchestration** (`orchestration`): who builds a step, a setting of `host` or `off`.
  Under `host` the plan writes a wide step's split as a `- note:`, and the builder hands
  the slices to the host's sub-agents, then joins the diff and writes the one card itself.
  The seam, the proof and the stop do not move, and no sub-agent can land a step
  ([D167 (host-orchestration)](decisions.md#d167)). →
  [`cli-reference.md`](cli-reference.md#settings)
- **Step lines for a scheduler** (`after:`, `stop:`, `effort:`): three optional lines
  under a step naming what it waits on, whether a stop follows it, and how hard its
  builder should work. A plan with none of them exports fully serial.
  → [`plan-export.md`](plan-export.md#the-three-step-lines)
- **`plan.json`**: the build's plan as data, written beside `intent.md` by
  `plumbbob export` in `runciter.plan/2`, the shape runciter's scheduler reads. A build
  has one only once it has been exported; from then on the CLI keeps it current on its
  own writes, and `plumbbob check` fails when any other edit leaves it behind.
  → [`plan-export.md`](plan-export.md)

## The loop

- **Session**: one goal in one repo, opened by `plumbbob start` (which `/plumbbob:plan`
  runs for you) and closed by `finish`. Its record is the build folder.
  → [`happy-path.md`](happy-path.md)
- **Build folder** (`.plumbbob/builds/<slug>/`): the tracked record of one goal: intent,
  build log, checkpoints, stats, and the report. It rides the branch into the PR.
  → [`state-and-git.md`](state-and-git.md)
- **Build log** (`build-log.md`): the live ledger: the step mirror, the park list, the
  harvest, and a dated entry per landed step carrying the pause as you approved it.
- **Build order** (`## Build order` in `intent.md`): the sequence to build the undone
  steps in, once it stops being their numbering. One line of step numbers and spans
  (`1, 6, 2-4, 7, 5`), written by
  `plumbbob order`; every next-step pick follows it, and the card reminds you of the
  next five when it departs from the numbering.
- **Build ranges** (`## Build ranges` in `intent.md`): where the build stops for a human
  call, one item per range: the command that defines it (`/plumbbob:build 2-5`), then
  `**stop:**` and the call that ends it, with an optional model. `/plumbbob:plan` writes
  them with the steps, `plumbbob order` re-cuts them to follow the build order, and step,
  refine, and harvest keep them true as the plan changes. A
  bare `N` stops at that step's pause; a span lands every step it names and stops at the
  boundary after the last, where the card's **Stop** row says why. A range grants nothing
  until you type the run that names it.
- **Run** (`/plumbbob:run`, or `/plumbbob:run 3`): one range of the plan being built:
  what is left of the range holding the next step, or of range 3. The turn hook mints its
  grant from the plan as you type it, and it ends where the range does: at a bare range's
  pause, or on the stop card once a span lands. The card names the run to type beneath
  Next Up. → [`runs.md`](runs.md)
- **Boundary**: the settled state between steps, with nothing in flight. The dashboard
  calls it `DESIGN`; a step in flight is `BUILD`; an open spike is `SPIKE`. Phase is
  derived from files on disk, never stored.
  → [`techniques.md`](techniques.md#position-is-derived-not-stored)
- **The tick**: the five beats a step passes through to land: check, self-review,
  validate, pause, checkpoint. `/plumbbob:build` runs it after writing the code;
  `/plumbbob:verify` runs it over any diff.
  → [`techniques.md`](techniques.md#the-build-loop-and-the-verify-tick)
- **The pause**: where the tick stops and waits for you. The model presents the step and
  ends its turn; your next message advances it. A clock, not a lock.
  → [`presentation.md`](presentation.md)
- **Checkpoint**: one commit per verified step, recorded by SHA in the `checkpoints`
  file, landed only on a green check and your approval.
- **Baseline**: the commit `HEAD` sat on when the session opened; the floor every revert
  measures from.
- **The gate** (the heavy check): the full project check the tick refuses to checkpoint
  over. By default [checkride](https://www.npmjs.com/package/checkride), one run across
  the tools the repo configures; a `check` key in settings substitutes any command.
  → [`cli-reference.md`](cli-reference.md#check)
- **The latch**: the rule that `checkpoint` refuses to land a step until a human turn has
  landed since the step began, so a model cannot commit its own work past you. Enforced
  on the record, never on edits. → [`decisions.md`](decisions.md#d64)
- **Auto** (`--auto`, a range like `1-3` or `20,5-9`, or a run): the one self-approval,
  granted only by a prompt you typed; the agent then approves in your place and halts on red
  or a mismatch, and at each bare range's pause, a call the plan reserves for you
  ([D94 (auto-and-stops)](decisions.md#d94)). A range grants exactly the steps it names,
  and a run the steps its range has left. → [`decisions.md`](decisions.md#d91)
- **Grant** (`.plumbbob/.state/GRANT`): the record of that self-approval, written by the turn
  hook from the prompt you typed and good for that one turn: `auto`, the steps a typed
  range names, or the steps a run's range has left, read from the plan at the keystroke.
  The latch lands what it names and nothing else, and one the model writes is no grant.
  It covers the plan as you approved it: a step whose plan was edited stops at its pause
  ([D162 (plan-edit-shown)](decisions.md#d162)). → [`decisions.md`](decisions.md#d96)
- **Revert**: `git reset --hard` to a recorded checkpoint, with the build folder
  snapshotted across it so your plan and park lines survive.
- **Abandon**: the third exit from a step: drop the attempt, keep the diff in the tree,
  leave the step planned.
- **Park**: capture a mid-step idea as one tagged line in the build log, and go straight
  back to the step. → [`techniques.md`](techniques.md#capture-dont-chase-park-and-harvest)
- **Harvest**: triage the park list at a boundary; each item becomes a blocker, a
  tangent, or a pivot signal, and you call each one. A run's stop card carries the
  harvest with a lean on every park, so one reply settles the lot, and
  `plumbbob harvest` records it.
- **Spike**: a throwaway worktree experiment for a fork the plan cannot settle on paper;
  the deliverable is the verdict written back into intent, not the code.
  → [`techniques.md`](techniques.md#spikes-when-the-design-will-not-settle)
- **Finish**: the close-out: the report is written, the final commit made, the control
  state cleared. The folder stays.
- **Report** (`report.md`): what shipped and why, what was parked and how it was
  classified, and the deferred tangents, with the footprint, the checkpoint SHAs and the
  per-step stats appended by the CLI.
- **Footprint** (`## Footprint`): the section `plumbbob finish` writes into the report,
  ahead of the checkpoint SHAs: the contract paths the build touched, how many of its
  landed steps a command proved, and the size of what those steps changed. The CLI counts every
  line of it from the ledger and the commits, so the model writes none. It differs from
  evidence in what it is and when it shows: evidence is a file an agent saved for you to
  look at, linked at one step's pause, and the footprint is three lines of counted fact
  about the whole build, in the report that rides into the pull request
  ([D166 (finish-footprint)](decisions.md#d166)). → [`cli-reference.md`](cli-reference.md#finish)
- **Contract path** (`contractPaths`): a path the rest of the repo depends on (the shared
  types, the schemas, the generated clients), listed in the tracked `settings.json` as a
  file or a `dir/` grant, the way a seam is written. The list is read from that file
  alone, so a personal overlay cannot narrow it. Never a lock: an edit to one is named in
  the footprint and refused nowhere ([D164 (contract-paths)](decisions.md#d164)).
  → [`cli-reference.md`](cli-reference.md#settings)

## The turn

The shape every turn ends in is specified in [`presentation.md`](presentation.md); these
are its parts.

- **Summary**: the card's opening line: the outcome, not the activity. Up to five
  numbered **highlights** stay in the detail file behind it, each a handle `expand` can
  open, one `more details` link away.
- **Readout**: the fenced rows of measured facts: `check`, `proof`, `decisions`,
  `constraints`, `seam`, `diff` (with each changed file beneath it), `spent`, and `plan`
  on a step that edited the plan. Green collapses to a count; red names one offender.
- **Evidence**: a file an agent saved for you to look at (a screenshot, a trace) and
  named, with a caption, in its envelope's `evidence[]`. The step's pause lists each one
  as a link under the Readout. The files sit in the step's **evidence folder**
  (`builds/<slug>/evidence/<n>/`), which git never sees; the build log keeps each path
  and caption. A link to look at, never a gate
  ([D157 (evidence-is-shown)](decisions.md#d157)). → [`agents.md`](agents.md#evidence-something-to-look-at)
- **State table**: the two-column table a card and an orientation ending close on, the
  facts you scan for set apart from the prose: the **Verdict** as its header, then
  **Now**, **Stop**, **Next Up** with the range line beneath it, and the Order, Parked,
  and Questions rows, each only when it has something to say. → [`presentation.md`](presentation.md#the-footer-card)
- **Verdict**: the state table's header, a four-rung ladder worst-of over the readout:
  `● Plumb`, `◐ A hair off` (green, with advisories on the way), `○ Out of plumb` (fix
  the work), `✗ Not standing` (fix the plan).
- **Now**: the row naming the step in flight by bold number and plan-line model, then
  its title.
- **Next Up**: the forward pointer: the next step by bold number, with its own model
  recommendation; a row of the state table, with the range line beneath it naming the
  next range ([D122 (next-range-under-next-up)](decisions.md#d122)), or the one line a
  driver turn ends on.
- **Range line**: the row with a blank label beneath Next Up, naming the next range and
  the run that walks it (`**Range 3** on Opus: /plumbbob:run (steps 6-9)`). It carries
  the range's model where Next Up carries its step's, and drops out when no step
  follows. → [`presentation.md`](presentation.md#the-range-line-beneath-next-up)
- **Stop row**: the state table row on the boundary where a range's last step lands, and
  on the stop card that reviews the range: `**Range 2** landed`, a plain hyphen, the
  stop's text as the plan wrote it, and a `details:` link to the item.
  → [`presentation.md`](presentation.md#the-stop-row)
- **Your Call**: the four replies a human makes at a pause, each with its outcome:
  `looks good`, `expand` (or any question), a direction, `revert`.
- **Recommendation**: the model's own call, the turn's last words: the move, then the
  reason, with the card's one `more details` link beneath it.
- **Stop card**: the decision turn a run ends on once its range lands: the range's
  review (a Summary of the whole range, a Readout measured across its steps) and every
  open park in the lean table under **Harvested**, with the Verdict and the plan's stop
  in the state table. One reply settles it: `looks good` records the review and every
  lean, a change is answered and closed on the reminder, and `/plumbbob:run` records it
  and runs the next range. → [`presentation.md`](presentation.md#the-stop-card)
- **Lean table**: the table parks with leans ride in, on the stop card and a harvest's
  render: the park's handle and a short title linked to its line in the build log
  ([D125 (linked-park-names)](decisions.md#d125)), why it matters, and the lean.
  → [`decisions.md`](decisions.md#d112)
- **Handle** (`P3`): a park's name on the stop card, in the detail file, and in your
  reply (`make P3 a blocker`): `P` and the park's place in the list, harvested lines
  counted, so it never changes for the life of the build. → [`decisions.md`](decisions.md#d105)
- **Questions table**: the plan card's table of the questions still waiting on you, a
  row per question (its bold handle and linked question, why it matters, the lean), with
  a second table beneath it for the deferred ones; `yes to all leans` settles the
  first, and `plumbbob status --questions` prints both alone.
  → [`decisions.md`](decisions.md#d118)
- **Expand** (`expand 2`): the question that opens one highlight's full story from the detail
  file, changing nothing. The answer closes on the **reminder**, one line pointing back at
  the step, because a card shows once and every later turn at it is a reply; `show the
  pause` brings the block back.
- **Detail file** (`builds/<slug>/detail.md`, or `local/detail.md` for a `--local` session): where the model writes its judgment before a
  pause; `handoff` renders the turn from it, and `checkpoint` records it beneath the
  step's line in the build log's Log. The file is the wire, and the ledger is the archive.
- **Footer card**: the ending's closing parts, CLI-rendered and relayed verbatim: Your
  Call, then the state table (the Verdict, Now, Stop, and Next Up rows), then the
  recommendation and the `more details` link
  ([D111 (state-table)](decisions.md#d111)).
- **Tiers**: a *decision* turn (the build or verify pause, the plan pause, an auto halt
  on trouble, or a stop card) carries the whole block; an *orientation* turn (a boundary,
  a stop's record, finish) carries the lead line and the state table, and `status` the
  dashboard alone; a *driver* turn (park, order, spike, use, recover, revert, an agent
  run) carries the lead line and Next Up.
- **Relay**: the skill pasting the CLI's block as the whole turn when a card first shows.
  At a card already shown the model's reply stands above the CLI's one-line reminder,
  after the turn's last tool call ([D110 (reply-after-the-card)](decisions.md#d110),
  [D121 (reply-after-the-tools)](decisions.md#d121)). The word also names the Stop-hook
  verb, `plumbbob relay`, which runs the relay check.
- **Turn hook**: the `UserPromptSubmit` hook, `plumbbob turn`, run on every prompt you
  type: it ticks `.plumbbob/.state/TURN` (a background job's notice never ticks it), mints the
  grant a typed `--auto`, range, or run names, marks a run in `.state/RUN`, and prints a
  one-line nudge where one applies. The latch counts by its tick.
  → [`state-and-git.md`](state-and-git.md)
- **Relay check** (`.plumbbob/.state/RELAY`): the Stop hook's comparison of the turn's text
  against the ending the CLI last printed. A turn that dropped it is held open once,
  with a one-line reason naming the command that reprints the ending, and the retry
  ends whatever it holds. → [`decisions.md`](decisions.md#d89)

## The machinery

- **Skill** (`/plumbbob:<verb>`): one of the eighteen slash commands you fire in Claude
  Code; every one is `disable-model-invocation`, so the model never fires one for you.
  → [`skills-reference.md`](skills-reference.md)
- **Verb** (`plumbbob <verb>`): one command of the CLI underneath. The skills shell out
  to the CLI, so in the loop you rarely type it. It is a first-class path on its own:
  every verb runs from a terminal, and a few (`use`, `handoff`, `defer`, `check`,
  `agent`) have no skill of their own. [`cli-only.md`](cli-only.md) drives one build
  that way. → [`cli-reference.md`](cli-reference.md)
- **Sidecar** (`.plumbbob/`): everything PlumbBob keeps in your repo: a tracked artifact
  plane (settings and the build folders) and an untracked control plane (the session
  sentinel, the in-flight markers, the latch's counters).
  → [`state-and-git.md`](state-and-git.md)
- **Executor**: whatever turns a planned step into a diff. `/plumbbob:build` is the
  bundled one; your hands, another session, or another harness work the same, because
  the tick reads the diff, not the author.
- **User-authored agent**: any executable that speaks the JSON envelope (step context on
  stdin, one envelope on stdout, prose on stderr), bound to a step's `before`, `build`,
  or `after` slot in `harness.json`. It can inform the loop and never advance it.
  → [`agents.md`](agents.md)
- **Built-in agent**: an agent PlumbBob ships, in the last of the three tiers a name
  resolves through (project, personal, built-in). A project or personal agent of the same
  name runs in its place. Nothing ships in the tier yet.
  → [`agents.md`](agents.md#where-agents-live-resolution)
- **Path binding**: a `harness.json` binding written as a path to an agent's directory
  (`./tools/walk`, `~/agents/walk`) in place of a name. A `./` path must stay inside the
  repo and errors when it does not resolve; a `~/` or absolute path warns and is skipped.
  → [`agents.md`](agents.md#binding-by-path)
- **Plumb**: true vertical, the builder's oldest reference. Intent is the line; every
  step is held against it.
