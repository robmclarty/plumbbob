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

**Current step:** 5 — feat(detail): the detail beside its build
**Heavy check:** checkride (set a "check" key in .plumbbob/settings.json to override)

## Steps

*(Mirror of intent.md's Steps, with live status; CLI-maintained, not hand-edited.
`build`/`checkpoint`/`revert` re-render this from intent.md, and set the Current step
line above. Only ONE step is in flight; a step is done only after a checkpoint:
check green + checkpoint taken, via `/plumbbob:verify` or `/plumbbob:build`.)*

- ☑ 1. refactor(sidecar): one root for every path
- ☑ 2. feat(sidecar): the machine's files under .state/
- ☑ 3. feat(ignore): one self-ignoring file in the sidecar
- ☑ 4. feat(start): a local session in its own folder
- ☐ 5. feat(detail): the detail beside its build
- ☑ 6. fix(hooks): the shell hooks read the new layout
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

- [ ] moveIfAbsent and doctor's moveInto check existsSync then renameSync, which replaces on POSIX: a fresh .state/TURN written in the gap is overwritten by the old copy; take the destination atomically (linkSync then unlinkSync) (c2-race)
- [ ] a flat detail.md rewritten after the move (model on old skill text) is shadowed by the moved copy, nothing reports the clash, and since /detail.md left the ignore lines a later stageAll can commit it; report it as two layouts and write the /detail.md line whenever the flat file remains (flat-detail-shadow)
- [ ] an older CLI writing builds/<slug>/STEP after .state/ exists is never migrated and the new CLI does not see the step in flight; doctor reports it, but turn or status could print a one-line two-layouts advisory (two-layouts-silent)
- [ ] doctor migrateSidecar predates this build but deletes: rmSync of config drops lines other than check, rmSync of archive/ drops loose files; and narrowExcludes rewrites the shared info/exclude non-atomically even when nothing changed (doctor-deletes)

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

