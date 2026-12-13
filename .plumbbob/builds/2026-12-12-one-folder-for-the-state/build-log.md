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

**Current step:** 12 — docs(decisions): record the layout and the state dir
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
- ☑ 5. feat(detail): the detail beside its build
- ☑ 6. fix(hooks): the shell hooks read the new layout
- ☑ 7. feat(state-dir): PLUMBBOB_STATE_DIR moves the root
- ☑ 8. feat(status): say where the state is when it has moved
- ☑ 9. fix(skills): the skills name no state path of their own
- ☑ 10. fix(notices): notices and remedies print the resolved path
- ☑ 11. docs: the layout, the ignore file, and the state dir
- ☐ 12. docs(decisions): record the layout and the state dir
- ☐ 13. test: the upgrade matrix
- ☐ 14. test(evals): the sweep and the live run

## Park list

> Mid-step, every new problem / idea / "ooh what if" lands HERE, untouched, and you
> go straight back to the step. Acting the instant an idea arrives is the disease.
> Capture is one line (`/plumbbob:park` composes it). Harvest happens only at the boundary.

- [x] moveIfAbsent and doctor's moveInto check existsSync then renameSync, which replaces on POSIX: a fresh .state/TURN written in the gap is overwritten by the old copy; take the destination atomically (linkSync then unlinkSync) (c2-race)
- [x] a flat detail.md rewritten after the move (model on old skill text) is shadowed by the moved copy, nothing reports the clash, and since /detail.md left the ignore lines a later stageAll can commit it; report it as two layouts and write the /detail.md line whenever the flat file remains (flat-detail-shadow)
- [x] an older CLI writing builds/<slug>/STEP after .state/ exists is never migrated and the new CLI does not see the step in flight; doctor reports it, but turn or status could print a one-line two-layouts advisory (two-layouts-silent)
- [x] doctor migrateSidecar predates this build but deletes: rmSync of config drops lines other than check, rmSync of archive/ drops loose files; and narrowExcludes rewrites the shared info/exclude non-atomically even when nothing changed (doctor-deletes)
- [ ] start under PLUMBBOB_STATE_DIR writes over a finished local/ record that no finish commit carries, so a reused state dir loses it (start.ts writes, stateDirProblem returns null with no session) (C2 read, phase 6)
- [ ] moveIfAbsent never migrates where linkSync fails (EXDEV, EPERM, ENOTSUP): the file stays put, re-tried each verb, unreported by controlInBothLayouts; an exclusive copy then unlink would still never overwrite (C2 read, phase 6)
- [ ] moveFlatDetail files a stale flat detail.md under the cursor's build, which a later record could log against the wrong build (C2 read, phase 6)
- [ ] under another repo's state dir the turn hook still ticks that session's TURN and MARK, since the guard needs a git call the hooks may not make; worth a line in docs/drivers.md (step 13 draft)
- [ ] D11 names status as a printer of the resolved path, but status prints no detail or build-folder path, nothing names the detail path before the plan's first cold read, and report.md's path prints only once finish writes it, so those skills compose it from intent.md's folder (step 9 report)
- [ ] rules/one-sidecar-root.yml, rules/no-gitignore.yml and test titles in state-dir, status, turn, eval-helpers and evidence tests still cite the build's own D numbers (D1, D10, D12, D17, D19), now D174, D183, D185, D189, D191; the refs scanner skips them (step 12 report)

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

