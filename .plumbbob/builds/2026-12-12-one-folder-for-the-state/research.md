Researched 2026-12-12 · pnpm-lock.yaml 07e0a98 · @ast-grep/cli 0.51.1, vitest 5.1.0, checkride 0.20.0

# Research · One folder for the state

The plan absorbs `research/22-one-folder-for-the-state.md`, whose "What was found"
section is the record of why this is the thing to build; that question is not asked
again here. Its sources are issue #16 and `research/13-detail-beside-its-build.md`,
which it takes over. What follows checks the spec against the world as it stands on
2026-12-12: git 2.50.1, Claude Code 2.1.336, and the tree at `fb05dc5`.

## Ecosystem

- From a linked worktree, `git rev-parse --git-path info/exclude` resolves to the main checkout's file, and a blanket `.plumbbob/` line there hides a new file in the main checkout's tracked `.plumbbob/builds/`.
  - source: a `mktemp -d` repo on git 2.50.1, 2026-12-12 (main checkout with a tracked `.plumbbob/`, one linked worktree)
  - changes: nothing; it confirms the spec's first finding
- An untracked `.plumbbob/.gitignore` listing `.gitignore`, `.state/`, `local/`, `settings.local.json` and `builds/*/detail.md` leaves `git status --untracked-files=all` in the worktree showing only the new build's `intent.md` and the work, `git add -A -- . ':(exclude).plumbbob'` exits 0, and the main checkout's status and `info/exclude` are untouched.
  - source: the same repo
  - changes: nothing; it confirms the mechanism D3 (ignore-in-the-sidecar) rests on
- With the blanket line in place the same exclusion pathspec exits 1 ("paths are ignored by one of your .gitignore files").
  - source: the same repo
  - changes: nothing; it confirms the spec's second finding
- `--add-dir` grants read and edit access, and a file edit there still follows the permission mode. In `claude -p` a call that needs approval is denied. `acceptEdits` approves edits only inside the working directory and the added ones, while `bypassPermissions` (`--dangerously-skip-permissions`) skips the prompt, so a write outside is not blocked unless `permissions.blockWritesOutsideWorkingDirectories` is set (Claude Code 2.1.314 and later).
  - source: <https://code.claude.com/docs/en/cli-reference>, <https://code.claude.com/docs/en/permission-modes>, <https://code.claude.com/docs/en/headless>, <https://code.claude.com/docs/en/permissions>, read 2026-12-12
  - changes: Q1 (add-dir-live): the answer depends on the permission mode, so step 14's run names its mode and tries two; step 11's page for drivers says which mode needs the flag
- `permissions.additionalDirectories` in a settings file does what `--add-dir` does, but an entry in a project's `.claude/settings.json` waits on the workspace trust dialog, which `claude -p` never shows. A user-level entry, `--settings '<json>'`, or the flag does not wait.
  - source: <https://code.claude.com/docs/en/settings-reference>, <https://code.claude.com/docs/en/permissions>
  - changes: a note on step 11: the page for drivers names the flag and the user-level key, and says the project-level key does not work headless
- A hook process inherits the environment of the `claude` process, apart from the `OTEL_*` exporter variables and whatever `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` strips. Claude Code also sets `CLAUDE_PROJECT_DIR` (the directory the session started in) for hooks. The docs imply and do not state that Bash tool calls inherit it too.
  - source: <https://code.claude.com/docs/en/hooks>, <https://code.claude.com/docs/en/env-vars>, <https://code.claude.com/docs/en/tools-reference>
  - changes: a note on step 14: the live run confirms `PLUMBBOB_STATE_DIR` reaches a Bash tool call and both hook kinds, since D8 (state-dir-env) rests on it and the docs stop short of saying so
- A settings `env` key writes each entry into the process environment of the session and its subprocesses, and in a project file most entries wait on workspace trust.
  - source: <https://code.claude.com/docs/en/env-vars>
  - changes: a note on step 11: a driver exports the variable on the process; the settings `env` key is named as the interactive alternative

## Record

