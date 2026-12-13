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

**Current step:** none (at the boundary)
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
- ☑ 12. docs(decisions): record the layout and the state dir
- ☑ 13. test: the upgrade matrix
- ☑ 14. test(evals): the sweep and the live run
- ☑ 15. fix(start): a moved root keeps a finished record

## Park list

> Mid-step, every new problem / idea / "ooh what if" lands HERE, untouched, and you
> go straight back to the step. Acting the instant an idea arrives is the disease.
> Capture is one line (`/plumbbob:park` composes it). Harvest happens only at the boundary.

- [x] moveIfAbsent and doctor's moveInto check existsSync then renameSync, which replaces on POSIX: a fresh .state/TURN written in the gap is overwritten by the old copy; take the destination atomically (linkSync then unlinkSync) (c2-race)
- [x] a flat detail.md rewritten after the move (model on old skill text) is shadowed by the moved copy, nothing reports the clash, and since /detail.md left the ignore lines a later stageAll can commit it; report it as two layouts and write the /detail.md line whenever the flat file remains (flat-detail-shadow)
- [x] an older CLI writing builds/<slug>/STEP after .state/ exists is never migrated and the new CLI does not see the step in flight; doctor reports it, but turn or status could print a one-line two-layouts advisory (two-layouts-silent)
- [x] doctor migrateSidecar predates this build but deletes: rmSync of config drops lines other than check, rmSync of archive/ drops loose files; and narrowExcludes rewrites the shared info/exclude non-atomically even when nothing changed (doctor-deletes)
- [x] start under PLUMBBOB_STATE_DIR writes over a finished local/ record that no finish commit carries, so a reused state dir loses it (start.ts writes, stateDirProblem returns null with no session) (C2 read, phase 6)
- [x] moveIfAbsent never migrates where linkSync fails (EXDEV, EPERM, ENOTSUP): the file stays put, re-tried each verb, unreported by controlInBothLayouts; an exclusive copy then unlink would still never overwrite (C2 read, phase 6)
- [x] moveFlatDetail files a stale flat detail.md under the cursor's build, which a later record could log against the wrong build (C2 read, phase 6)
- [x] under another repo's state dir the turn hook still ticks that session's TURN and MARK, since the guard needs a git call the hooks may not make; worth a line in docs/drivers.md (step 13 draft)
- [x] D11 names status as a printer of the resolved path, but status prints no detail or build-folder path, nothing names the detail path before the plan's first cold read, and report.md's path prints only once finish writes it, so those skills compose it from intent.md's folder (step 9 report)
- [x] rules/one-sidecar-root.yml, rules/no-gitignore.yml and test titles in state-dir, status, turn, eval-helpers and evidence tests still cite the build's own D numbers (D1, D10, D12, D17, D19), now D174, D183, D185, D189, D191; the refs scanner skips them (step 12 report)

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
- 2026-12-13, at range 4 of 5's stop: 6 parked ideas, classified.
- **blocker**: park 5 · start under PLUMBBOB_STATE_DIR writes over a finished local/ record that no finish commit carries, so a reused state dir loses it (start.ts writes, stateDirProblem returns null with no session) (C2 read, phase 6) → under a moved root no finish commit carries the record, so D4 (local-in-its-folder)'s reason for writing over it fails and C2 (nothing-lost) breaks; fold as a new step 15 at the front of range 5 that refuses `start` under a moved root while `local/` holds a record, naming the path, with a clause added to D4
- **tangent**: park 6 · moveIfAbsent never migrates where linkSync fails (EXDEV, EPERM, ENOTSUP): the file stays put, re-tried each verb, unreported by controlInBothLayouts; an exclusive copy then unlink would still never overwrite (C2 read, phase 6) → nothing is lost, the file only stays put, and a move inside one root rarely crosses a device; fix it with the doctor work Rob queued next
- **tangent**: park 7 · moveFlatDetail files a stale flat detail.md under the cursor's build, which a later record could log against the wrong build (C2 read, phase 6) → no file is lost, and a stale flat `detail.md` needs an old skill text to have written it after the move
- **blocker**: park 8 · under another repo's state dir the turn hook still ticks that session's TURN and MARK, since the guard needs a git call the hooks may not make; worth a line in docs/drivers.md (step 13 draft) → a driver that reuses a state dir needs to know the hooks don't guard it; fold as a note on step 14, which already edits `docs/drivers.md`
- **tangent**: park 9 · D11 names status as a printer of the resolved path, but status prints no detail or build-folder path, nothing names the detail path before the plan's first cold read, and report.md's path prints only once finish writes it, so those skills compose it from intent.md's folder (step 9 report) → the skills still name the path through `intent.md`'s folder, which `start` prints, so nothing composes a path blind; a `status` line for it is a card change for its own build
- **blocker**: park 10 · rules/one-sidecar-root.yml, rules/no-gitignore.yml and test titles in state-dir, status, turn, eval-helpers and evidence tests still cite the build's own D numbers (D1, D10, D12, D17, D19), now D174, D183, D185, D189, D191; the refs scanner skips them (step 12 report) → the rule messages and test titles name numbers that now mean other decisions, and would ship that way; fold as a note on the new step 15, whose seam takes `rules/` and the five test files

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
- 2026-12-13 — step 12 checkpointed · 3fd871fdc — docs(decisions): record the layout and the state dir (11m)
- 2026-12-13 — range 4 of 5's stop recorded — read the words, see what the two reviewers found, and apply the `keyframes.md` text step 12 wrote out

  **Summary**: The words now match the layout. The skills name no state path of their own: each one points at the CLI line that prints it, with the default form shown once. Every notice in `src/` builds its path from the root helpers, so it follows a moved root. The docs describe the two layouts and the self-ignoring ignore file, and a new `docs/drivers.md` covers `PLUMBBOB_STATE_DIR`. The decision log records the build's nineteen decisions as D174 to D192. The two reviewers found no blocker in the words, and both of their findings were fixed before anything landed. The second migration read found one thing worth a call (P5): `start` under a moved root writes over a finished record that no commit carries. One caveat on `keyframes.md`: all nineteen new lines would turn the `intent` slot red (31 decisions against a budget of 20). Step 12 drafted a diff that adds eight of them and passes `--strict`. Which eight go in is your call, and the full text is in section 2 of the detail file.

  1. Step 9 landed a hair off, and the cause was not the step
  2. The `keyframes.md` text, and why only eight lines fit
  3. What the two reviewers found
  4. The words, step by step
  5. The step 13 draft is held, green

  **Readout**:

  ```text
  steps        4 of 4 landed
               - 9 49d9ea7 · 10 199d89f · 11 a95deee · 12 3fd871f
  check        green: 1 of 1 checks, 4 landings
  proof        met
  decisions    4 of 4 honored
  constraints  14 of 14 honored
  seam         held: 4 of 4 steps, no strays
  diff         +1191 -459 across 57 files
               - .gitignore +4 -3
               - docs/README.md +2 -1
               - docs/agents.md +1 -1
               - docs/architecture.md +17 -9
               - docs/cli-only.md +7 -7
               - docs/cli-reference.md +128 -61
               - docs/decisions.md +280 -9
               - and 50 more
  spent        56 min · 1 red run
  ```

  **Verdict**: ◐ A hair off (1 red run before green)

  **Harvested**: **6** of 10 parked ideas open

  | Park | Why it matters | Lean |
  | --- | --- | --- |
  | **P5**: [start overwrites a moved record](#park-list) | a driver that reuses its state dir loses the last task's plan and log with no copy anywhere | blocker: under a moved root no finish commit carries the record, so D4 (local-in-its-folder)'s reason for writing over it fails and C2 (nothing-lost) breaks; fold as a new step 15 at the front of range 5 that refuses `start` under a moved root while `local/` holds a record, naming the path, with a clause added to D4 |
  | **P6**: [no fallback when links fail](#park-list) | on exFAT or some network mounts an old layout never migrates and nothing reports it | tangent: nothing is lost, the file only stays put, and a move inside one root rarely crosses a device; fix it with the doctor work Rob queued next |
  | **P7**: [stale detail misfiled](#park-list) | a leftover could be recorded into the wrong build's Log | tangent: no file is lost, and a stale flat `detail.md` needs an old skill text to have written it after the move |
  | **P8**: [hook ticks another session](#park-list) | the turn counter of another repo's session advances while every verb refuses it | blocker: a driver that reuses a state dir needs to know the hooks don't guard it; fold as a note on step 14, which already edits `docs/drivers.md` |
  | **P9**: [status names no detail path](#park-list) | D11 (path-printed-not-composed) lists `status` as a printer, and it is not one yet | tangent: the skills still name the path through `intent.md`'s folder, which `start` prints, so nothing composes a path blind; a `status` line for it is a card change for its own build |
  | **P10**: [stale build numbers cited](#park-list) | a reader of a refusal or a test title is sent to the wrong decision | blocker: the rule messages and test titles name numbers that now mean other decisions, and would ship that way; fold as a note on the new step 15, whose seam takes `rules/` and the five test files |

  **Recommendation**: Confirm the review and the leans with `looks good`, and paste section 2's diff into `keyframes.md` with the eight lines step 12 chose, unless you would rather swap one or raise the budget. The words are green and both reviewers' findings are fixed. P5 is the one lean that changes the plan: it adds a step 15 to range 5, ahead of the upgrade matrix, so the matrix can cover the refusal.

  **1.** Step 9 landed a hair off, and the cause was not the step

  The first checkpoint of step 9 was refused before any check ran. The step 13 drafter had run `pnpm build` in its worktree, and that ran a `pnpm install` through the `node_modules` symlinked into the main checkout. pnpm then recorded the worktree as the install's home, so the main checkout's deps check wanted to purge and reinstall, and with no TTY it aborted. I restored it with `pnpm install --frozen-lockfile --prefer-offline --config.confirmModulesPurge=false` from the main checkout. All 433 packages came from the local store and none were downloaded, and the checkpoint went green on the next run. For range 5: an agent in a worktree with a symlinked `node_modules` must never run `pnpm install`, `pnpm build`, or anything with `CI=true`; run `./node_modules/.bin/vitest` and `./node_modules/.bin/checkride` directly.

  **2.** The `keyframes.md` text, and why only eight lines fit

  Step 12 tried all nineteen lines in a scratch copy, and `keyframes check --strict` warned twice: 31 active decisions against a budget of 20, and 2079 words against 2000. Strict mode fails on a warning. The diff below adds eight lines, reaching 20 decisions and 1731 words, and passes with no findings. Step 12 picked D174, D175, D176, D177, D178, D179, D181 and D188. You could swap any of the other eleven in, or raise the budget.

  ```diff
  @@ -44,7 +44,7 @@
   - **M1 (cli)**: The `plumbbob` CLI: argument parsing, one file per verb, exit codes.
     - paths: bin/, src/cli.ts, src/cli-core.ts, src/verbs/
   - **M2 (lib)**: Shared machinery: git, the check gate, the latch, intent and build-log
  -  parsing.
  +  parsing, and the one root every state path is built on.
     - paths: src/lib/
  @@ -55,7 +55,8 @@
   - **M6 (record)**: Every build's intent, log, and report, and the decision log, tracked beside
  -  the code.
  +  the code. A build's `detail.md` and `evidence/` sit beside it, ignored; the machine's files
  +  in `.plumbbob/.state/` are not the record.
     - paths: .plumbbob/builds/, docs/decisions.md
  @@ -116,8 +117,9 @@
  -- **D17 (two-planes)**: Each build's folder under `.plumbbob/builds/` is tracked; only the
  -  per-worktree control files are excluded.
  +- **D17 (two-planes)**: Each build's folder under `.plumbbob/builds/` is tracked; the
  +  machine's files sit in `.plumbbob/.state/`, kept out of git by the sidecar's own
  +  untracked ignore file [D176 (ignore-in-the-sidecar)].
     - because: the record of why belongs in git, beside the code it describes.
  @@ -145,6 +147,32 @@
   - **D173 (read-dated-to-plan)**: The plan card's recommendation is dated to the plan it read;
     a stale one is withheld, and the card says so.
     - because: advice about a plan that no longer exists is worse than none.
  +- **D174 (one-root)**: Two helpers are the only places the state's folder is joined to a
  +  root path: `sidecarRoot` for the state, `repoSidecar` for the repo's settings and agents.
  +  - because: moving the state is then a change to one function.
  +- **D175 (machine-files-hidden)**: Files only the CLI and the hooks touch live under
  +  `.plumbbob/.state/`; files a person reads or edits stay in sight.
  +  - because: a sort by reader is a rule the next new file can be placed by.
  +- **D176 (ignore-in-the-sidecar)**: One untracked, self-ignoring `.plumbbob/.gitignore`
  +  keeps the machine's files out of git; plumbbob writes nothing to `info/exclude`.
  +  - because: `info/exclude` is shared by every worktree, so one local session hid
  +    `.plumbbob/` in every checkout.
  +- **D177 (local-in-its-folder)**: A `--local` session keeps its record in
  +  `.plumbbob/local/` and is known by that record, never by an empty cursor.
  +  - because: the empty-cursor guess let `start --local` write over a lone tracked build.
  +- **D178 (detail-beside-intent)**: The detail file lives beside its build's `intent.md`,
  +  and the record copies its links as written.
  +  - because: it describes one build, and a person follows a link to it mid-build.
  +- **D179 (move-on-first-verb)**: The first verb to run moves an old layout, and a move
  +  never lands over a file.
  +  - because: [C4 (never-destroy)]; a move that cannot overwrite cannot lose a stamp.
  +- **D181 (state-dir-env)**: `PLUMBBOB_STATE_DIR` moves the state's root outside the work
  +  tree, for every verb and hook; no flag sets it.
  +  - because: a variable is the one setting a driver can hand to the shim, the model and
  +    the hooks at once.
  +- **D188 (json-keys-frozen)**: `plumbbob.status/1` keeps its keys and types; a path inside
  +  the card's text follows its file.
  +  - because: runciter parses the JSON, and a frozen link would name a missing file.
  ```

  The eleven left out, in the same form:

  ```markdown
  - **D180 (old-lines-stay)**: Old `info/exclude` lines stay, except the blanket
    `.plumbbob/` line, which `doctor --migrate` removes.
    - because: the blanket line is the leak itself; the rest cost nothing.
  - **D182 (settings-stay-home)**: Under a moved root, the settings and the project agents
    are still read from the repo.
    - because: the check command and the agents are the team's, not one task's.
  - **D183 (guard-by-baseline)**: A moved root holding another repo's or worktree's session
    is refused, by its baseline commit and its recorded branch.
    - because: a wrong state dir would land one task's steps on another's tree.
  - **D184 (path-printed-not-composed)**: The model never composes a state path; the CLI
    prints each one, and the skills point at the line.
    - because: a literal path in ten skills is right only while there is one path.
  - **D185 (state-line-when-moved)**: Under a moved root, `status` and every turn print
    `state: <dir>`.
    - because: a moved root is the one fact nobody can see from the tree.
  - **D186 (keep-local-ignores-the-build)**: `start --local` on an open tracked session
    ignores that build's folder and moves nothing.
    - because: the blanket line it wrote before was the leak.
  - **D187 (evidence-beside-the-build)**: A step's evidence stays beside its build, ignored
    like `detail.md`.
    - because: it is for a person to look at, and the build log links each file.
  - **D189 (two-layouts-reported)**: Control files in both layouts are reported by `doctor`,
    `status` and the turn hook, and never merged.
    - because: an older plumbbob on the same repo opens a second session, unseen otherwise.
  - **D190 (stage-around-uncovered)**: Where a repo's own tracked ignore file lacks a line,
    staging goes around the uncovered paths.
    - because: that file is the repo's, and `.state/` must never ride a step commit.
  - **D191 (state-paths-as-given)**: Under a moved root, a state file is named as the path
    given in `PLUMBBOB_STATE_DIR` joined to the file.
    - because: an absolute path differs between a container and its host.
  - **D192 (check-output-under-state)**: plumbbob's own check output goes under
    `.plumbbob/.state/check/`, and it writes no ignore at the repo root.
    - because: a repo's own check tool and its output are that repo's configuration.
  ```

  Step 12 also added a dated note on plumbbob D17 (two-planes) in `docs/decisions.md`, beyond the eight entries the plan listed, since its text named the old exclude mechanism.

  **3.** What the two reviewers found

  The hunt over steps 9 to 11, joined in a scratch worktree, passed all eight static and doc slots and found one real clash. Step 10 made the red-proof refusal print `its output is in <path>`, while step 9's build and verify skills still composed `.plumbbob/.state/check/proof.txt`. Step 9's agent rewrote both to read the path the refusal names, and a contract test pins it. Two stale comments went back to step 10. The hunt also found that D1 (one-root) was worded more strictly than the code, because a few strings name the repo's own `.plumbbob/` (the settings scaffold, the tracked-ignore probe, `isArtifactPath`). Step 12 recorded D174 (one-root) to match the code: the name is spelled once, as `DIRNAME`, and those uses read it from there. Every skill phrase that quotes a CLI line was found verbatim in `src/`, and every doc claim checked against the code held.

  The second migration read, of what steps 7 and 8 added, found no blocker. It confirmed both of range 2's fixes, the link-then-unlink move and the kept `/detail.md` line. It found three tangents, now P5 to P7. A fourth note came from the step 13 drafter (P8).

  **4.** The words, step by step

  Step 9 (49d9ea7) rewrote nine skills and `docs/skills-reference.md` so that each names its printed line. Those lines are `the step's detail file is …`, the `more details` link, the `no stop card to render` remedy, `frame and decide in …`, `raw output:` and `Full report:`, and `its output is in …`. The link rule now writes links from the build folder, and `setup`'s text describes the ignore file. Step 10 (199d89f) swept 16 files of notices onto `shownPath`, `shownState` and `shownBuilds`, so with the variable unset they print the same bytes as before. It also cleared the leftovers from steps 7 and 8. Step 11 (a95deee) replaced `docs/state-and-git.md` whole, added `docs/drivers.md` and an Environment section in `docs/cli-reference.md`, and fixed paths on about twenty pages and `site/`. The drivers page is written on Q1 (add-dir-live)'s lean, and step 14's live run corrects it. Step 12 (3fd871f) recorded D174 to D192, with dated notes on D17, D26, D28, D31, D33, D81, D117 and D126, and retired D116.

  **5.** The step 13 draft is held, green

  Step 13's test, `test/integration/upgrade-matrix.test.ts`, is drafted in `../wt-step13` (a worktree outside the repo, at 6d8e895) with 17 cases covering the plan's 14. All of them pass there, and none had to weaken an assertion. Nothing of it lands until you type the run for range 5.

- 2026-12-13 — step 15 checkpointed · 0322942f9 — fix(start): a moved root keeps a finished record (1 drift, 7m)
- 2026-12-13 — step 13 checkpointed · 560bff83c — test: the upgrade matrix (5m)
- 2026-12-13 — step 14 checkpointed · d457e9ce6 — test(evals): the sweep and the live run (1 drift, 96m)
- 2026-12-13 — range 5 of 5's stop recorded — the final read: the upgrade matrix, the sweep's receipt beside the last one, and what the live run showed for Q1 (add-dir-live); then `/plumbbob:finish`

  **Summary**: All three steps landed green. Step 15 makes `start` refuse under a moved root while `local/` holds a record, and renumbers the citations the refs scanner skips. The 17-case upgrade matrix passed, and its one surprise is P8, now a line in [drivers.md](../../../docs/drivers.md). The sweep read 90/95 with no fail: eighteen contracts at 5/5, and c7 at 0/5, all invalid, on the same pattern as its 1/5 last time ([receipt](../../../docs/evals/2026-12-13.md)). The live run answers Q1 (add-dir-live), and the answer differs from the docs' lean. The file tools reach the state dir without `--add-dir` in both modes, under the skills' own grant. Only the Bash tool is refused there under `acceptEdits` until the flag is passed ([record](../../../docs/evals/2026-12-13-state-dir-live.md)). Three doc pages now say so. Q1 is now marked resolved in `intent.md` with the run's answer.

  1. Step 14 corrected three pages outside its seam
  2. The live run took a fifth arm
  3. Step 13 landed as drafted
  4. c7 is the instrument, not this build

  **Readout**:

  ```text
  steps        3 of 3 landed
               - 15 0322942 · 13 560bff8 · 14 d457e9c
  check        green: 1 of 1 checks, 3 landings
  proof        met
  decisions    3 of 3 honored
  constraints  14 of 14 honored
  seam         strayed: 4 paths outside 2 steps' seams
               - step 15: keyframes.md
               - step 14: docs/cli-reference.md and 2 others
  diff         +1008 -32 across 17 files
               - docs/cli-reference.md +4 -3
               - docs/drivers.md +23 -14
               - docs/evals/2026-12-13-state-dir-live.md +59 -0
               - docs/evals/2026-12-13.md +177 -0
               - docs/evals/README.md +2 -0
               - docs/troubleshooting.md +3 -2
               - keyframes.md +32 -4
               - and 10 more
  spent        108 min · green first run at every landing · 2 drift warnings
  ```

  **Verdict**: ◐ A hair off (seam strayed)

  **Recommendation**: Approve the range, then run `/plumbbob:finish`. Before finish, remove the scratch worktree step 13 was drafted in:

  ```sh
  git worktree remove ../wt-step13
  ```

  **1.** Step 14 corrected three pages outside its seam

  The plan's note told step 14 to correct `docs/drivers.md` if the run disagreed, and the run did. `docs/cli-reference.md` and `docs/troubleshooting.md` repeated the same lean, so they changed with it. That is the `◐` on step 14's landing. Step 15's `◐` is `keyframes.md`, the text you applied at range 4's stop, which rode its commit.

  **2.** The live run took a fifth arm

  Arms 1 to 4 crossed the two modes with the flag on and off. Arm 3 (`acceptEdits`, no flag) still wrote the plan and the detail file, so a fifth arm took `Edit` and `Write` out of `--allowedTools`. It wrote them anyway, which points at the plan and build skills' own `allowed-tools: Read, Edit, Write` as the grant. The denials in arms 3 and 5 were all shell commands (`cat >`, `cat`, `ls`) aimed at the state dir, and they cost one to four turns a session. A probe hook on a plugin copy logged the variable from every Bash call, both shell hooks, and the CLI's `turn` and `relay`.

  **3.** Step 13 landed as drafted

  The draft in `../wt-step13` was copied over unchanged and passed against HEAD, on top of steps 7 to 15. It cites no decision numbers, so the renumbering missed nothing there. The worktree is still on disk.

  **4.** c7 is the instrument, not this build

  In all five c7 runs the model declined to build by hand once it couldn't invoke the build skill itself, so the validity check (it engaged with the work) voided each run. c7 has read 0 or 1 of 5 at every receipt since 2026-10-19.