- 2026-12-12, at range 2 of 5's stop: 4 parked ideas, classified.
- **blocker**: park 1 · moveIfAbsent and doctor's moveInto check existsSync then renameSync, which replaces on POSIX: a fresh .state/TURN written in the gap is overwritten by the old copy; take the destination atomically (linkSync then unlinkSync) (c2-race) → a move that can overwrite breaks C2 (nothing-lost) as written; fold as a note on step 7, which edits `sidecar.ts` next
- **blocker**: park 2 · a flat detail.md rewritten after the move (model on old skill text) is shadowed by the moved copy, nothing reports the clash, and since /detail.md left the ignore lines a later stageAll can commit it; report it as two layouts and write the /detail.md line whenever the flat file remains (flat-detail-shadow) → it can commit a stray file and hand handoff a stale detail; fold as a note on step 7, with the report in `doctor`'s both-layouts row
- **blocker**: park 3 · an older CLI writing builds/<slug>/STEP after .state/ exists is never migrated and the new CLI does not see the step in flight; doctor reports it, but turn or status could print a one-line two-layouts advisory (two-layouts-silent) → Rob hit it live on 2026-12-12, so `doctor` alone is too quiet; fold as a note on step 8, whose seam holds `status.ts` and `turn.ts`: a one-line two-layouts advisory from `controlInBothLayouts`, still report-not-merge per D17 (two-layouts-reported)
- **tangent**: park 4 · doctor migrateSidecar predates this build but deletes: rmSync of config drops lines other than check, rmSync of archive/ drops loose files; and narrowExcludes rewrites the shared info/exclude non-atomically even when nothing changed (doctor-deletes) → it predates this build; Rob's call of 2026-12-12 is to fix it next, after this build finishes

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
- 2026-12-12 — step 3 checkpointed · 56f4a6bf1 — feat(ignore): one self-ignoring file in the sidecar (40m)
- 2026-12-12 — step 4 checkpointed · 56ec45b05 — feat(start): a local session in its own folder (32m)
- 2026-12-12 — step 5 checkpointed · 28632864b — feat(detail): the detail beside its build (46m)
- 2026-12-12 — range 2 of 5's stop recorded — review the layout as it landed (`.state/`, the ignore file, `local/`, the detail beside its build, the hooks), hear how step 3 answered Q5 (check-folder-ignore), see what the read against C2 (nothing-lost) found, and answer Q2 (card-links-under-a-moved-root) before step 8 builds on it

  **Summary**: The layout is in. Machine files live in `.plumbbob/.state/`, and nothing writes `info/exclude` now: one untracked `.plumbbob/.gitignore` lists itself, `/.state/`, `/settings.local.json`, `/builds/*/detail.md` and `/builds/*/evidence/`, plus `/local/` for a local session. A local session keeps its record in `local/` and never borrows a lone tracked build. The detail file sits beside its build, and both hooks read the new layout before the old. Q5 (check-folder-ignore) is answered your way: the bundled checkride takes an output folder, so plumbbob's own gate writes under `.state/check/` and plumbbob writes no ignore for `.check/`. The cost is that in a fresh clone of a repo whose own check tool writes an unignored `.check/`, the next checkpoint commits that output and the Verdict reads "seam strayed". The C2 read found two hazards worth fixing (P1, P2) before more code builds on the move. Steps 2 and 4 each went red once on the full gate and went back to their agents. Steps 3, 4 and 5 touched files outside their seams: `orient.ts`, `status.ts`, `recover.ts`, `cli-core.ts`, `git.ts`.

  1. Step 3 built D13 (keep-local-ignores-the-build) a step early, because the call it replaced was gone.
  2. Q5 (check-folder-ignore): the built-in gate is pointed, and a repo's own `.check/` is its own.
  3. The C2 read: holds with caveats.
  4. Doctor's new rows fail the run, which was the agent's call.
  5. Words still name the old paths, as the plan expects.

  **Readout**:

  ```text
  steps        5 of 5 landed
               - 6 22ff9ec · 2 995d52b · 3 56f4a6b · 4 56ec45b · 5 2863286
  check        green: 1 of 1 checks, 5 landings
  proof        met
  decisions    8 of 8 honored
  constraints  bent: C2 (nothing-lost), one rare race and one stale-file hazard
               → the read found no ordinary path that deletes or overwrites; P1 and P2
  seam         held: 5 of 5 steps, no strays
  diff         +2924 -1597 across 78 files
               - docs/presentation.md +24 -15
               - hooks/post-edit.sh +6 -5
               - hooks/pre-bash-commit.sh +22 -12
               - rules/no-gitignore.yml +2 -1
               - src/cli-core.ts +1 -1
               - src/lib/__tests__/check.test.ts +59 -24
               - src/lib/__tests__/latch.test.ts +9 -9
               - and 71 more
  spent        3h 14m · 1 red run
  ```

  **Verdict**: ○ Out of plumb (constraints bent)

  **Harvested**: **4** of 4 parked ideas open

  | Park | Why it matters | Lean |
  | --- | --- | --- |
  | **P1**: [atomic move into `.state/`](#park-list) | a stamp or park line written in the gap is lost | blocker: a move that can overwrite breaks C2 (nothing-lost) as written; fold as a note on step 7, which edits `sidecar.ts` next |
  | **P2**: [flat detail shadowed and leaked](#park-list) | the model is on old skill text until step 9 | blocker: it can commit a stray file and hand handoff a stale detail; fold as a note on step 7, with the report in `doctor`'s both-layouts row |
  | **P3**: [two layouts, silent outside doctor](#park-list) | a step in flight on another host goes unseen | blocker: Rob hit it live on 2026-12-12, so `doctor` alone is too quiet; fold as a note on step 8, whose seam holds `status.ts` and `turn.ts`: a one-line two-layouts advisory from `controlInBothLayouts`, still report-not-merge per D17 (two-layouts-reported) |
  | **P4**: [doctor's legacy migrate deletes](#park-list) | `rmSync` of `config` and `archive/` against plumbbob C4 (never-destroy) | tangent: it predates this build; Rob's call of 2026-12-12 is to fix it next, after this build finishes |

  **Recommendation**: Take the layout as it landed, confirm the leans (P1 and P2 fold into step 7 as notes, P3 into step 8, P4 waits for the next build), and take Q2 (card-links-under-a-moved-root)'s lean: print the path as given in `PLUMBBOB_STATE_DIR` joined to the file, and say in the docs it is the view of whoever ran the verb. Both blockers sit in `sidecar.ts`, which step 7 edits anyway, and Q2's lean is the one answer that reads the same in a container and on its host, which step 8 needs settled before it prints a link.

  **1.** Step 3 built D13 (keep-local-ignores-the-build) a step early, because the call it replaced was gone.

  `keepLocal` used to call `excludeSidecar`, which step 3 deleted, so step 3 had it write `/builds/<slug>/` to the ignore file then. Step 4's note expected to build this; step 4 kept it and added its test. The ignore lines are anchored with `/`, so `.gitignore` does not also match a `.gitignore` under `.plumbbob/agents/`; the proof listed them bare, so step 13 and step 11 should quote the anchored forms. A step-3-era `--local` start wrote a list of flat record lines (`/settings.json` among them) that step 4 replaced with `/local/`. Lines are never removed, but that era never shipped.

  **2.** Q5 (check-folder-ignore): the built-in gate is pointed, and a repo's own `.check/` is its own.

  checkride 0.20.0's `runChecks` takes `out`, so the built-in gate, the override summary, the plan-drift summary and the proof record all write under `.plumbbob/.state/check/`. `readCheckSummary` reads both that folder and the repo's `.check/` and takes the newer by timestamp, with plumbbob's winning a tie. That was the agent's reading of "still reads a summary the repo's own checkride left", and you may prefer plumbbob's own always. After the upgrade: an existing clone sees nothing new, since its old `.check/` line in `info/exclude` stays (D7 (old-lines-stay)); a repo set up by `checkride init` carries `.check/` in its root `.gitignore`; only a fresh clone whose own tool writes an unignored `.check/` sees it committed, hand-run in a temp repo. checkride's scratch for its opt-in `snippets` and `smoke` slots, and its own gate hook's `.dirty` marker, still land in `.check/`.

  **3.** The C2 read: holds with caveats.

  No path in steps 2 to 5 deletes or overwrites a file in the ordinary case, the mid-step upgrade is safe (markers move with the cursor, and the hooks fall back), and nothing rewrites the index or history (C3 (additive-git)). The caveats are parked: P1, a race where `existsSync` then `renameSync` can put an old `TURN` over a fresh one; P2, a flat `detail.md` the model rewrites from the old skill text after the move, which the moved copy shadows and which, with `/detail.md` gone from the ignore lines, a later checkpoint can commit; P3, an older CLI's writes into the old layout after the move, reported only by `doctor`; P4, deletions in `doctor --migrate` that predate this build. Also by design: `start --local` writes over a finished record in `local/` (Q12 (second-local-start)), and a force-tracked old control file shows as deleted after the move.

  **4.** Doctor's new rows fail the run, which was the agent's call.

  Step 4 added rows for an old flat local session (`○`, it still reads in place), the blanket `info/exclude` line (`✗`), and control files present in both layouts (`✗`, D17 (two-layouts-reported)). The plan says "reports"; making the last two exit 1 was the agent's choice, on the reasoning that both are states a person should act on. An old flat local session is read where it is and moved into `local/` only by `doctor --migrate`, since a move on the read path could misfile the layout from before `builds/` into `local/`.

  **5.** Words still name the old paths, as the plan expects.

  The skills still tell the model to write `.plumbbob/detail.md` and read `.check/summary.json` (step 9), the finish ending still says `.plumbbob/` rides the PR for a local session (step 10), and the docs and `docs/decisions.md` still describe `links.ts` and the flat paths (steps 11 and 12). Until step 9 lands, P2's hazard is live for any model on the old skill text, which includes this session's own installed plugin, harmlessly, since it reads the old layout.

- 2026-12-13 — step 7 checkpointed · be7702cad — feat(state-dir): PLUMBBOB_STATE_DIR moves the root (157m)
- 2026-12-13 — step 8 checkpointed · 6d8e8950c — feat(status): say where the state is when it has moved (20m)

  **Summary**: Under a moved root, `status` prints `state: <dir>` beneath the dashboard, the value as given in `PLUMBBOB_STATE_DIR`. Every card and nudge link to a state file now goes through `shownPath`, which prints the same bytes when the variable is unset. `status --json` keeps the same keys and types with the variable set and unset. `status` and the turn hook also print one advisory line when control files sit in both layouts, and merge nothing. One call is yours: D12 (state-line-when-moved) says the turn hook prints the line on a session's first turn, but the hook has no way to tell a first prompt from a later one, so it prints the line on every turn while the root is moved.

  1. The state line rides every turn under a moved root, not only the first
  2. The both-layouts advisory, for an older plumbbob on the same repo
  3. Card links follow their file (D16 (json-keys-frozen), D19 (state-paths-as-given))
  4. Left for step 10

  **Readout**:

  ```text
  check        green: 1 of 1 checks
  proof        met: `pnpm vitest run src/verbs/__tests__/status…` · exit 0 · 68.4s
  decisions    bent: D12 (state-line-when-moved) prints on every turn
               → the turn hook cannot tell a session's first prompt from a later one
  constraints  14 of 14 honored
  plumb        seam 7 · reach 0 · out 0
  diff         +298 -27 across 7 files
               - src/verbs/__tests__/status.test.ts +121 -1
               - src/verbs/__tests__/turn.test.ts +60 -2
               - src/verbs/handoff.ts +15 -13
               - src/verbs/status.ts +55 -6
               - src/verbs/turn.ts +16 -5
               - test/evals/helpers/anatomy.ts +9 -0
               - test/integration/eval-helpers.test.ts +22 -0
  spent        20 min · 1 turn · 150s gate · green first run
  ```

  **Verdict**: ○ Out of plumb (decisions bent)

  **Recommendation**: Approve it with the line on every turn: say `looks good`. Under a moved root the line is the one fact the tree cannot show, a driver's every call is a fresh session, and once per session would need a new marker file that this plan never listed. If you want once per session, say so, and I'll fold a marker step into a later range and record D12's wording at the stop card.

  **1.** The state line rides every turn under a moved root, not only the first

  `turn.ts` has no session-opening line. The hook writes context only when there is a beat, and `TURN` carries over from one session to the next, so nothing marks a harness session's first prompt. Printing once per session would need a new marker keyed on the payload's `session_id`, in `sidecar.ts`, which is outside this step's seam and outside D2 (machine-files-hidden)'s file list. The build prints `state: <dir>` at the top of every typed turn's context under a moved root, about ten tokens. A driver's headless `claude -p` call is one prompt per session, so for a driver every turn is a first turn anyway. With the variable unset the hook prints exactly what it printed before.

  **2.** The both-layouts advisory, for an older plumbbob on the same repo

  From range 2's stop (P3): `status` and the turn hook print one line, worded like `doctor`'s row, when `controlInBothLayouts` finds control files in both layouts: `⚠ control files in both layouts: <up to 3 paths> beside their copies in .plumbbob/.state/, which this plumbbob reads; an older plumbbob wrote the others, likely on another host: check the plumbbob plugin version there. Nothing merges them.` Like the state line, it shows on every turn while the condition holds, and it costs the hook about twenty `existsSync` calls and a listing of `builds/`, with no git call. D17 (two-layouts-reported) still holds: nothing is moved or merged.

  **3.** Card links follow their file (D16 (json-keys-frozen), D19 (state-paths-as-given))

  Eleven `relative(root, ...)` sites in `handoff.ts`, one in `status.ts` and two in `turn.ts` now use `shownPath`. A test compares the key-and-type shape of `status --json` set against unset, with a plan card holding an open question. The card's text links through the given value under a moved root and through `.plumbbob/builds/<slug>/` when unset. The eval anatomy reader files the new `state:` line with the part above it, never as a stray.

  **4.** Left for step 10

  `build.ts:163` still names the detail file with `relative(...)`, and `controlInBothLayouts` prints `.plumbbob/...` literals. Both are outside this seam and in step 10's notice sweep. A four-line `named()` helper is copied from `doctor.ts`'s private one; the full check, `dead` slot included, is green.

- 2026-12-13 — range 3 of 5's stop recorded — review `PLUMBBOB_STATE_DIR` and where it shows, before the skills and the docs describe it

  **Summary**: `PLUMBBOB_STATE_DIR` now moves the state's root. A value inside the work tree is refused before any verb runs. A session under a moved root is a local one: it writes no ignore file and no settings, while the repo's settings and agents stay where they are. The guard refuses a session whose baseline is not in this repo, or whose recorded branch differs from this worktree's. `status` and every turn print `state: <dir>` under a moved root, and print one advisory when control files sit in both layouts. The two blockers from range 2's stop are fixed too: moves can no longer overwrite, and a flat `detail.md` keeps its ignore line. One thing for range 4: D12's text still says the line prints on the session's first turn, and step 12 should record it as printing on every turn, the way you approved it.

  1. D12 (state-line-when-moved) now prints on every turn, not only the first
  2. The variable, the refusal and the guard (step 7)
  3. The two blockers from range 2's stop
  4. Where it shows (step 8)
  5. Left for step 10's sweep

  **Readout**:

  ```text
  steps        2 of 2 landed
               - 7 be7702c · 8 6d8e895
  check        green: 1 of 1 checks, 2 landings
  proof        met
  decisions    7 of 7 honored
  constraints  14 of 14 honored
  seam         held: 2 of 2 steps, no strays
  diff         +1271 -122 across 24 files
               - hooks/post-edit.sh +27 -1
               - hooks/pre-bash-commit.sh +35 -9
               - src/cli-core.ts +49 -0
               - src/lib/__tests__/sidecar.test.ts +77 -0
               - src/lib/agents.ts +42 -16
               - src/lib/git.ts +13 -0
               - src/lib/sidecar.ts +241 -33
               - and 17 more
  spent        2h 58m · green first run at every landing
  ```

  **Verdict**: ● Plumb

  **Recommendation**: Confirm the range and type the next run: `looks good`, then `/plumbbob:run` for steps 9 to 12. The state dir works end to end and the full check is green. The one loose end is D12's wording, which step 12 records, and the stale endings, which step 10's sweep already covers.

  **1.** D12 (state-line-when-moved) now prints on every turn, not only the first

  The turn hook cannot tell a harness session's first prompt from a later one, so under a moved root `state: <dir>` opens every turn's context. You approved that at step 8's pause. The plan's D12 still says "the turn hook's first line of a session". When step 12 writes D12 into `docs/decisions.md`, it should say every turn, with the reason: a driver's headless call is one prompt per session, and printing once per session would need a marker file the plan never listed.

  **2.** The variable, the refusal and the guard (step 7)

  `sidecarRoot` resolves the variable, and a relative value resolves against the repo root. `cli-core.ts` refuses every verb except `init`, `turn` and `relay` when the value sits inside the work tree, the repo root itself included and symlinks resolved. `start` records the branch in `.state/BRANCH` in both layouts, and records none on a detached `HEAD`. The refusal for a renamed branch tells the person to write the new name into that file. `turn`, `relay` and both shell hooks find a moved root with one `git rev-parse --show-toplevel` call and stay git-free when the variable is unset (C6 (hooks-never-wedge)). The guard does not run inside the hooks, since its baseline check needs a second git call. Under another repo's state dir the hooks would still tick that session's `TURN`, while every verb that acts on it refuses.

  **3.** The two blockers from range 2's stop

  P1: `moveIfAbsent` moves a file by `linkSync` and then `unlinkSync`, which fails if anything is already at the destination. `doctor`'s `moveInto` now uses the same helper. A test shows a destination written first survives (C2 (nothing-lost)). P2: `findRoot` writes the `/detail.md` ignore line whenever a flat `detail.md` exists, and `controlInBothLayouts` reports one beside the build's copy.

  **4.** Where it shows (step 8)

  Fourteen card and nudge links to state files go through `shownPath`. Under a moved root it names a file as the value as given joined to the path, and with the variable unset it prints the same bytes as before (D19 (state-paths-as-given)). `status --json` keeps its keys and types (C5 (status-json-stays)). The eval anatomy reader files the new line with the part above it.

  **5.** Left for step 10's sweep

  A few endings still print `.plumbbob/` text that is wrong under a moved root: the plan commit's "record-only, .plumbbob/ is gitignored", finish's ".plumbbob/ rides your branch", `build.ts:163`'s detail link, and the paths `controlInBothLayouts` names. A flat local session without the variable prints the same lines, so step 10's notice sweep is where they belong. `finish` leaves `.state/BRANCH` behind, and the next `start` overwrites or clears it.

- 2026-12-13 — step 9 checkpointed · 49d9ea7f1 — fix(skills): the skills name no state path of their own (1 red, 38m)
- 2026-12-13 — step 10 checkpointed · 199d89f2f — fix(notices): notices and remedies print the resolved path (3m)
- 2026-12-13 — step 11 checkpointed · a95deeeb5 — docs: the layout, the ignore file, and the state dir (4m)
