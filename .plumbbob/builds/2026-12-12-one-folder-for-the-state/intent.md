# One folder for the state

**Phase** (your own bookkeeping while framing): frame
**Size:** medium
**Scope:** state

*Source: `research/22-one-folder-for-the-state.md` (2026-12-12), quoted whole under `## Source`. It answers issue #16 and takes over wave 2 of `research/13-detail-beside-its-build.md`. Rob's instructions of 2026-12-12 are folded in, and what the plan's research changed is listed in `research.md` beside this file.*

## Frame

- **Problem:** the files a person reads and the files only the machine reads share two folders. The ignores that keep the second kind out of git live in `info/exclude`, a file every worktree shares, so one `start --local` in one worktree hides `.plumbbob/` in every checkout. A driver that runs a task in its own worktree has no way to keep the session off the task's tree.
- **Smallest thing that solves it:** one function names where the state lives. Under it, machine-only files go in `.state/` and a person's files stay in sight: the record in `builds/<slug>/`, the detail file beside it, the settings at the root. One untracked, self-ignoring `.plumbbob/.gitignore` replaces every `info/exclude` write. A `--local` session keeps its record in `.plumbbob/local/`. `PLUMBBOB_STATE_DIR` moves the root, and nothing else changes with it.
- **Done looks like:**
  - a tracked build's folder holds only what rides the PR, plus `detail.md`;
  - `.plumbbob/` at rest shows `settings.json`, `builds/`, and one dimmed `.state/`;
  - plumbbob writes nothing to `info/exclude` in either layout;
  - a `--local` session in a worktree leaves every other checkout alone, leaves `git status` clean, and leaves a tracked build beside it byte for byte as it was;
  - a session caught mid-step by the upgrade lands its step with nothing lost;
  - with `PLUMBBOB_STATE_DIR` set, the worktree holds only the work, and every verb, hook and skill finds the session;
  - with it unset, no test of today's behavior changes except where it names a moved path;
  - `pnpm check` is green.
- **Explicitly NOT doing:** changing the state's format; a `--state-dir` flag (no later verb could find what it set); a state dir inside the work tree; adding or removing a key of `status --json`; changes in runciter, volley or hank; editing any earlier build's record or any eval receipt; editing `keyframes.md`; a version bump or a CHANGELOG entry.

## Architecture sketch

```text
tracked layout                                  --local layout
.plumbbob/                                      .plumbbob/
  .gitignore            (untracked, lists       .gitignore          (the same file)
                         itself and the rest)   local/
  settings.json         (tracked)                 intent.md build-log.md checkpoints
  settings.local.json   (ignored, a person's)     research.md plan.json stats.json report.md
  builds/<slug>/                                  detail.md evidence/
    intent.md build-log.md checkpoints          .state/
    research.md plan.json stats.json              STATE TURN GRANT RUN PROMPT INVOKED RELAY
    report.md harness.json  (tracked)             STEP SEAM SPIKE TICK PAUSE STOP MARK BASE
    detail.md evidence/ (ignored, a person's)     handoff.json
  .state/               (ignored, the machine's)
    STATE TURN GRANT RUN PROMPT INVOKED RELAY
    builds/<slug>/
      STEP SEAM SPIKE TICK PAUSE STOP MARK BASE handoff.json

PLUMBBOB_STATE_DIR=<dir outside the work tree>
  <dir>/local/ and <dir>/.state/, as --local; no ignore file; the repo's own
  .plumbbob/settings.json and .plumbbob/agents/ are still read where they are
```

The rule that sorts a file: a person reads or edits it, so it stays in sight; only the CLI and the hooks touch it, so it goes in `.state/`.

## Waves

| Wave | Steps | What lands |
| ---- | ----- | ---------- |
| 1. The seam | 1 | the root helpers, no behavior change |
| 2. The layout | 2 to 6 | `.state/`, the ignore file, `--local` in `local/`, the detail beside its build, the hooks |
| 3. The state dir | 7 to 8 | `PLUMBBOB_STATE_DIR`, and where it shows |
| 4. The words | 9 to 12 | the skills, the notices, the docs, the decisions |
| 5. The proof | 13 to 14 | the upgrade matrix, the sweep and the live run |

Wave 1 goes first and alone because every later step edits `src/lib/sidecar.ts`, and a step that moves a file is small only once nothing else types the folder's name. Wave 3 goes after wave 2 so the skills and the hooks change once, and it sits last among the code so it can be cut if Q1 (add-dir-live) goes badly. Inside wave 2, step 6 builds first: see `## Build order`.

## Decisions