- 2026-12-12 — step 1 checkpointed · 2ebf6ac0a — refactor(sidecar): one root for every path (1 drift, 13m)

  **Summary**: Every path to the sidecar in `src/` now goes through `sidecarRoot(root)` (where the state lives) or `repoSidecar(root)` (settings and project agents). Both return `<root>/.plumbbob` for now, and the name itself is spelled once, as `DIRNAME` in `src/lib/sidecar.ts`. A new rule, `rules/one-sidecar-root.yml`, fails `struct` on any string that is exactly `.plumbbob` outside that file. The full `pnpm check` is green, and the only test edits are the rename. One thing reaches past the seam: `sidecarDir` was renamed to `sidecarRoot` rather than kept as a second name for the same function, which touches five verbs (`acp`, `handoff`, `revert`, `setup`, `start`) and eleven test files, all by rename alone.

  1. Two helpers, one name, and STATE built on them
  2. The rule, shown red on a scratch line and green without it
  3. The home agents folder keeps its literal under an inline ignore
  4. What the rule does not catch yet

  **Readout**:

  ```text
  check        green: 1 of 12 checks · without 11 others
  proof        met: `pnpm check --only struct` · exit 0 · 1.1s
  decisions    3 of 3 honored
  constraints  14 of 14 honored
  plumb        seam 7 · reach 6 · out 10
               - src/lib/__tests__/check.test.ts
               - src/lib/__tests__/contract.test.ts
               - src/lib/__tests__/footprint.test.ts
               - src/lib/__tests__/grain.test.ts
               - src/lib/__tests__/orchestration.test.ts
               - src/lib/__tests__/settings.test.ts
               - src/lib/__tests__/sidecar.test.ts
               - src/verbs/__tests__/setup.test.ts
               - src/verbs/__tests__/start.test.ts
               - src/verbs/__tests__/status.test.ts
  diff         +148 -112 across 23 files
               - rules/one-sidecar-root.yml +15 -0
               - src/lib/__tests__/check.test.ts +5 -5
               - src/lib/__tests__/contract.test.ts +4 -4
               - src/lib/__tests__/footprint.test.ts +6 -6
               - src/lib/__tests__/grain.test.ts +4 -4
               - src/lib/__tests__/orchestration.test.ts +3 -3
               - src/lib/__tests__/settings.test.ts +5 -5
               - and 16 more
  spent        13 min · 1 turn · 0s gate · green first run
  ```

  **Verdict**: ◐ A hair off (seam strayed)

  **Recommendation**: Approve the step and type `/plumbbob:run` for range 2. The stop asked whether these two helpers and the rule are a sound base for thirteen steps, and they are: everything that moves in step 7 goes through `sidecarRoot`, everything that stays goes through `repoSidecar`, and the one gap (a trailing-slash literal) is the two display strings step 10 already owns.

  **1.** Two helpers, one name, and STATE built on them

  `sidecarRoot` replaces `sidecarDir`, and the nine `join(root, DIRNAME, X)` sites inside `sidecar.ts` (STATE, TURN, GRANT, RUN, INVOKED, PROMPT, RELAY, detail.md, builds) now build on it, so step 7 changes one function. `repoSidecar` is new: `settingsPath`, `localSettingsPath` and `projectAgentsDir` call it, so D9 (settings-stay-home) can part the two in step 7 without touching a caller. `statePath` is now exported, and `finish.ts` calls it instead of joining `STATE` itself. `settings.ts` lost its own `DIRNAME` and imports the one from `sidecar.ts`; `SETTINGS_SCAFFOLD` still reads `.plumbbob/settings.json`. There is no cycle: `sidecar.ts` imports only `git.ts`, and the `dead` slot, which checks cycles, is green.

  **2.** The rule, shown red on a scratch line and green without it

  The rule matches a `string` or `template_string` node whose whole text is `.plumbbob`, so a join, a compare and a bare argument are caught and a longer notice string is not. Before the call sites moved it flagged the three the plan named: `intent.ts:318` (a compare), `doctor.ts:332` (a compare) and `doctor.ts:396` (the argument to `stagePath`); those now read `DIRNAME`. A scratch `join("/tmp", ".plumbbob")` and a template-quoted copy in `src/lib/plugins.ts` turned `struct` red with the D1 message, while a `".plumbbob/detail.md"` beside them was not matched; with the lines removed, `struct` was green again.

  **3.** The home agents folder keeps its literal under an inline ignore

  `personalAgentsDir` builds `~/.plumbbob/agents`, which shares the name but never moves with the state. It keeps its literal under `// ast-grep-ignore: one-sidecar-root` with a one-line reason, rather than borrowing `DIRNAME` or getting a home helper in `sidecar.ts`, so the exception shows where it lives.

  **4.** What the rule does not catch yet

  It matches the exact name only, so `'.plumbbob/'` with a trailing slash slips past. Two such strings remain, both display only and not joined to a root: the `where` that `finish.ts:122` prints, and `added.push('.plumbbob/')` in `setup.ts:63`. Widening the rule to the trailing slash would flag them, and they belong to step 10 (the notices print the resolved path), so the rule stays exact until then.

- 2026-12-12 — step 6 checkpointed · 22ff9ecc8 — fix(hooks): the shell hooks read the new layout (8m)
- 2026-12-12 — step 2 checkpointed · 995d52b6c — feat(sidecar): the machine's files under .state/ (1 red, 65m)
- 2026-12-12 — step 2 checkpointed · 2c23e5e92 — feat(sidecar): the machine's files under .state/ (1 red, 68m)
- 2026-12-12 — step 3 checkpointed · 56f4a6bf1 — feat(ignore): one self-ignoring file in the sidecar (40m)
- 2026-12-12 — step 4 checkpointed · 56ec45b05 — feat(start): a local session in its own folder (32m)
