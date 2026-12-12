<!--
build-log.md: your live ledger for execution. Append constantly; reorganize at
step boundaries. The antidote to "my plan got lost in the noise."

  Steps     : where you are. One step in flight at a time. CLI-maintained: `build`,
              `checkpoint`, and `revert` keep this mirror and the Current step line
              in sync with intent.md; you never hand-edit them.
  Park list : where ideas go so you do not chase them. CAPTURE, never act inline.
  Harvest   : the boundary ritual that keeps you on one branch.
  Log       : the build's history. `plumbbob checkpoint` appends a line per step as it
              lands; feeds the /plumbbob:finish report, which rides the branch into the PR.
-->

# Build log: One folder for the state

**Current step:** 1 — refactor(sidecar): one root for every path
**Heavy check:** checkride (set a "check" key in .plumbbob/settings.json to override)

## Steps

*(Mirror of intent.md's Steps, with live status; CLI-maintained, not hand-edited.
`build`/`checkpoint`/`revert` re-render this from intent.md, and set the Current step
line above. Only ONE step is in flight; a step is done only after a checkpoint:
check green + checkpoint taken, via `/plumbbob:verify` or `/plumbbob:build`.)*

- ☐ 1. refactor(sidecar): one root for every path
- ☐ 2. feat(sidecar): the machine's files under .state/
- ☐ 3. feat(ignore): one self-ignoring file in the sidecar
- ☐ 4. feat(start): a local session in its own folder
- ☐ 5. feat(detail): the detail beside its build
- ☐ 6. fix(hooks): the shell hooks read the new layout
- ☐ 7. feat(state-dir): PLUMBBOB_STATE_DIR moves the root
- ☐ 8. feat(status): say where the state is when it has moved
- ☐ 9. fix(skills): the skills name no state path of their own
- ☐ 10. fix(notices): notices and remedies print the resolved path
- ☐ 11. docs: the layout, the ignore file, and the state dir
- ☐ 12. docs(decisions): record the layout and the state dir
- ☐ 13. test: the upgrade matrix
- ☐ 14. test(evals): the sweep and the live run

## Park list

> Mid-step, every new problem / idea / "ooh what if" lands HERE, untouched, and you
> go straight back to the step. Acting the instant an idea arrives is the disease.
> Capture is one line (`/plumbbob:park` composes it). Harvest happens only at the boundary.

## Harvest  *(run `/plumbbob:harvest` at each step boundary, after green)*

Classify each parked item as exactly ONE. Naming it before acting is what keeps you
from sprawling across branches.

| Class            | Meaning                                   | Action                               |
| ---------------- | ----------------------------------------- | ------------------------------------ |
| **blocker**      | Plan was wrong/incomplete; can't proceed  | `/plumbbob:revert`, fold into intent |
| **tangent**      | A different path, not clearly better      | Defer or kill. Default here.         |
| **pivot signal** | Evidence the whole approach is wrong      | Stop. Replan deliberately.           |

> Reality check: almost everything that *feels* like a pivot is a tangent. Require a
> failed assumption, not a shinier idea, before you pivot.

Harvest results this boundary:

- (none yet)

## Log

*(The build's history, oldest first. `plumbbob checkpoint` appends an entry here
every time a step lands (via `/plumbbob:build` or `/plumbbob:verify`): the dated line,
and beneath it the pause as you approved it, so this fills in as you go, not at the
end, and an older step's detail is a scroll away. Add your own decision/event lines too: this is what
you point at to say "I did that: the LLM helped, but those were my calls."
`/plumbbob:finish` reads this for the report; `plumbbob finish` commits it with the build
folder, so it rides the branch into the PR.)*

- 2026-12-12 — plan committed · ae248b214

  **Recommendation**: Approve the plan as it stands; the five questions from the last read are settled and written in. Before range 3 runs, and sooner if you have ten minutes, answer Q1 (add-dir-live) with a bare headless run outside the build, since by step 14 a bad answer costs the skills, the notices, the docs and the decisions as well as steps 7 and 8. The other two findings are small and can ride as open questions; `/plumbbob:refine` writes them up.

  **1.** Q1 (add-dir-live) waits for the last step, and its answer needs none of the build

  Wave 3 sits last among the code so it can be cut if Q1 goes badly, but the run that answers Q1 is in step 14. By then the skills (step 9), the notices (step 10), `docs/drivers.md` (step 11) and the decisions (step 12) have all been written around the variable, so a bad answer no longer costs two steps; it costs six.

  The question is about the host, not about plumbbob: can a headless `claude -p` write a file outside its working directory, under `acceptEdits` and under `bypassPermissions`, with and without `--add-dir`, and does an exported variable reach a Bash call and a hook. A bare run in a `mktemp -d` repo answers that today, in about ten minutes, with nothing built. Step 14's run then confirms it on the real thing.

  **2.** The branch in D10 (guard-by-baseline) has two soft spots

  The guard now refuses a state dir whose recorded branch differs from the worktree's. A driver that cuts its worktrees with a detached `HEAD` records no branch, and the guard falls back to the baseline, which every worktree of the repo holds. Whether runciter's worktrees carry a branch is not something the plan checked.

  A branch renamed mid-build refuses a session that is the right one. Step 7's note asks for a remedy in that refusal, and nothing says yet what the remedy is.

  **3.** Nothing says what happens when the variable is set over an open in-tree session

  D8 (state-dir-env) moves the root for every verb. A person who exports `PLUMBBOB_STATE_DIR` in a worktree that already holds a session under `.plumbbob/.state/` gets "no session" from every verb, and `start` opens a second one at the moved root. D12 (state-line-when-moved) prints where the state is, and nothing prints that a session was left behind in the tree.

  Closing it takes one line beside D12's, shown only when the root is moved and the tree still holds a `STATE`. It belongs to step 8.
