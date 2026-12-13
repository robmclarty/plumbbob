# Live run: a state dir outside the worktree, 2026-12-13

Hand-run, not driver-written: step 14 of the build `2026-12-12-one-folder-for-the-state`, at
plumbbob 0.17.5 with the build's unreleased work (`560bff83c`), claude CLI 2.1.336, Sonnet.
It answers Q1 (add-dir-live): can a headless run write to a state dir outside its worktree,
with and without `--add-dir`?

## How it ran

Each arm made a fresh repo in a temp folder (one `greet.js`, a `check.js` gate, a tracked
`.plumbbob/settings.json`), set `PLUMBBOB_STATE_DIR` to a second temp folder, pinned `PATH`
to a copy of this checkout's plugin, and ran three headless sessions in a row: a version
warmup, `/plumbbob:plan` for a one-step change, and `/plumbbob:build 1`. Every session ran
with the eval driver's `--allowedTools` list, `--setting-sources project,local` and an empty
MCP config. The plugin copy carried four extra hooks that only appended the variable's value
to a log, one each on `PreToolUse` (Bash), `PostToolUse` (Edit and Write),
`UserPromptSubmit` and `Stop`.

| Arm | Mode | `--add-dir` | `Edit`, `Write` allowed | Denials (plan, build) | Plan and detail in the state dir |
| --- | ---- | ----------- | ----------------------- | --------------------- | -------------------------------- |
| 1 | `acceptEdits` | yes | yes | 0, 0 | yes |
| 2 | `bypassPermissions` | yes | yes | 0, 0 | yes |
| 3 | `acceptEdits` | no | yes | 2, 1 | yes |
| 4 | `bypassPermissions` | no | yes | 0, 0 | yes |
| 5 | `acceptEdits` | no | no | 2, 1 | yes |

In every arm the worktree ended with only `greet.js` changed and `.plumbbob/` holding only
the tracked `settings.json`; `local/` and `.state/` filled in the state dir, the step reached
its pause, and the check ran green.

## What it showed

**The file tools reach the state dir without the flag, in both modes.** The plan and build
skills allow `Read`, `Edit` and `Write` by name, with no path, and that allowance reaches past
the working directories. Arm 5 took `Edit` and `Write` out of `--allowedTools` and the model
still wrote `intent.md` and `detail.md` there, under the skill's own grant.

**The Bash tool is confined under `acceptEdits`.** Every denial in arms 3 and 5 was a shell
command aimed at the state dir: `cat > …/local/detail.md`, `cat …/local/intent.md`, and
`ls …/local/`, each refused as outside the working directories. The model fell back to Read
and Write and finished, one to four turns longer a session than arm 1 (plan 10 and 8 turns against 7,
build 8 and 9 against 5). With the flag (arm 1) nothing was refused,
and `bypassPermissions` refused nothing either way.

**The variable reached every Bash call and both kinds of hook.** Every probe line in every
arm logged the state dir, from the shell scripts' events and from the CLI's `turn` and
`relay`, and the CLI found the session from the model's Bash calls.

The docs had leaned the other way, that `acceptEdits` needs the flag for the file tools.
`docs/drivers.md`, `docs/cli-reference.md` and `docs/troubleshooting.md` now say what the run
showed, and still tell a driver to pass `--add-dir` under any mode that confines the shell.

## The upgrade matrix

Step 13's 17 cases, covering the plan's 14, passed on the first draft, and none weakened an
assertion. The one surprise was a case that passed for the wrong reason: under a state dir
holding another repo's session, every verb refuses, but the turn hook still ticks that
session's `TURN` and `MARK`, since the guard needs a git call the hooks may not make. The
drivers page now says so beside what the guard refuses.