- D26 (build-folders) and the `--local` clause of D17 (two-planes) say `start --local` keeps "the old fully untracked flat layout" under a whole-directory exclude. D4 (local-in-its-folder) replaces both, and the spec names only D17.
  - source: `docs/decisions.md:134`, `docs/decisions.md:161`
  - changes: step 12 gives D26 a dated revision note
- D117 (publish-on-the-card) describes `start --local` on an open session as writing the blanket exclude, and the card's record-only row comes from `buildFolderIgnored`, a `git check-ignore` probe on the build folder.
  - source: `docs/decisions.md:1649`, `src/lib/sidecar.ts:176`
  - changes: a note on step 4 (what the probe tests for a session in `local/`, and for a build kept local under Q4's answer); step 12 gives D117 a revision note
- D126 (setup-before-start) has `setup` append the control lines to `info/exclude`, D24 has `start` seed `settings.json`, and D22 (clean-baseline) lets an untracked settings scaffold pass the clean-tree test.
  - source: `docs/decisions.md:1832`, `docs/decisions.md:143`, `docs/decisions.md:138`
  - changes: a note on step 3 (a test that an untracked `.plumbbob/.gitignore` does not trip the dirty-tree refusal); step 12 gives D126 a revision note
- D28 (state-cursor) makes `STATE` empty under `--local`, and both shell hooks key on that: `post-edit.sh` acts only on a non-empty `STATE`, and `pre-bash-commit.sh` falls back to a flat `STEP`.
  - source: `docs/decisions.md:174`, `hooks/post-edit.sh:8`, `hooks/pre-bash-commit.sh:9`
  - changes: a note on step 6 (the hooks keep the empty-or-not rule and read a local session's `STEP` from `.state/`); step 12 gives D28 a revision note
- D31 (doctor-migrate) makes `doctor --migrate` the one migration, opt-in and staged. D6 (move-on-first-verb) adds an automatic one, and `rules/centralize-destructive-fs.yml` holds C4 (never-destroy) by naming the files that may call a destructive `fs` function.
  - source: `docs/decisions.md:192`, `keyframes.md:41`
  - changes: a note on step 2 (the move is a rename, inside the rule as it stands); step 12 gives D31 a revision note
- Six later decisions quote the flat detail path or its truncation: D103 (stop-latched), D104 (harvest-records), D107 (short-linked-paths), D110 (reply-after-the-card), D113 (short-card), D173 (read-dated-to-plan).
  - source: `docs/decisions.md:709`, `docs/decisions.md:1408`, `docs/decisions.md:1466`, `docs/decisions.md:2457`
  - changes: a note on step 12 (the revision note on D81 (detail-file) names them, so one note covers the six)
- `docs/state-and-git.md` argues against this build twice. "Then why not ship a `.plumbbob/.gitignore`?" rejects a nested ignore file because it helps a teammate only if committed, lands in the PR diff, and cannot express `--local`. The next section rejects state off the repo for four reasons.
  - source: `docs/state-and-git.md:248`, `docs/state-and-git.md:259`
  - changes: a note on step 11: both sections are rewritten to say what changed their answer (the file is untracked and lists itself; a driver sets the variable per task), never deleted
- The same page's opening promise ("writes exactly one file inside `.git`"), its three audit commands, its file table, its worktree paragraph and its uninstall block all describe `info/exclude`.
  - source: `docs/state-and-git.md:14`, `docs/state-and-git.md:75`, `docs/state-and-git.md:204`, `docs/state-and-git.md:321`
  - changes: a note on step 11 (the page is a promise to users, and it is replaced whole)
- `docs/faq.md` and the `--local` passages of `docs/cli-reference.md` and `docs/troubleshooting.md` repeat the old promises, and the spec's step 11 does not list `docs/faq.md`.
  - source: `docs/faq.md:49`, `docs/cli-reference.md:86`, `docs/cli-reference.md:112`, `docs/troubleshooting.md:393`
  - changes: step 11's seam gains `docs/faq.md`
- 0.9.2 shipped the rule that `checkpoint` and `finish` re-apply the excludes on their way into staging, so an upgrade mid-build cannot sweep a control file into a step commit.
  - source: `CHANGELOG.md:1115`
  - changes: a note on steps 2 and 3: the property survives the move, with a test where the first verb after the upgrade is `checkpoint`
- `keyframes.md` M6 (record) lists `.plumbbob/builds/` as tracked record. After the build that path also holds an ignored `detail.md`, and `local/` and `.state/` are outside it.
  - source: `keyframes.md:57`
  - changes: step 12's text for Rob covers M6 beside D17 (two-planes) and M2
- The highest decision in `docs/decisions.md` is D173 (read-dated-to-plan), so the new entries start at 174, as the spec says.
  - source: `docs/decisions.md:2457`
  - changes: nothing
- Environment variables that steer the CLI have precedent (`PLUMBBOB_AGENT_DIR`, `PLUMBBOB_TURN_HOOK`, `PLUMBBOB_GATE_ROOTS`), and `rules/no-session-detection.yml` forbids sniffing the host, which a variable a driver sets is not.
  - source: `src/lib/agents.ts:1170`, `src/lib/sidecar.ts:1159`, `src/lib/reentry.ts:29`, `rules/no-session-detection.yml:1`
  - changes: nothing
- No build, park or verdict in `.plumbbob/builds/` decided against a subfolder for the control files or against a movable root. The July 2026 restructure chose the common gitdir's `info/exclude` because a worktree's own gitdir has no `info/` folder, which an in-tree file does not reopen.
  - source: `.plumbbob/builds/2026-07-03-worktree-proof-sidecar-restructure/intent.md:16`
  - changes: nothing

## Codebase

- Today's `start --local` can write over a tracked build: with an empty cursor `artifactDir` falls back to the only folder in `builds/`, so in a repo with one build the local session's `checkpoints`, `intent.md` and `build-log.md` land on that build's files.
  - source: `src/verbs/start.ts:169`, `src/lib/sidecar.ts:112`, `src/lib/sidecar.ts:176`
  - changes: D4 (local-in-its-folder) names an explicit local signal; step 4 carries a test for it. It is a bug in 0.17.5 whether or not this build runs.
- `.check/` sits at the repo root, outside the sidecar, and both exclude lists carry it; plumbbob writes into it itself. Once nothing writes `info/exclude`, no line covers it.
  - source: `src/lib/sidecar.ts:1483`, `src/lib/sidecar.ts:1525`, `src/lib/check.ts:287`
  - changes: an Open question, Q5 (check-folder-ignore)
- Evidence is what an agent saved for a person, the build log links each file, and the agent envelope hands agents `step.evidenceDir` as a repo-relative path; `evidenceRefusal` refuses an absolute path or one that climbs.
  - source: `src/lib/sidecar.ts:571`, `src/lib/agents.ts:362`, `src/lib/agents.ts:821`, `docs/agents.md:84`
  - changes: an Open question, Q6 (evidence-home); a note on step 7 for a moved root
- Files moved to `.plumbbob/.state/` match none of today's exclude lines, so between steps 2 and 3 nothing would ignore them.
  - source: `src/lib/sidecar.ts:1432`, `test/integration/start.test.ts:63`
  - changes: a note on step 2 (add the one line; step 3 swaps the mechanism)
- The hook tests open their sessions with the source CLI's `start` and then run the shell hooks, which read `.plumbbob/STATE`; the gate goes red at step 2 unless the hooks already read the new path.
  - source: `test/integration/hooks.test.ts:23`, `hooks/post-edit.sh:17`, `hooks/pre-bash-commit.sh:16`
  - changes: the build order puts step 6 ahead of step 2; a note on step 6
- No single place runs before every verb with a root in hand: `dispatch` holds a cwd, most verbs call `findRepoRoot` (a git spawn), and `turn`, `relay` and `acp` use the git-free `findSessionRoot`, which looks only for `.plumbbob/STATE`.
  - source: `src/cli-core.ts:484`, `src/lib/git.ts:28`, `src/lib/sidecar.ts:1388`
  - changes: D6 (move-on-first-verb) says "where that verb finds its root"; a note on step 2
- A local session is detected today by reading the blanket line in `info/exclude` (`sidecarExcluded`), and record-only by `git check-ignore` on the build folder (`buildFolderIgnored`).
  - source: `src/lib/sidecar.ts:1568`, `src/lib/sidecar.ts:200`, `src/verbs/setup.ts:68`
  - changes: notes on steps 3 and 4
- Settings and agents cannot call the same root helper as the state, since D9 (settings-stay-home) keeps them in the repo when the root moves; `SETTINGS_SCAFFOLD` is a second place the folder's name is typed, and `finish.ts` joins `STATE` itself.
  - source: `src/lib/settings.ts:42`, `src/verbs/finish.ts:116`, `src/verbs/acp.ts:147`, `src/verbs/revert.ts:129`
  - changes: D1 (one-root) names two helpers; step 1's seam gains `src/verbs/finish.ts`, step 7's gains `acp.ts` and `revert.ts`
- Not every folder-name site is a `join(`: two are string compares, one is a literal argument and one is a template string.
  - source: `src/lib/intent.ts:318`, `src/verbs/doctor.ts:332`, `src/verbs/doctor.ts:396`
  - changes: a note on step 1 (the rule matches the exact literal)
- `rules/no-gitignore.yml` matches the name in any string in `src/`, notices included, and `doctor` has to print it.
  - source: `rules/no-gitignore.yml:1`
  - changes: a note on step 3 (export the name from `sidecar.ts`)
- `doctor --migrate` has no route to a flat local session: the report returns early unless the layout from before `builds/` is found, and that layout is told from a local session only by the `settings.json` a local start seeds.
  - source: `src/verbs/doctor.ts:249`, `src/verbs/doctor.ts:414`, `src/verbs/doctor.ts:325`
  - changes: a note on step 4
- `status --json` has no path among its fields, but `card.text` carries links relative to the repo root, which change when the record moves into `local/`.
  - source: `src/verbs/status.ts:235`, `src/verbs/handoff.ts:863`, `src/verbs/handoff.ts:1779`
  - changes: an Open question, Q7 (json-card-paths); step 8's proof compares keys
- The eval harness reads and writes state paths by hand, and the eval tier is outside `pnpm check`: a gate script reads `builds/eval/STEP`, the driver guards on `TURN` and writes `GRANT` and `RUN`, and seven contracts type a path.
  - source: `test/evals/helpers/fixture.ts:125`, `test/evals/helpers/driver.ts:176`, `test/evals/helpers/driver.ts:255`, `test/evals/contracts/c11-run.eval.ts:72`
  - changes: steps 2 and 5 take `test/` into their seams, with notes; no spec step named it
- 33 test files under `src/` and 34 under `test/` name a marker's path; `test/helpers/fixture-repo.ts` builds sidecar paths by hand.
  - source: `test/helpers/fixture-repo.ts:107`
  - changes: step 2 is larger than the spec reads; its seam is `src/lib/`, `src/verbs/`, `src/cli-core.ts`, `test/`
- The counts in the spec are off: the skills hold 31 lines in 10 files (not 38), `src/` holds 47 string lines that print a path (not about 80), and `docs/` with `site/` holds 363 lines in 33 files, 13 of them pages step 11 does not name.
  - source: `rg` over `skills/`, `src/`, `docs/`, `site/` at `fb05dc5`
  - changes: notes on steps 9, 10 and 11; step 11's seam is `docs/`, `site/`, the READMEs and the root `.gitignore`
- `src/lib/links.ts` exports `rerootLinks` alone, called once, from `recordText` in `handoff.ts`; neither `checkpoint` nor `harvest` imports it.
  - source: `src/lib/links.ts:39`, `src/verbs/handoff.ts:1189`
  - changes: a note on step 5
- Rules under `rules/` have no tests; `sgconfig.yml` holds one `ruleDirs` line.
  - source: `sgconfig.yml:1`
  - changes: a new rule's proof is `pnpm check --only struct`, with the failing line shown by hand
- `.claude/` is not ignored in this repo, so a worktree made under it would be staged by the session's next checkpoint.
  - source: `.gitignore:11`
  - changes: a rule in `## Building it` (worktrees are made outside the repo)