- **D1 (one-root)**: two helpers in `src/lib/sidecar.ts` are the only places the folder's name is joined to a path, `sidecarRoot(root)` for where the state lives and `repoSidecar(root)` for the repo's own `.plumbbob/` that holds settings and agents, and no other string in `src/` or `hooks/` joins `.plumbbob` to a path, *because* two `DIRNAME` constants and six literals are what make moving the folder a sweep instead of a line, and D9 (settings-stay-home) needs the two names to part ways in step 7.
- **D2 (machine-files-hidden)**: every file only the CLI and the hooks touch lives under `.state/`, a build's markers at `.state/builds/<slug>/`; files a person reads or edits (`settings.json`, `settings.local.json`, the record, `detail.md`) stay where a person looks, *because* the control files scattered across two folders are the noise Rob named, and the sort by reader is a rule a new file can be placed by. The name is `.state`, not `state`, because `.plumbbob/STATE` already exists and macOS folds case.
- **D3 (ignore-in-the-sidecar)**: plumbbob keeps one untracked `.plumbbob/.gitignore` that lists itself and each ignored path, and writes nothing to `info/exclude`, *because* that file is shared by every worktree, so a line written for one session governed all of them, while a file inside the worktree governs only its own. It is never committed, so nothing is imposed on the repo, which is the reason plumbbob D33 (info-exclude) gave; this revises D33's mechanism and keeps its reason.
- **D4 (local-in-its-folder)**: a `--local` session keeps its record in `.plumbbob/local/` and its markers in `.state/`, seeds no `settings.json`, and ignores only what it wrote; a session is local because `local/` holds its record, never because the cursor is empty or a line sits in `info/exclude`, *because* a blanket ignore of `.plumbbob/` hid a repo's tracked builds, a local session must be able to sit in a repo that tracks the folder, and the empty-cursor inference is what lets today's `start --local` write over a repo's only tracked build. The signal is `local/` holding a record while the cursor names no build, so a tracked `start` beside a finished local record is still tracked; the next `start --local` writes over that finished record, as it does today, since the finish commit's body carries it (Q12 (second-local-start), Rob's answer of 2026-12-12). Under a moved root no finish commit carries the record, so `start` there refuses while `local/` holds one and names its path, and the person moves or removes it first (P5, range 4's stop, 2026-12-12).
- **D5 (detail-beside-intent)**: the detail file lives beside its build's `intent.md` (`builds/<slug>/detail.md`, or `local/detail.md`), ignored and in sight, *because* a person follows a link to it during a build and it describes one build; a session that holds several builds through `use` could read another build's detail while it was flat. The records copy links as written and `src/lib/links.ts` is deleted, which retires plumbbob D116 (links-re-rooted).
- **D6 (move-on-first-verb)**: a session in the old layout is moved by the first verb that runs, where that verb finds its root: each control file to its new path when the destination is absent, never over a file that is there, and the ignore file is written in the same pass, *because* one layout per reader keeps every reader simple, and a move that cannot overwrite cannot lose a park line or a stamp (plumbbob C4 (never-destroy)). The shell hooks read the new path and then the old, since a hook can fire before any verb has run.
- **D7 (old-lines-stay)**: lines an earlier plumbbob wrote to `info/exclude` are left alone, except the blanket `.plumbbob/` line, which `doctor` reports and `doctor --migrate` removes, *because* the per-file lines ignore paths nothing writes any more, while the blanket line is the leak itself and would hide the new layout's tracked folders.
- **D8 (state-dir-env)**: `PLUMBBOB_STATE_DIR` moves the state's root for every verb and hook; a relative value resolves against the repo root, a missing directory is created, a value inside the work tree is refused, and a session under it is a `--local` session, *because* an environment variable is the one setting a driver can hand to the shim's calls, the model's session and the hooks at once, nothing outside the repo can be tracked, and a path inside the tree reopens the question of who ignores it. There is no flag.
- **D9 (settings-stay-home)**: with the root moved, `.plumbbob/settings.json`, `settings.local.json` and `.plumbbob/agents/` are still read from the repo, and `start` writes none of them, *because* the check command and `contractPaths` are the team's and belong to the code, not to one task's session.
- **D10 (guard-by-baseline)**: a verb that finds a session under `PLUMBBOB_STATE_DIR` whose baseline commit is not in this repo refuses and names both, *because* a state dir pointed at the wrong repo would otherwise land one task's steps on another's tree, and a commit is the one fact that reads the same from the host and from inside a container, where an absolute path would not. `start` also records the branch `HEAD` names, in a marker of its own under `.state/` so no existing file's format changes, and the guard refuses when the recorded branch and this worktree's are both named and differ, since worktrees of one repo hold each other's baselines and a task's worktree has its own branch; a detached `HEAD` records none and the guard falls back to the baseline alone (Q8 (guard-same-repo), Rob's answer of 2026-12-12).
- **D11 (path-printed-not-composed)**: the model never composes a state path: `status`, the build ending, `handoff`'s footer and the refusals print the resolved path, and the skills say "the detail file, at the path the build ending prints", showing the default form once, *because* a literal path in ten skills is right only while there is one path.
- **D12 (state-line-when-moved)**: `status` and the turn hook's first line of a session print `state: <dir>` only when the root is not the default, *because* a line renders when it says something new, and a moved root is the one fact a person or a model cannot see from the tree.
- **D13 (keep-local-ignores-the-build)**: `start --local` typed on an open tracked session adds `builds/<slug>/` to the ignore file and moves nothing, *because* that one build stays untracked where it is, mid-plan, and the blanket line it wrote before is the leak (Q4 (keep-local-on-an-open-session), Rob's answer of 2026-12-12).
- **D14 (dispatched-build)**: every step but 14 is built by a sub-agent, on opus for steps 1 to 5, 7 to 9 and 12 and on sonnet for steps 6, 10, 11, 13 and the reviewers, none on fable; the session that runs the build dispatches, reads results and lands steps, and writes no code, *because* Rob asked for it on 2026-12-12, and the words and the checking are where disjoint files let agents run side by side.
- **D15 (evidence-beside-the-build)**: a step's evidence stays beside its build, at `builds/<slug>/evidence/` or `local/evidence/`, ignored by a `builds/*/evidence/` line the way `detail.md` is, *because* evidence is what an agent saved for a person to look at, the build log links each file, and the agent envelope already hands agents the folder as a repo-relative path (Q6 (evidence-home), Rob's answer of 2026-12-12).
- **D16 (json-keys-frozen)**: the keys of `plumbbob.status/1` and their types are frozen, and a path printed inside the card's text follows its file, *because* holding those bytes still under `--local` would print a link to a file that is not there (Q7 (json-card-paths), Rob's answer of 2026-12-12).
- **D17 (two-layouts-reported)**: `doctor` carries a row for control files present in both layouts, naming the one this CLI reads and the plugin version to check, and nothing merges them, *because* an older plumbbob on the same repo sees no session in `.state/` and opens a second one in the old layout, D6 (move-on-first-verb) rightly leaves those files where they are, and two sessions with no word about them is the confusion issue #13 was (Q9 (older-cli-on-a-moved-session), Rob's answer of 2026-12-12).
- **D18 (stage-around-uncovered)**: where the ignore file is the repo's own and lacks a line, `checkpoint` and `finish` stage around the uncovered paths with an exclusion pathspec and print one advisory naming `doctor`, *because* C4 (tracked-ignore-is-theirs) leaves that file untouched, `git add -A` would sweep `.state/` into a step commit, and 0.9.2 promised an upgrade mid-build cannot do that (Q11 (tracked-ignore-and-staging), Rob's answer of 2026-12-12).
- **D19 (state-paths-as-given)**: under a moved root, a card, the build log and the agent envelope name a state file as the path given in `PLUMBBOB_STATE_DIR` joined to the file, and the docs say it is the view of whoever ran the verb, while links to work files stay relative to the repo root, *because* a file outside the repo has no relative form from it and an absolute path differs between a container and its host (Q2 (card-links-under-a-moved-root), Rob's answer of 2026-12-12, at range 2's stop).
- **D20 (check-output-under-state)**: plumbbob writes no ignore at the repo root; what it writes for a check run (the built-in gate pointed through checkride's `out`, the override and plan-drift summaries, the proof record) goes under `.state/check/`, and a summary the repo's own checkride left in `.check/` is still read, the newer of the two winning, *because* a repo's own check tool and its output are that repo's configuration, while the built-in gate's output is plumbbob's to keep self-contained (Q5 (check-folder-ignore), Rob's direction of 2026-12-12, confirmed at range 2's stop).

## Constraints

- **C1 (no-new-deps)**: no new dependency of any kind.
- **C2 (nothing-lost)**: no migration deletes or overwrites a file; the most an upgrade costs is a move (plumbbob C4 (never-destroy)).
- **C3 (additive-git)**: nothing rewrites the index or history; `doctor` prints `git rm --cached` where a control file is already tracked (plumbbob C5 (additive-git)).
- **C4 (tracked-ignore-is-theirs)**: a repo that tracks its own `.plumbbob/.gitignore` keeps it untouched; `doctor` names the lines it lacks.
- **C5 (status-json-stays)**: `plumbbob.status/1` gains and loses no key and changes no type; runciter parses it. A path printed inside the card's text follows its file (D16 (json-keys-frozen)).
- **C6 (hooks-never-wedge)**: the hooks keep exiting 0 and gain no git call beyond the one that finds the repo root when the variable is set.
- **C7 (records-stay-put)**: no earlier build's file under `.plumbbob/builds/` in this repo and no receipt under `docs/evals/` is edited.
- **C8 (dogfood-in-a-temp-repo)**: hand-run checks use `node src/cli.ts` in a `mktemp -d` repo, never `dist/` and never this repo's live session.
- **C9 (no-release)**: no version bump and no CHANGELOG entry; the release is cut by hand with `/version`.
- **C10 (house-voice)**: authored prose follows `docs/voice/` with no em-dash, every citation carries its slug, and `docs/voice/` itself is never edited.
- **C11 (keyframes-stay)**: `keyframes.md` is not edited by the build; the text it needs is written out for Rob in step 12.
- **C12 (installed-cli-drives)**: this build's own session is driven by the installed plugin's `plumbbob` (0.17.5) from `start` to `finish`, and no agent runs any plumbbob verb in this repo, since from step 2 on the source CLI would move this session's control files to where the installed hooks do not look.
- **C13 (sidecar-serial)**: steps that edit `src/lib/sidecar.ts` run one at a time, each on the last one's commit.
- **C14 (agents-check-narrow)**: an agent runs `pnpm check --only types,lint,struct` and never the whole test slot; the full `pnpm check` runs from the session with no agent running, once per phase at the least.

## Steps

1. [x] refactor(sidecar): one root for every path
   - seam: `src/lib/sidecar.ts`, `src/lib/settings.ts`, `src/lib/agents.ts`, `src/lib/intent.ts`, `src/verbs/doctor.ts`, `src/verbs/finish.ts`, `rules/`
   - like: `rules/centralize-destructive-fs.yml`
   - proof: `pnpm check --only struct` passes with the new rule in `rules/`; `sidecarRoot(root)` and `repoSidecar(root)` are the only places `.plumbbob` is joined to the repo root, and no existing test's expected output changes
   - model: opus (a refactor whose proof is that nothing moved)
   - note: the sites today: `sidecar.ts:27` and `settings.ts:35` (the two `DIRNAME`s), `settings.ts:42` (`SETTINGS_SCAFFOLD`, a template string), `agents.ts:528` (the repo side only; `~/.plumbbob/agents` keeps its literal), `intent.ts:318` (a string compare in `isArtifactPath`), `doctor.ts:332` (a compare) and `:396` (a literal handed to `stagePath`), and `finish.ts:116`, which joins `STATE` itself.
   - note: both helpers return the same folder in this step. Settings and agents call `repoSidecar`; everything else calls `sidecarRoot` or a helper built on it, so step 7 changes one function.
   - note: the rule matches a string that is exactly the folder's name, so a join, a compare and a bare argument are all caught, while a notice that prints a longer path waits for step 10. Rules have no tests of their own (`sgconfig.yml` holds one `ruleDirs` line), so show the rule failing on a scratch line and take the line out.
2. [x] feat(sidecar): the machine's files under .state/
   - seam: `src/lib/`, `src/verbs/`, `src/cli-core.ts`, `test/`
   - proof: `pnpm vitest run src/lib/__tests__/sidecar.test.ts test/integration/eval-helpers.test.ts test/integration/hooks.test.ts` passes; `controlDir(root)` and `markerDir(root, slug?)` resolve `STATE TURN GRANT RUN PROMPT INVOKED RELAY` and `STEP SEAM SPIKE TICK PAUSE STOP MARK BASE handoff.json` per D2 (machine-files-hidden), and `migrateLayout(root)` moves each old-path file whose destination is absent
   - model: opus (every marker's path, with a migration that must not lose one)
   - note: `detail.md` and `settings.local.json` are left for later steps, and `evidence/` stays beside its build (D15 (evidence-beside-the-build)).
   - note: the spec's one call at the top of every verb has no place to stand: `dispatch(verb, cwd, rest)` in `src/cli-core.ts:484` holds a cwd and no root, most verbs find theirs with `findRepoRoot` (a git spawn), and `turn`, `relay` and `acp` use the git-free `findSessionRoot`. So the move runs where each verb finds its root, `hasSession` and `findSessionRoot` look at the new path and then the old, and the turn hook gains no git call and stays silent in a repo with no session.
   - note: when nothing needs moving the pass costs one filesystem call. `STATE` alone is not the probe: a repo at rest holds flat `TURN`, `PROMPT` and `RELAY` with no `STATE`, and those move too.
   - note: until step 3 lands, nothing ignores `.state/`, so this step adds `.plumbbob/.state/` to `CONTROL_EXCLUDES` and re-points the asserts at `test/integration/start.test.ts:63` to `:87`. Step 3 then swaps the mechanism.
   - note: the move is a `renameSync` inside `sidecar.ts`, which `rules/centralize-destructive-fs.yml` allows as it stands. Tests: a session moved mid-step with `STEP`, `SEAM`, `GRANT` and `TURN` present; a destination already there, left as it is; the leftovers at rest; `revert` across the move. No test runs a verb against the process cwd, which under vitest is this repo with its live session (the header of `src/__tests__/cli-core.test.ts` says why).
   - note: 33 test files under `src/` and 34 under `test/` name a marker's path. `test/helpers/fixture-repo.ts` (`BUILD_PLANE`, `sidecarPath`) and the eval helpers (`test/evals/helpers/fixture.ts:84`, `:88`, `:125`; `assert.ts:52`, `:88`; `driver.ts:176`, `:235`, `:255`, `:266`) type them by hand and should import the path helpers from `src/lib/sidecar.ts`. The eval tier is outside `pnpm check`, so a path left behind there shows first in step 14's sweep, where the `red-during-step-2` gate script would never go red.
3. [x] feat(ignore): one self-ignoring file in the sidecar
   - seam: `src/lib/sidecar.ts`, `src/lib/check.ts`, `src/lib/git.ts`, `src/verbs/start.ts`, `src/verbs/setup.ts`, `src/verbs/checkpoint.ts`, `src/verbs/finish.ts`, `src/verbs/agent.ts`, `src/verbs/doctor.ts`, `rules/no-gitignore.yml`, `src/lib/__tests__/`, `src/verbs/__tests__/`, `test/integration/`
   - proof: `pnpm vitest run test/integration/start.test.ts src/verbs/__tests__/setup.test.ts src/verbs/__tests__/doctor.test.ts` passes; `writeIgnores(root)` writes `.plumbbob/.gitignore` with itself, `.state/`, `settings.local.json`, `builds/*/detail.md` and `builds/*/evidence/`, adds a missing line and never removes one, and a session in a linked worktree leaves the main checkout's `git status` and `info/exclude` as they were
   - model: opus (git plumbing, and the reversal of a rule)
   - note: `start`, `setup`, and the three callers of `refreshExcludes` (`checkpoint.ts:80`, `finish.ts:93`, `agent.ts:139`) call `writeIgnores`; `addExcludes`, `excludeControl`, `excludeSidecar` and `CONTROL_EXCLUDES` go, and `doctor.ts:338` (`narrowExcludes`) loses its call. `unignoredControl` (`sidecar.ts:1512`) is re-pointed at the new lines and keeps the `doctor` row for a control file git already tracks. `sidecarExcluded` reads the blanket line as the local signal today (`sidecar.ts:1568`, `setup.ts:68`); it stays until step 4 replaces the signal.
   - note: `.check/` sits at the repo root, outside the sidecar, and both exclude lists carry it today. Q5 (check-folder-ignore) carries Rob's direction: no ignore is written for a repo's own check output, and what plumbbob writes itself (`check.ts:287`, `:377`, and the built-in gate's output if the bundled checkride can be pointed) moves under `.state/`. Find out whether it can be pointed, build that, and report what a repo with an unignored `.check/` sees after the upgrade.
   - note: `rules/no-gitignore.yml` matches the name in any string in `src/`, notices included. Allow it in `sidecar.ts` alone, export the name from there so `doctor` can print the lines a tracked file lacks (C4 (tracked-ignore-is-theirs)), and cite the new decision in the message.
   - note: tests: a repo that tracks `.plumbbob/.gitignore` is left alone; a repo whose own ignore file covers `.plumbbob/` still gets today's record-only notice; an untracked `.plumbbob/.gitignore` does not trip `start`'s clean-tree refusal (plumbbob D22 (clean-baseline)); the first verb after an upgrade is `checkpoint`, and the commit holds no file under `.state/`.
   - note: a tracked `.plumbbob/.gitignore` that lacks a line is staged around (D18 (stage-around-uncovered)): `checkpoint.ts:183` and `finish.ts:95` call `stageAll` (`git.ts:414`), which takes the uncovered paths as an exclusion pathspec, and the ending carries one advisory naming `doctor`. Test: a repo that tracks the file with no `.state/` line, a step landed, and the commit holding no file under `.state/`, no `detail.md` and no `settings.local.json`.
4. [x] feat(start): a local session in its own folder
   - seam: `src/verbs/start.ts`, `src/lib/sidecar.ts`, `src/verbs/doctor.ts`, `src/verbs/setup.ts`, `src/verbs/handoff.ts`, `src/lib/__tests__/`, `src/verbs/__tests__/`, `test/`
   - proof: `pnpm vitest run src/verbs/__tests__/start.test.ts test/integration/start.test.ts src/verbs/__tests__/doctor.test.ts` passes; `start --local` writes its record to `.plumbbob/local/` and its markers to `.state/`, adds `local/` to the ignore file, seeds no `settings.json`, and leaves `git status` clean in a fresh repo and in a repo that tracks `.plumbbob/`
   - model: opus (a layout change with a migration and a bug underneath it)
   - note: today `artifactDir` falls back to the only folder in `builds/` when the cursor is empty (`sidecar.ts:112` to `:118`, `:176`), so `start --local` in a repo with one tracked build writes its `checkpoints`, `intent.md` and `build-log.md` over that build's (`start.ts:169` to `:171`). The local signal is explicit per D4 (local-in-its-folder), and a test shows a lone tracked build byte for byte unchanged after `start --local` beside it. The fallback stays for the reads made with no session open (`export`, `status` after `finish`).
   - note: `sidecarExcluded` goes with the blanket line. `buildFolderIgnored` (`sidecar.ts:200`, called from `start.ts:211`, `setup.ts:115`, `handoff.ts:1866`, `doctor.ts:468`) keeps saying record-only for a session in `local/`, and for a build kept local by D13 (keep-local-ignores-the-build), which `keepLocal` (`start.ts:296`) now builds.
   - note: `doctor` reports an old flat local session and the blanket `info/exclude` line, and `doctor --migrate` moves the first into `local/` and removes the second (D7 (old-lines-stay)). There is no route in today: `sidecarReport` returns early unless `inspectLegacy` finds the layout from before `builds/` (`doctor.ts:414`), and `inspectLegacy` tells that layout from a flat local session only by the `settings.json` a local start seeds today (`doctor.ts:249`), which D4 stops seeding. Separate the two detections; `narrowExcludes` (`doctor.ts:325`) already removes the blanket line.
   - note: `doctor` gains the row for control files present in both layouts (D17 (two-layouts-reported)): it names the layout this CLI reads and says to check the plugin version on the other host, and it moves nothing.
   - note: two tests for the signal (D4 (local-in-its-folder)): a tracked `start` beside a finished local record in `local/` opens a tracked session, and a second `start --local` writes its scaffold over that finished record while a tracked build beside it stays byte for byte.
5. [x] feat(detail): the detail beside its build
   - seam: `src/lib/sidecar.ts`, `src/lib/links.ts`, `src/lib/orient.ts`, `src/verbs/checkpoint.ts`, `src/verbs/handoff.ts`, `src/verbs/harvest.ts`, `src/verbs/turn.ts`, `src/verbs/build.ts`, `src/verbs/status.ts`, `docs/presentation.md`, `src/lib/__tests__/`, `src/verbs/__tests__/`, `test/`
   - proof: `pnpm vitest run src/verbs/__tests__/checkpoint.test.ts src/verbs/__tests__/handoff.test.ts src/verbs/__tests__/harvest.test.ts src/verbs/__tests__/turn.test.ts` passes; `detailPath(root, slug?)` and `clearDetail` resolve through `artifactDir`, the footer, the refusals, the turn nudge and the build ending print the resolved path, and a checkpoint test shows `intent.md#d5` landing in the log as written
   - model: opus (one path through four verbs, pinned by inline expected strings)
   - note: research/13's steps 4 to 6 on the new layout. Its line numbers are from 2026-11-04; today `detailPath` and `clearDetail` sit at `sidecar.ts:629` and `:640`, flat and without a slug. Readers and writers: `checkpoint.ts:194`, `:350`, `:693`, `:713`; `handoff.ts:223`, `:415`, `:543`, `:806`, `:863`, `:964`, `:1242`, with `detailWhere` at `:227` and `:599`; `harvest.ts:80` and `:129`; the nudges at `turn.ts:220` and `:277`; and `waitingCard`'s callers at `build.ts:174`, `turn.ts:169` and `status.ts:195`. The comment above `waitingCard` (`handoff.ts:800`) is rewritten: the stamp and the file are now one build's.
   - note: `links.ts` exports `rerootLinks` alone, and its one caller is `recordText` (`handoff.ts:1189`), used by `stopRecord`, `stepRecord` and `planRecord`. Delete the module, `recordText`, and `src/lib/__tests__/links.test.ts`; the `dead` slot says whether anything was left.
   - note: a flat `.plumbbob/detail.md` left by an earlier plumbbob is moved by `migrateLayout` into the active build's folder unless one is there. `docs/presentation.md` shows the new foot.
   - note: `src/verbs/__tests__/fixtures/relay-holds.json` holds recorded pairs of what was printed and what was relayed, so its old paths stay. The eval contracts that type the detail path in their text (`c11-run.eval.ts:72` and `:166`, `c13-short-stop.eval.ts:70`, and wherever `c7`, `c8`, `c15`, `c16` and `c19` name it) take the new string; the anatomy reader matches the label and needs nothing.
6. [x] fix(hooks): the shell hooks read the new layout
   - seam: `hooks/post-edit.sh`, `hooks/pre-bash-commit.sh`, `test/integration/hooks.test.ts`, `test/helpers/run-hook.ts`
   - proof: `pnpm vitest run test/integration/hooks.test.ts` passes; both hooks find the session at `.plumbbob/.state/STATE` and then at `.plumbbob/STATE`, read `STEP` from the new home and then the old, and exit 0 on every path
   - model: sonnet (lookups, each with a fallback)
   - note: built first in its range. `test/integration/hooks.test.ts` opens its sessions with the source CLI's `start`, so the hooks have to read the new layout before step 2 moves `STATE`, and the fallback to the old path is what makes landing first safe.
   - note: `STEP` has four homes to try, in order: `.state/builds/<slug>/STEP`, `.state/STEP` for a local session, then the two old paths. The hooks keep plumbbob D28 (state-cursor)'s rule that an empty `STATE` means a local session. Write both layouts' fixtures by hand, so step 2 changes none of them.
7. [x] feat(state-dir): PLUMBBOB_STATE_DIR moves the root
   - seam: `src/lib/sidecar.ts`, `src/lib/settings.ts`, `src/lib/git.ts`, `src/lib/agents.ts`, `src/verbs/start.ts`, `src/verbs/acp.ts`, `src/verbs/revert.ts`, `src/verbs/agent.ts`, `src/cli-core.ts`, `hooks/`, `src/lib/__tests__/`, `src/verbs/__tests__/`, `test/`
   - proof: `pnpm vitest run test/integration/state-dir.test.ts test/integration/hooks.test.ts` passes; with the variable set, `start`, `build`, `checkpoint`, `handoff`, `status` and `finish` leave the worktree holding only the work, and the same suite with it unset is unchanged
   - model: opus (the feature itself, and the guard)
   - note: `sidecarRoot` returns the variable's value, resolved per D8 (state-dir-env); a value inside the work tree is refused by every verb with a notice naming the path; `start` under it opens a local session, creates the directory, and writes no ignore file and no settings; the baseline guard refuses a session from another repo (D10 (guard-by-baseline)). The new test file is `test/integration/state-dir.test.ts`.
   - note: the guard's second fact (D10 (guard-by-baseline)): `start` writes the branch `HEAD` names to a marker under `.state/`, in both layouts, and the guard compares it under a moved root. Tests: a state dir from another worktree of the same repo, cut from the same commit, is refused with both branches named; a detached `HEAD` at `start` records none and passes on the baseline; the refusal's remedy says what to do after a branch was renamed.
   - note: `repoSidecar` keeps meaning the repo's folder for settings and agents (D9 (settings-stay-home)), for `revert`'s protection of the folder (`revert.ts:129`), and for `acp`'s probe and its dirty check (`acp.ts:147`, `:156`, with `SETTINGS_SCAFFOLD`).
   - note: `findSessionRoot` cannot reach a moved root by walking up the tree, so with the variable set `turn`, `relay` and both shell hooks take the state from the variable and the repo root from `git rev-parse --show-toplevel`, the one git call C6 (hooks-never-wedge) allows; with it unset they stay git-free.
   - note: the agent envelope's `step.evidenceDir` is repo-relative, and `evidenceRefusal` (`agents.ts:362`) refuses an absolute path or one that climbs, so under a moved root every evidence entry would be dropped. Accept a path that resolves inside the build's evidence folder (D15 (evidence-beside-the-build)), and name it the way D19 (state-paths-as-given) says.
   - note: from range 2's stop (P1, blocker): `moveIfAbsent` in `sidecar.ts` and `moveInto` in `doctor.ts` check `existsSync` and then `renameSync`, which replaces on POSIX, so a fresh `.state/TURN` written in the gap is overwritten by the old copy. Take the destination atomically (`linkSync` then `unlinkSync`, which fails on an existing file), keeping C2 (nothing-lost), with a test that a destination written first survives.
   - note: from range 2's stop (P2, blocker): a flat `.plumbbob/detail.md` written after the move (a model on the old skill text, until step 9) is shadowed by the moved copy, and with `/detail.md` gone from the ignore lines a later `stageAll` can commit it. Write the `/detail.md` line whenever a flat `detail.md` remains, not only when `migrateLayout` moved something, and have `controlInBothLayouts` report a flat `detail.md` beside the build's, so `doctor`'s both-layouts row (D17 (two-layouts-reported)) names it.
8. [x] feat(status): say where the state is when it has moved
   - seam: `src/verbs/status.ts`, `src/verbs/turn.ts`, `src/verbs/handoff.ts`, `test/evals/helpers/`, `src/verbs/__tests__/`, `test/integration/`
   - proof: `pnpm vitest run src/verbs/__tests__/status.test.ts src/verbs/__tests__/turn.test.ts test/integration/eval-helpers.test.ts` passes; `status` and the session's first turn line print `state: <dir>` only under a moved root (D12 (state-line-when-moved)), and `status --json` has the same keys with the variable set and unset
   - model: opus (card lines, which the eval reader parses)
   - note: card links follow D19 (state-paths-as-given), Rob's answer to Q2 (card-links-under-a-moved-root) at the stop before this range. `stateJson` (`status.ts:235`) carries no path as a field, but `card.text` holds links built from `relative(root, intentPath(...))` (`handoff.ts:863`, `:1779`), and those follow the file (D16 (json-keys-frozen)), so the test compares keys and types. The anatomy reader in `test/evals/helpers/anatomy.ts` files the new line where it belongs.
   - note: from range 2's stop (P3, blocker; Rob hit it live on 2026-12-12): an older plumbbob writing into the old layout after the move is seen only by `doctor`. `status` and the turn hook print one advisory line when `controlInBothLayouts` finds control files in both layouts, naming the layout this CLI reads and the plugin version to check, and still merge nothing (D17 (two-layouts-reported)).
9. [x] fix(skills): the skills name no state path of their own
   - seam: `skills/`, `docs/skills-reference.md`, `test/contract/skills.test.ts`
   - proof: `pnpm vitest run test/contract/skills.test.ts` passes; the ten skill files that write `.plumbbob/` paths say where the CLI prints each one (D11 (path-printed-not-composed)), with the default form shown once per skill
   - model: opus (model-facing instructions, where one loose word is a behavior)
   - note: 31 lines today: `plan` 8, `setup` 5, `verify` 5, `build` 3, `finish` 2, `harvest` 2, `refine` 2, `run` 2, `doctor` 1, `plan/agents.md` 1. The build skill's link rule says a link is written from the build folder. `docs/skills-reference.md` is this step's, not step 11's.
10. [x] fix(notices): notices and remedies print the resolved path
    - seam: `src/verbs/`, `src/lib/`, `src/cli-core.ts`
    - proof: each of the 47 string lines in `src/` that print `.plumbbob/...` in a notice, a remedy or help text builds it from the root helper, or is help text that names the default and says so; no test pins a literal the helper would now print differently, and the hunt in phase 6 finds none left
    - model: sonnet (a sweep with one helper)
    - note: by file today: `doctor` 9, `start` 8, `cli-core` 5, `turn` 4, `setup` 4, `harvest` 3, `handoff` 3, `checkpoint` 2, `check` 2, and one each in `use`, `research`, `relay`, `finish`, `export`, `intent` and `agents`. Steps 3 to 8 will have taken some of them. `test/contract/cli-docs.test.ts` may pin `docs/cli-reference.md` against the help text; report a pinned line that changed and leave the doc to step 11.
11. [x] docs: the layout, the ignore file, and the state dir
    - seam: `docs/`, `site/`, `README.md`, `builtin-agents/README.md`, `examples/`, `.gitignore`
    - proof: the state-and-git page shows the two layouts and the sort by reader and no longer promises a write to `info/exclude`; `docs/cli-reference.md` documents `PLUMBBOB_STATE_DIR`; a new `docs/drivers.md` covers a moved root; every other page names the new paths, and the gate's doc slots are green
    - model: sonnet (a path sweep, with two pages of new prose read against `docs/voice/`)
    - note: `docs/state-and-git.md` is a promise to users and is replaced whole: its opening line (`:14`), the three audit commands, the file table (`:75`), the worktree paragraph (`:204`) and the uninstall block (`:321`). Its two sections that argue against this build (`:248`, a nested ignore file; `:259`, state off the repo) are rewritten to say what changed the answer, never deleted, and the uninstall gains a line for a moved root.
    - note: `docs/drivers.md` is the short page for drivers: the variable is exported on the process, the directory must be reachable from wherever the model runs, `--add-dir` (or a user-level `permissions.additionalDirectories`) is required under any permission mode that confines edits to the working directories, a project-level key does not work headless, and under a sandbox the granted root is a sibling of volley's state root, never a child. It is written on Q1 (add-dir-live)'s lean, and step 14 corrects it if the run disagrees.
    - note: 33 files and 363 lines under `docs/` and `site/` name a path today. Beyond the pages the spec lists (`cli-reference`, `troubleshooting`, `learn/`, `architecture`, `glossary`, `site/`): `happy-path.md` 20, `runs.md` 17, `site/api.html` 16, `agents.md` 10, `cli-only.md` 8, `techniques.md` 6, `faq.md` 5, `local-model-review.md` 5, `acp.md` 4, `install.md` 3, and one each in `reach.md`, `research.md` and `media/README.md`; then `README.md`, `builtin-agents/README.md`, and the READMEs under `examples/`. The root `.gitignore` carries a comment citing D33 (info-exclude) that is reworded.
    - note: not this step's: `docs/decisions.md` (step 12), `docs/skills-reference.md` (step 9), `docs/presentation.md`'s foot (step 5; its other mentions are here), the receipts under `docs/evals/`, and `docs/voice/`.
12. [x] docs(decisions): record the layout and the state dir
    - seam: `docs/decisions.md`
    - proof: `pnpm exec keyframes check --strict` passes; `docs/decisions.md` records D1 (one-root) to D13 (keep-local-ignores-the-build), D15 (evidence-beside-the-build), D16 (json-keys-frozen), D17 (two-layouts-reported), D18 (stage-around-uncovered), D19 (state-paths-as-given) and D20 (check-output-under-state), each with its *because*, as the next free numbers from 174
    - model: opus (the decision register, weighed against the log's own history)
    - note: dated revision or retirement notes go on plumbbob D33 (info-exclude), D81 (detail-file) and D116 (links-re-rooted), which the spec names, and on D26 (build-folders), D28 (state-cursor), D31 (doctor-migrate), D117 (publish-on-the-card) and D126 (setup-before-start), which it touches without naming. The note on D81 names the six later decisions that quote the flat path (D103 (stop-latched), D104 (harvest-records), D107 (short-linked-paths), D110 (reply-after-the-card), D113 (short-card), D173 (read-dated-to-plan)), so one note covers them.
    - note: from range 3's stop: D12 (state-line-when-moved) is recorded as built and approved at step 8's pause, with `state: <dir>` opening every turn's context under a moved root, not only a session's first, because the turn hook cannot tell a first prompt from a later one and a driver's headless call is one prompt per session.
    - note: D14 (dispatched-build) is how this build was run and is not recorded. The spec's constraints are this build's own and are cited by slug, never as plumbbob's C numbers.
    - note: the text `keyframes.md` needs is written out in the agent's report for the stop card: D17 (two-planes), M2 (lib), M6 (record), and one line per new decision in the form the file keeps. The build edits nothing there (C11 (keyframes-stay)).
13. [x] test: the upgrade matrix
    - seam: `test/integration/upgrade-matrix.test.ts`
    - proof: `pnpm vitest run test/integration/upgrade-matrix.test.ts` passes; each case drives `node src/cli.ts` in a temp repo and asserts `git status`, each file's final home, and that no file's content changed
    - model: sonnet (cases from a list, each a few commands)
    - note: the spec's eight cases: an old tracked session mid-step; an old flat local session with the blanket line; a linked worktree beside a main checkout with tracked builds; a repo whose own ignore file covers `.plumbbob/`; a repo that tracks `.plumbbob/.gitignore`; two builds switched with `use`, each with its own detail file; a moved root; a moved root pointed at another repo's session.
    - note: three more from the research: a repo at rest holding flat `TURN`, `PROMPT` and `RELAY` and no `STATE`; `start --local` beside a lone tracked build; an old session whose first verb after the upgrade is `checkpoint`. The old layouts are written by hand, since the source CLI no longer writes them.
    - note: three more from the questions settled on 2026-12-12: a moved root pointed at another worktree of the same repo (D10 (guard-by-baseline)); control files present in both layouts, left where they are and reported by `doctor` (D17 (two-layouts-reported)); a tracked `.plumbbob/.gitignore` with no `.state/` line, where a landed step's commit holds no control file (D18 (stage-around-uncovered)).
14. [ ] test(evals): the sweep and the live run
    - seam: `docs/evals/`
    - proof: the build output is rebuilt (`pnpm build`) before anything runs; the latched sweep is run once on an idle machine and its receipt lands in `docs/evals/`, with any contract that fell named beside its number at its last receipt; one headless plan-then-build run with `PLUMBBOB_STATE_DIR` outside the worktree answers Q1 (add-dir-live), with and without `--add-dir`; and one full `pnpm check` is green
    - model: the session runs it; no sub-agent
    - note: the live run names its permission mode and tries two, `acceptEdits` and `bypassPermissions`, because the docs say the flag's need turns on the mode. It also confirms the variable reaches a Bash tool call and both kinds of hook, which the docs imply and do not state. Pin `PATH` to this checkout's `bin/` first, or the run calls the installed CLI.
    - note: the receipt names what in the upgrade matrix was a surprise. If the run disagrees with `docs/drivers.md`, the page is corrected in this step.
    - note: from range 4's stop (P8, blocker): under a state dir that holds another repo's session, the turn hook still ticks that session's `TURN` and `MARK`, since the guard needs a git call the hooks may not make (C6 (hooks-never-wedge)). `docs/drivers.md` says so in one line, beside what the guard refuses.
15. [x] fix(start): a moved root keeps a finished record
    - seam: `src/verbs/start.ts`, `src/lib/sidecar.ts`, `src/verbs/__tests__/start.test.ts`, `test/integration/state-dir.test.ts`, `rules/one-sidecar-root.yml`, `rules/no-gitignore.yml`, `src/verbs/__tests__/status.test.ts`, `src/verbs/__tests__/turn.test.ts`, `test/integration/eval-helpers.test.ts`, `src/verbs/__tests__/evidence.test.ts`, `docs/drivers.md`
    - proof: `pnpm vitest run test/integration/state-dir.test.ts src/verbs/__tests__/start.test.ts` passes; with `PLUMBBOB_STATE_DIR` set and a finished record in `local/`, `start` refuses before any write, names the record's path, and leaves every file byte for byte (D4 (local-in-its-folder), C2 (nothing-lost)); with the variable unset a second `start --local` still writes over a finished record as before
    - model: sonnet (one refusal before the writes, and a sweep of citations)
    - note: from range 4's stop (P5, blocker): `start.ts` writes `checkpoints`, `intent.md` and `build-log.md` into `local/` unconditionally, and `stateDirProblem` returns null when no session is open, so a reused state dir loses the last task's record. The refusal sits before the first write and names the remedy: move or remove the old record. `docs/drivers.md` gains the line.
    - note: from range 4's stop (P10, blocker): the build's own decision numbers are now recorded as D174 to D192, so `rules/one-sidecar-root.yml`'s message (`D1 (one-root)` → D174), `rules/no-gitignore.yml` ("the decision that revises D33" → D176 (ignore-in-the-sidecar)), and the test titles that cite D10, D12, D17 and D19 (→ D183, D185, D189, D191, slugs kept) are renumbered. The `refs` scanner skips these, so read each by hand.

## Build order

15, 13, 14

## Build ranges

Drive it with `/plumbbob:run`, a range at a time. The model on each range is the sub-agents'; the session that dispatches them stays on its own (D14 (dispatched-build)).

1. `/plumbbob:build 1`, **stop:** at step 1's pause, read the two root helpers and the rule before thirteen steps build on them
   - model: opus
2. `/plumbbob:build 6,2-5`, **stop:** review the layout as it landed (`.state/`, the ignore file, `local/`, the detail beside its build, the hooks), hear how step 3 answered Q5 (check-folder-ignore), see what the read against C2 (nothing-lost) found, and answer Q2 (card-links-under-a-moved-root) before step 8 builds on it
   - model: opus
   - note: step 6 builds first, on sonnet; steps 2 to 5 follow one at a time, each on the last one's commit (C13 (sidecar-serial)). Once step 5's work is ready and before the range stops, one read-only sonnet agent reads the migrations of steps 2 to 5 against C2 (nothing-lost).
3. `/plumbbob:build 7-8`, **stop:** review `PLUMBBOB_STATE_DIR` and where it shows, before the skills and the docs describe it
   - model: opus
4. `/plumbbob:build 9-12`, **stop:** read the words, see what the two reviewers found, and apply the `keyframes.md` text step 12 wrote out
   - model: opus
   - note: steps 9, 10 and 11 are built side by side, each in its own worktree; step 12 follows alone.
5. `/plumbbob:build 15,13-14`, **stop:** the final read: the upgrade matrix, the sweep's receipt beside the last one, and what the live run showed for Q1 (add-dir-live); then `/plumbbob:finish`
   - model: sonnet
   - note: step 13's agent is on sonnet; step 14 is the session's own, on an idle machine.

## Building it

The work is mostly serial, because steps 1 to 5 and 7 all edit `src/lib/sidecar.ts`. Sub-agents earn their place in the words and in the checking, where the files are disjoint.

| Phase | Range | Agents | Model | Work |
| ----- | ----- | ------ | ----- | ---- |
| 1 | 1 | one | opus | step 1 |
| 2 | 2 | one | sonnet | step 6, first |
| 3 | 2 | one at a time | opus | steps 2 to 5, each on the last one's commit |
| 3, at its end | 2 | one | sonnet | a read of the migrations in steps 2 to 5 against C2 (nothing-lost) (read-only), its findings on range 2's stop card |
| 4 | 3 | one at a time | opus | steps 7 and 8 |
| 5 | 4 | three in parallel, each in a worktree | opus, sonnet, sonnet | steps 9, 10, 11 |
| 6 | 4 | three in parallel | sonnet | a hunt for any `.plumbbob` literal left in `src/`, `hooks/` and `skills/` (read-only); a second read of every migration against C2 (nothing-lost), for what steps 7 and 8 added (read-only); step 13, drafted in its own worktree |
| 7 | 4, then 5 | one, then none | opus | step 12; then, in range 5, step 13 lands and the session runs step 14 |

The rules every agent is given:

- It is handed the spec, its step with the step's notes, the commit to start from, and what the steps before it changed.
- It runs no plumbbob verb in this repo, makes no commit, and touches nothing under this repo's `.plumbbob/` (C12 (installed-cli-drives)). A hand-run check is `node src/cli.ts` in a `mktemp -d` repo (C8 (dogfood-in-a-temp-repo)).
- It runs `pnpm check --only types,lint,struct` while it works (C14 (agents-check-narrow)). An agent working alone in the main checkout may also run the vitest files it changed. An agent in a worktree runs the narrow check alone, as `./node_modules/.bin/checkride --only types,lint,struct` against a linked `node_modules`.
- A worktree is made outside the repo, since `.claude/` is not ignored here and a worktree under it would be staged by the next checkpoint.

What the session does: `plumbbob build N` before it dispatches; reads the agent's report and the diff; lifts a worktree's diff into the main checkout as a patch; runs the full `pnpm check` with no agent running, which is the checkpoint's own gate; writes the detail file; lands the step. A red check goes back to an agent. The session fixes nothing by hand.

Phase 6 crosses a stop, so two rules hold it. The two reviewers read steps 9 to 11 joined in a scratch worktree before any of the three lands, and a finding goes back to its step's agent; a finding against a step that has already landed is parked with a lean for the range's stop. Step 13's test is drafted during phase 6 and held in its worktree; nothing of it lands until Rob types the run for range 5.

## Open questions

- **Q1 (add-dir-live)**: Can a headless run write to a state dir outside its worktree?, *deferred:* 2026-12-12, until step 14's live run, with and without --add-dir
  - *plain:* The model writes `intent.md` and the detail file with its file tools, so a host that refuses a write outside the working directory makes `--add-dir <state dir>` a requirement on every driver. Claude Code's docs, read 2026-12-12, say the answer turns on the permission mode: `acceptEdits` approves edits only inside the working directory and the added ones, a headless run denies anything that would prompt, and `bypassPermissions` skips the prompt.
  - *lean:* Expect the flag to be needed under `acceptEdits` and not under `bypassPermissions`. Document it as required, and let step 14's run confirm, with and without the flag, in both modes.
- **Q2 (card-links-under-a-moved-root)**: How does a card link to a state file under a moved root?, *resolved:* 2026-12-12, the path as given in `PLUMBBOB_STATE_DIR` joined to the file; Rob took the lean at range 2's stop, as D19 (state-paths-as-given)
- **Q3 (card-links-for-the-chat)**: Should `handoff` re-aim the Summary's relative links to the repo root when it renders the card?, *resolved:* 2026-12-12, no; Rob took the lean, and the module is deleted, as D5 (detail-beside-intent)
- **Q4 (keep-local-on-an-open-session)**: What replaces the blanket line `start --local` writes on an open tracked session?, *resolved:* 2026-12-12, `builds/<slug>/` joins the ignore file; Rob took the lean, as D13 (keep-local-ignores-the-build)
- **Q5 (check-folder-ignore)**: Who keeps `.check/` out of commits without `info/exclude`?, *resolved:* 2026-12-12, nobody: plumbbob ignores nothing at the repo root and writes its own check output under `.state/check/`; step 3 built it on Rob's direction and he confirmed it at range 2's stop, as D20 (check-output-under-state)
- **Q6 (evidence-home)**: Does a step's evidence stay beside its build or move under `.state/`?, *resolved:* 2026-12-12, it stays beside the build; Rob took the lean, as D15 (evidence-beside-the-build)
- **Q7 (json-card-paths)**: May a path inside `status --json`'s card text follow its file?, *resolved:* 2026-12-12, yes; Rob took the lean, as D16 (json-keys-frozen)
- **Q8 (guard-same-repo)**: How does the guard tell two worktrees of one repo apart?, *resolved:* 2026-12-12, the branch `HEAD` names is recorded at `start` and compared; Rob took the lean, as a clause of D10 (guard-by-baseline)
- **Q9 (older-cli-on-a-moved-session)**: What does a person see when an older plumbbob meets a moved session?, *resolved:* 2026-12-12, a `doctor` row and no merge; Rob took the lean, as D17 (two-layouts-reported)
- **Q10 (migration-read-at-range-2)**: When is the migration read against C2 (nothing-lost)?, *resolved:* 2026-12-12, at the end of range 2 and again in phase 6; Rob took the lean, as a row in `## Building it` and a clause in range 2's stop
- **Q11 (tracked-ignore-and-staging)**: What keeps `.state/` out of a commit in a repo that tracks its own `.plumbbob/.gitignore`?, *resolved:* 2026-12-12, staging goes around the uncovered paths; Rob took the lean, as D18 (stage-around-uncovered)
- **Q12 (second-local-start)**: What does `start --local` do with the record a finished local session left in `local/`?, *resolved:* 2026-12-12, it writes over it, as today, and a tracked `start` beside it stays tracked; Rob took the lean, as a clause of D4 (local-in-its-folder)

## Verdicts

*(Filled in as spikes and forks resolve.)*

## Source

`research/22-one-folder-for-the-state.md`, quoted whole as written on 2026-12-12. Where it and the plan above disagree, the plan is what the build follows; `research.md` says what moved and why.

> # One folder for the state
>
> A spec for a build to run later, written 2026-12-12 from issue #16 and from runciter's
> build, where a PlumbBob builder runs one move per headless run in a task's worktree.
> It carries three pieces of work that pass through one seam: every control file moves
> into one hidden folder, the ignores move out of the shared gitdir into the sidecar
> itself, and an environment variable lets a driver put the whole sidecar somewhere
> else. It takes over wave 2 of `research/13-detail-beside-its-build.md` (the detail
> file beside its build) and makes that spec's wave 1 unnecessary. Read it whole before
> planning; it is not a plan.
>
> ## What was found (2026-12-12)
>
> - **`start --local` leaks across worktrees.** It writes `.plumbbob/` to
>   `info/exclude`, and from a worktree `git rev-parse --git-path info/exclude` resolves
>   to the main checkout's file. One local session in one worktree hides `.plumbbob/` in
>   every checkout of the repo. Reproduced in a throwaway repo; runciter saw it in
>   fascicle the same day and parked it in its build log.
> - **An exclusion that names an ignored path fails.** `git add -A -- .
>   ':(exclude).plumbbob'` exits 1 once the folder is ignored whole, though it stages the
>   rest. Runciter's uncommitted change to `src/git/commit.ts` works around it by staging
>   `.` and resetting the tool paths.
> - **A self-ignoring file fixes both, in the tree.** One untracked `.plumbbob/.gitignore`
>   that lists itself, `.state/`, `local/`, `settings.local.json`, and
>   `builds/*/detail.md` was tested in a worktree of a repo that tracks `.plumbbob/`:
>   `git status` showed only the new build's `intent.md` and the work, the exclusion
>   pathspec exited 0, the main checkout saw nothing, and `info/exclude` was untouched.
> - **The control files are scattered.** Nine sit flat in `.plumbbob/` (`STATE`, `TURN`,
>   `GRANT`, `RUN`, `PROMPT`, `INVOKED`, `RELAY`, `detail.md`, `settings.local.json`) and
>   ten more sit inside each build folder beside the record (`STEP`, `SEAM`, `SPIKE`,
>   `TICK`, `PAUSE`, `STOP`, `MARK`, `BASE`, `handoff.json`, `evidence/`). Each needs its
>   own line in `CONTROL_EXCLUDES` (`src/lib/sidecar.ts:1432`), and Rob finds them noisy
>   in the editor during ordinary work.
> - **The folder's name is typed in more than one place.** `src/lib/sidecar.ts:27` and
>   `src/lib/settings.ts:35` each hold a `DIRNAME`; `src/lib/agents.ts:528`,
>   `src/lib/intent.ts:318`, and `src/verbs/doctor.ts:332` and `:396` type the literal;
>   `hooks/post-edit.sh` and `hooks/pre-bash-commit.sh` find the repo root by walking up
>   to `.plumbbob/STATE`; about 80 source lines and 38 skill lines print the path in
>   prose.
> - **A state dir outside a sandbox cannot be reached.** The model writes `intent.md`
>   and the detail file itself, and every verb and hook is a child of the model's
>   session. Under volley's wall the state must be inside it: in the tree, or on a second
>   root the driver grants. Volley's own state root is denied to every seat (volley C12
>   (hidden-holdout)), so a granted root is a sibling of it, never a child.
> - **Runciter reads one thing.** Its shim runs `plumbbob start --local` and
>   `plumbbob status --json` from its own process and reads nothing else, so a layout
>   change inside `.plumbbob/` does not reach it.
>
> ## Frame
>
> - **Problem:** the files a person reads and the files only the machine reads share two
>   folders, the ignores that keep the second kind out of git live in a file every
>   worktree shares, and a driver has no way to keep a task's session off the task's
>   tree.
> - **Smallest thing that solves it:** one function names the sidecar's root. Under it,
>   machine-only files live in `.state/` and a person's files stay in sight: the record
>   in `builds/<slug>/`, the detail file beside it, the settings at the root. One
>   untracked, self-ignoring `.plumbbob/.gitignore` replaces every `info/exclude` line.
>   `PLUMBBOB_STATE_DIR` moves the root, and nothing else changes with it.
> - **Done looks like:** a tracked build's folder holds only what rides the PR plus
>   `detail.md`; `.plumbbob/` at rest shows `settings.json`, `builds/`, and one dimmed
>   `.state/`; plumbbob writes nothing to `info/exclude` in either layout; a `--local`
>   session in a worktree leaves every other checkout alone and leaves `git status`
>   clean; a session caught mid-step by the upgrade lands its step with nothing lost;
>   with `PLUMBBOB_STATE_DIR` set, the worktree holds only the work and every verb, hook,
>   and skill finds the session; with it unset, no test of today's behavior changes
>   except where it names a moved path; `pnpm check` is green.
> - **Explicitly NOT doing:** changing the state's format; a `--state-dir` flag (no later
>   verb could find what it set); a state dir inside the work tree; any change to
>   `status --json`; changes in runciter, volley, or hank; editing any existing build
>   record or eval receipt; a version bump or CHANGELOG entry.
>
> ## Architecture sketch
>
> ```text
> tracked layout                                  --local layout
> .plumbbob/                                      .plumbbob/
>   .gitignore            (untracked, lists       .gitignore          (the same file)
>                          itself and the rest)   local/
>   settings.json         (tracked)                 intent.md build-log.md checkpoints
>   settings.local.json   (ignored, a person's)     detail.md
>   builds/<slug>/                                .state/
>     intent.md build-log.md checkpoints            STATE TURN GRANT RUN PROMPT INVOKED RELAY
>     stats.json reports  (tracked)                 STEP SEAM SPIKE TICK PAUSE STOP MARK BASE
>     detail.md           (ignored, a person's)
>   .state/               (ignored, the machine's)
>     STATE TURN GRANT RUN PROMPT INVOKED RELAY
>     builds/<slug>/
>       STEP SEAM SPIKE TICK PAUSE STOP MARK BASE handoff.json evidence/
>
> PLUMBBOB_STATE_DIR=<dir outside the work tree>
>   <dir>/local/ and <dir>/.state/, as --local; no ignore file; the repo's own
>   .plumbbob/settings.json and .plumbbob/agents/ are still read where they are
> ```
>
> The rule that sorts a file: a person reads or edits it, so it stays in sight; only the
> CLI and the hooks touch it, so it goes in `.state/`.
>
> ## Waves
>
> | Wave | Steps | What lands |
> | ---- | ----- | ---------- |
> | 1. The seam | 1 | one root function, no behavior change |
> | 2. The layout | 2 to 6 | `.state/`, the ignore file, `--local` in `local/`, the detail beside its build, the hooks |
> | 3. The state dir | 7 to 8 | `PLUMBBOB_STATE_DIR`, and where it shows |
> | 4. The words | 9 to 12 | the skills, the notices, the docs, the decisions |
> | 5. The proof | 13 to 14 | the upgrade matrix, the sweep and the live run |
>
> Wave 1 goes first and alone because every later step edits `src/lib/sidecar.ts`, and
> a step that moves a file is small only once nothing else types the folder's name.
> Wave 3 goes after wave 2 so the skills and the hooks change once, and it sits last
> among the code so it can be cut if [Q1 (add-dir-live)](#q1) goes badly. The ranges to
> stop at: after step 1, after step 6, after step 8, after step 12.
>
> ## Decisions
>
> - <a id="d1"></a>**D1 (one-root)**: `sidecarRoot(root)` is the only place the sidecar's location is decided, and no other string in `src/` or `hooks/` joins `.plumbbob` to a path, *because* two `DIRNAME` constants and six literals are what make moving the folder a sweep instead of a line.
> - <a id="d2"></a>**D2 (machine-files-hidden)**: every file only the CLI and the hooks touch lives under `.state/`, a build's markers at `.state/builds/<slug>/`; files a person reads or edits (`settings.json`, `settings.local.json`, the record, `detail.md`) stay where a person looks, *because* nineteen control files across two folders are the noise Rob named, and the sort by reader is a rule a new file can be placed by. The name is `.state`, not `state`, because `.plumbbob/STATE` already exists and macOS folds case.
> - <a id="d3"></a>**D3 (ignore-in-the-sidecar)**: plumbbob keeps one untracked `.plumbbob/.gitignore` that lists itself and each ignored path, and writes nothing to `info/exclude`, *because* that file is shared by every worktree, so a line written for one session governed all of them, while a file inside the worktree governs only its own. It is never committed, so nothing is imposed on the repo, which is the reason plumbbob D33 (info-exclude) gave; this revises D33's mechanism and keeps its reason.
> - <a id="d4"></a>**D4 (local-in-its-folder)**: a `--local` session keeps its record in `.plumbbob/local/` and its markers in `.state/`, seeds no `settings.json`, and ignores only what it wrote, *because* a blanket ignore of `.plumbbob/` hid a repo's tracked builds, and a local session must be able to sit in a repo that tracks the folder.
> - <a id="d5"></a>**D5 (detail-beside-intent)**: the detail file lives beside its build's `intent.md` (`builds/<slug>/detail.md`, or `local/detail.md`), ignored and in sight, *because* a person follows a link to it during a build and it describes one build; a session that holds several builds through `use` could read another build's detail while it was flat (the comment above `waitingCard` in `src/verbs/handoff.ts` says so). Carried from research/13, with its D5 (links-as-written): `checkpoint` and `harvest` copy links as written and `src/lib/links.ts` is deleted, which retires plumbbob D116 (links-re-rooted).
> - <a id="d6"></a>**D6 (move-on-first-verb)**: a session in the old layout is moved by the first verb that runs: each control file to its new path when the destination is absent, never over a file that is there, *because* one layout per reader keeps every reader simple, and a move that cannot overwrite cannot lose a park line or a stamp (plumbbob C4 (never-destroy)). The shell hooks read the new path and then the old, since a hook can fire before any verb has run.
> - <a id="d7"></a>**D7 (old-lines-stay)**: lines an earlier plumbbob wrote to `info/exclude` are left alone, except the blanket `.plumbbob/` line, which `doctor` reports and `doctor --migrate` removes, *because* the per-file lines ignore paths nothing writes any more, while the blanket line is the leak itself and would hide the new layout's tracked folders.
> - <a id="d8"></a>**D8 (state-dir-env)**: `PLUMBBOB_STATE_DIR` moves the sidecar root for every verb and hook; a relative value resolves against the repo root, a missing directory is created, a value inside the work tree is refused, and a session under it is a `--local` session, *because* an environment variable is the one setting a driver can hand to the shim's calls, the model's session, and the hooks at once, nothing outside the repo can be tracked, and a path inside the tree reopens the question of who ignores it.
> - <a id="d9"></a>**D9 (settings-stay-home)**: with the root moved, `.plumbbob/settings.json`, `settings.local.json`, and `.plumbbob/agents/` are still read from the repo, and `start` writes none of them, *because* the check command and `contractPaths` are the team's and belong to the code, not to one task's session.
> - <a id="d10"></a>**D10 (guard-by-baseline)**: a verb that finds a session under `PLUMBBOB_STATE_DIR` whose baseline commit is not in this repo refuses and names both, *because* a state dir pointed at the wrong repo would otherwise land one task's steps on another's tree, and a commit is the one fact that reads the same from the host and from inside a container, where an absolute path would not.
> - <a id="d11"></a>**D11 (path-printed-not-composed)**: the model never composes a state path: `status`, the build ending, `handoff`'s footer, and the refusals print the resolved path, and the skills say "the detail file, at the path the build ending prints", showing the default form once, *because* a literal path in ten skills is right only while there is one path. Carried from research/13.
> - <a id="d12"></a>**D12 (state-line-when-moved)**: `status` and the turn hook's first line of a session print `state: <dir>` only when the root is not the default, *because* a line renders when it says something new, and a moved root is the one fact a person or a model cannot see from the tree.
>
> ## Constraints
>
> - <a id="c1"></a>**C1 (no-new-deps)**: no new dependency of any kind.
> - <a id="c2"></a>**C2 (nothing-lost)**: no migration deletes or overwrites a control file, a park line, or a detail file; the most an upgrade costs is a move (plumbbob C4 (never-destroy)).
> - <a id="c3"></a>**C3 (additive-git)**: nothing rewrites the index or history; `doctor` prints `git rm --cached` where a control file is already tracked (plumbbob C5 (additive-git)).
> - <a id="c4"></a>**C4 (tracked-ignore-is-theirs)**: a repo that tracks its own `.plumbbob/.gitignore` keeps it untouched; `doctor` names the lines it lacks.
> - <a id="c5"></a>**C5 (status-json-stays)**: `plumbbob.status/1` gains and loses nothing; runciter parses it.
> - <a id="c6"></a>**C6 (hooks-never-wedge)**: the hooks keep exiting 0 and gain no git call beyond the one that finds the repo root when the variable is set.
> - <a id="c7"></a>**C7 (records-stay-put)**: no file under `.plumbbob/builds/` in this repo and no receipt under `docs/evals/` is edited.
> - <a id="c8"></a>**C8 (dogfood-in-a-temp-repo)**: hand-run checks use `node src/cli.ts` in a `mktemp -d` repo, never a stale `dist/` and never this repo's live session.
> - <a id="c9"></a>**C9 (no-release)**: no version bump and no CHANGELOG entry; the release is cut by hand with `/version`.
> - <a id="c10"></a>**C10 (house-voice)**: authored prose follows `docs/voice/` with no em-dash, and every citation carries its slug.
> - <a id="c11"></a>**C11 (keyframes-stay)**: `keyframes.md` is not edited by the build; the changes it needs are proposed to Rob in step 12.
>
> ## Open questions
>
> - <a id="q1"></a>**Q1 (add-dir-live)**: does a headless `claude -p` write the detail file under a state dir outside its working directory without `--add-dir`, and with it? *resolve by:* one live run in step 14
>   - *plain:* The model writes `intent.md` and the detail file with its file tools. If the host refuses a write outside the working directory, every driver must pass `--add-dir <state dir>`, and the docs must say so in the first paragraph.
>   - *lean:* expect it to need the flag; document the flag as required and let the run confirm.
> - <a id="q2"></a>**Q2 (card-links-under-a-moved-root)**: when the root is moved, how does a card link to a state file and to a work file? *resolve by:* ask
>   - *plain:* Links to work files can stay relative to the repo root. A link to the detail file has no relative form from the repo once it lives elsewhere, and an absolute path differs between a container and its host.
>   - *lean:* print the path as given in `PLUMBBOB_STATE_DIR` joined to the file, and say in the docs that it is the view of whoever ran the verb.
> - <a id="q3"></a>**Q3 (card-links-for-the-chat)**: research/13's Q1, unchanged: should `handoff` re-aim the Summary's relative links to the repo root when it renders the card? *resolve by:* ask
>   - *lean:* no; delete the module per [D5 (detail-beside-intent)](#d5).
> - <a id="q4"></a>**Q4 (keep-local-on-an-open-session)**: `start --local` typed on an open tracked session writes the blanket line today (`keepLocal`, `src/verbs/start.ts`). What replaces it? *resolve by:* ask
>   - *lean:* add `builds/<slug>/` to the ignore file, so that one build stays untracked where it is and nothing moves mid-plan.
>
> ## Steps
>
> 1. [ ] refactor(sidecar): one root for every path, **done when:** `sidecarRoot(root)` in `src/lib/sidecar.ts` is the one place `.plumbbob` is joined to the repo root; `src/lib/settings.ts`, `src/lib/agents.ts` (the repo side only; `~/.plumbbob/agents` keeps its literal), `src/lib/intent.ts`, and `src/verbs/doctor.ts` call it or a helper built on it; an ast-grep rule under `rules/` refuses a new `join(` on the literal outside `sidecar.ts`; no test's expected output changes; and `pnpm check` is green
>    - seam: `src/lib/sidecar.ts`, `src/lib/settings.ts`, `src/lib/agents.ts`, `src/lib/intent.ts`, `src/verbs/doctor.ts`, `rules/`
>    - model: opus (a refactor whose proof is that nothing moved)
> 2. [ ] feat(sidecar): the machine's files under `.state/`, **done when:** `controlDir(root)` and `markerDir(root, slug?)` resolve the nineteen control paths per [D2 (machine-files-hidden)](#d2), leaving `detail.md` and `settings.local.json` for later steps; `migrateLayout(root)` runs at the top of every verb, moves each old-path control file whose destination is absent, and is a single `existsSync` when there is nothing to move; tests cover a session moved mid-step with `STEP`, `SEAM`, `GRANT`, and `TURN` present, and a destination already there, which is left as it is; and `pnpm check` is green
>    - seam: `src/lib/sidecar.ts`, `src/cli-core.ts`, the tests that name a marker's path
>    - model: opus (every marker's path, with a migration that must not lose one)
> 3. [ ] feat(ignore): one self-ignoring file in the sidecar, **done when:** `writeIgnores(root)` writes `.plumbbob/.gitignore` with itself, `.state/`, `settings.local.json`, and `builds/*/detail.md`, adds a missing line and never removes one; `start`, `setup`, and the three verbs that call `refreshExcludes` today call it instead; `excludeControl`, `excludeSidecar`, and `CONTROL_EXCLUDES` are gone and nothing writes `info/exclude`; `rules/no-gitignore.yml` allows the name in `sidecar.ts` alone and its message cites the new decision; a repo that tracks `.plumbbob/.gitignore` is left alone and `doctor` names the missing lines ([C4 (tracked-ignore-is-theirs)](#c4)); a repo whose own ignore file covers `.plumbbob/` still gets today's record-only notice; a test in a linked worktree shows the main checkout's `git status` unchanged; and `pnpm check` is green
>    - seam: `src/lib/sidecar.ts`, `src/verbs/start.ts`, `src/verbs/setup.ts`, `src/verbs/checkpoint.ts`, `src/verbs/finish.ts`, `src/verbs/agent.ts`, `src/verbs/doctor.ts`, `rules/no-gitignore.yml`, their tests
>    - model: opus (git plumbing, and the reversal of a rule)
> 4. [ ] feat(start): a local session in its own folder, **done when:** `start --local` writes its record to `.plumbbob/local/`, its markers to `.state/`, adds `local/` to the ignore file, seeds no `settings.json`, and leaves `git status` clean in a fresh repo and in a repo that tracks `.plumbbob/`; `artifactDir` returns `local/` for a session with no cursor; `doctor` reports an old flat local session and the blanket `info/exclude` line, and `doctor --migrate` moves the first into `local/` and removes the second ([D7 (old-lines-stay)](#d7)); [Q4 (keep-local-on-an-open-session)](#q4) is answered and built; and `pnpm check` is green
>    - seam: `src/verbs/start.ts`, `src/lib/sidecar.ts`, `src/verbs/doctor.ts`, their tests
>    - model: opus (a layout change with a migration and an open question)
> 5. [ ] feat(detail): the detail beside its build, **done when:** research/13's steps 4 to 6 hold on the new layout: `detailPath(root, slug?)` and `clearDetail` resolve through `artifactDir`; every reader and writer in `checkpoint`, `handoff`, `harvest`, and `turn` uses it; the footer, the refusals, the turn nudge, and the build ending print the resolved path; `src/lib/links.ts` and its test are deleted and a checkpoint test shows `intent.md#d5` landing in the log as written; a flat `.plumbbob/detail.md` left by an earlier plumbbob is moved by `migrateLayout` into the active build's folder unless one is there; `docs/presentation.md` shows the new foot; and `pnpm check` is green
>    - seam: `src/lib/sidecar.ts`, `src/verbs/checkpoint.ts`, `src/verbs/handoff.ts`, `src/verbs/harvest.ts`, `src/verbs/turn.ts`, `src/verbs/build.ts`, `src/lib/links.ts`, `docs/presentation.md`, the tests and fixtures that pin the path
>    - model: opus (one path through four verbs, pinned by inline expected strings)
>    - note: research/13 lists the lines; they have drifted since 2026-11-04, so find them again by name.
> 6. [ ] fix(hooks): the shell hooks read the new layout, **done when:** `hooks/post-edit.sh` and `hooks/pre-bash-commit.sh` find the session at `.plumbbob/.state/STATE` and then at `.plumbbob/STATE`, and read `STEP` from `.state/builds/<slug>/` and then from the build folder; their tests cover both layouts; both still exit 0 on every path
>    - seam: `hooks/post-edit.sh`, `hooks/pre-bash-commit.sh`, their tests
>    - model: sonnet (two lookups, each with a fallback)
> 7. [ ] feat(state-dir): `PLUMBBOB_STATE_DIR` moves the root, **done when:** `sidecarRoot` returns the variable's value when set, resolved per [D8 (state-dir-env)](#d8); a value inside the work tree is refused by every verb with a notice naming the path; `start` under it opens a local session, creates the directory, and writes no ignore file and no settings; settings and agents are read from the repo ([D9 (settings-stay-home)](#d9)); the baseline guard refuses a session from another repo ([D10 (guard-by-baseline)](#d10)); both shell hooks take the repo root from `git rev-parse --show-toplevel` and the state from the variable when it is set; a test runs `start`, `build`, `checkpoint`, `handoff`, `status`, and `finish` with the variable set and shows the worktree holding only the work; and the same suite with it unset is unchanged
>    - seam: `src/lib/sidecar.ts`, `src/lib/settings.ts`, `src/lib/git.ts`, `src/verbs/start.ts`, `hooks/`, their tests
>    - model: opus (the feature itself, and the guard)
> 8. [ ] feat(status): say where the state is when it has moved, **done when:** `status` and the session's first turn line print `state: <dir>` only under a moved root ([D12 (state-line-when-moved)](#d12)); card links follow the answer to [Q2 (card-links-under-a-moved-root)](#q2); `status --json` is byte-identical with the variable set and unset apart from values it already carried; and the anatomy reader in `test/evals/helpers/` files the new line where it belongs
>    - seam: `src/verbs/status.ts`, `src/verbs/turn.ts`, `src/verbs/handoff.ts`, `test/evals/helpers/`, their tests
>    - model: opus (card lines, which the eval reader parses)
> 9. [ ] fix(skills): the skills name no state path of their own, **done when:** the ten skill files that write `.plumbbob/` paths say where the CLI prints each one ([D11 (path-printed-not-composed)](#d11)), with the default form shown once per skill; the build skill's link rule says a link is written from the build folder; `docs/skills-reference.md` matches; `test/contract/skills.test.ts` is green
>    - seam: `skills/*/SKILL.md`, `skills/plan/agents.md`, `docs/skills-reference.md`, `test/contract/skills.test.ts`
>    - model: opus (model-facing instructions, where one loose word is a behavior)
> 10. [ ] fix(notices): notices and remedies print the resolved path, **done when:** each of the roughly 80 source lines that print `.plumbbob/...` in a notice, a remedy, or help text builds it from the root helper, or is help text that names the default and says so; no test pins a literal the helper would now print differently
>     - seam: `src/verbs/*.ts`, `src/lib/check.ts`, `src/cli-core.ts`, their tests
>     - model: sonnet (a sweep with one helper)
> 11. [ ] docs: the layout, the ignore file, and the state dir, **done when:** `docs/state-and-git.md` shows the two layouts and the sort by reader, and retires its `info/exclude` passages; `docs/cli-reference.md` documents `PLUMBBOB_STATE_DIR`, the `--add-dir` requirement from [Q1 (add-dir-live)](#q1), and the rule that the directory must be reachable from wherever the model runs; a short page for drivers covers a granted root under a sandbox and the sibling rule beside volley's state root; `docs/troubleshooting.md` covers the blanket line and the upgrade; the lessons under `docs/learn/`, `docs/architecture.md`, `docs/glossary.md`, and `site/` name the new paths; the receipts under `docs/evals/` are untouched
>     - seam: the files named
>     - model: sonnet (a path sweep, with two pages of new prose read against `docs/voice/`)
> 12. [ ] docs(decisions): record the layout and the state dir, **done when:** `docs/decisions.md` records [D1 (one-root)](#d1) to [D12 (state-line-when-moved)](#d12) as the next free numbers, 174 upward; plumbbob D33 (info-exclude), D81 (detail-file), and D116 (links-re-rooted) each carry a dated revision or retirement note; the text that `keyframes.md` needs for D17 (two-planes) and M2 is written out for Rob to apply; `pnpm exec keyframes check --strict` is green
>     - seam: `docs/decisions.md`
>     - model: opus (the decision register, weighed against the log's own history)
> 13. [ ] test: the upgrade matrix, **done when:** one integration file drives `node src/cli.ts` through each case in a temp repo and asserts `git status`, the files' final homes, and that no file's content changed: an old tracked session mid-step; an old flat local session with the blanket line; a linked worktree beside a main checkout with tracked builds; a repo whose own ignore file covers `.plumbbob/`; a repo that tracks `.plumbbob/.gitignore`; two builds switched with `use`, each with its own detail file; a moved root; a moved root pointed at another repo's session
>     - seam: one new file under `test/`
>     - model: sonnet (cases from a list, each a few commands)
> 14. [ ] proof: the sweep and the live run, **done when:** `dist/` is rebuilt; the eval sweep is run once on an idle machine and its receipt lands in `docs/evals/`, with any contract that fell named beside its number at the last receipt; one headless plan-then-build run with `PLUMBBOB_STATE_DIR` outside the worktree answers [Q1 (add-dir-live)](#q1), with and without the flag; and one full `pnpm check` is green
>     - seam: `docs/evals/`
>     - model: the orchestrating session runs it; no sub-agent
>
> ## Building it with a workflow
>
> The work is mostly serial, because steps 1 to 5 and 7 all edit `src/lib/sidecar.ts`.
> Sub-agents earn their place in the words and in the checking, where the files are
> disjoint. No sub-agent runs on fable; the orchestrating session dispatches and reads
> results, and writes no code.
>
> | Phase | Agents | Model | Work |
> | ----- | ------ | ----- | ---- |
> | 1 | one | opus | step 1 |
> | 2 | one at a time | opus | steps 2 to 5, each on the last one's commit |
> | 3 | one | sonnet | step 6, beside step 5 if in its own worktree |
> | 4 | one | opus | steps 7 and 8 |
> | 5 | three in parallel, each in a worktree | opus, sonnet, sonnet | steps 9, 10, 11 |
> | 6 | three in parallel, read-only | sonnet | a hunt for any `.plumbbob` literal left in `src/`, `hooks/`, and `skills/`; step 13; a read of every migration against [C2 (nothing-lost)](#c2) |
> | 7 | none | | steps 12 (one opus agent) and 14 |
>
> Two rules for every agent. It runs `pnpm check --only types,lint,struct` while it
> works, and the full check runs once per phase from the orchestrating session, since
> the test slot times out under agent load. It is handed this spec, its step, and the
> commit to start from, and is told what the steps before it changed.
>
> ## Noticed, not in this build
>
> - Runciter can drop its staging workaround in `src/git/commit.ts` once this ships,
>   since the exclusion pathspec passes against a folder that is not ignored whole. Its
>   session probe, `existsSync(<worktree>/.plumbbob)`, is already wrong in a repo that
>   tracks the folder, where it finds a session that was never started; `status --json`
>   is the probe to use. To move the root it sets the variable on both shim calls and on
>   the run, and adds `--add-dir`.
> - Under volley's wall the in-tree layout is what applies. A granted root needs one more
>   bind mount (the shape of `run_state` in volley's `src/sandbox.ts`) and a line on the
>   allow side of the Seatbelt and Landlock profiles.
> - Zed dims an ignored folder and still lists it. A person who wants `.state/` gone
>   from the tree adds `**/.plumbbob/.state` to `file_scan_exclusions`; `setup` could
>   say so, which is a card-line question.
> - Research/13's wave 1 (excludes written before the session, refreshed in the loop, a
>   `doctor` section on them) has nothing left to harden once `info/exclude` is out of
>   use. Its one surviving idea is the `doctor` row for a control file git already
>   tracks, which step 3 keeps.
> - `abandon` and `revert` leave the detail file where it is; per-build placement
>   narrows a stale one to its own build and does not clear it.
