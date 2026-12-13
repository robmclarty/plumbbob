# Driving PlumbBob from another program

A person types `/plumbbob:build` and a model does the step. A **driver** is a program that
does the typing: it opens a task, runs one headless session per move in the task's own git
worktree, and reads the result back. That worktree is the task's output, and a session left
inside it is clutter in the diff. `PLUMBBOB_STATE_DIR` is how a driver keeps the session
somewhere else. This page is the short list of what the driver has to do for that to work.

If you are a person at a keyboard, you want none of it: the default layout, with the state
in `.plumbbob/`, is described on [`state-and-git.md`](state-and-git.md).

## The variable

`PLUMBBOB_STATE_DIR=<dir>` moves the state's root to `<dir>` for every verb, hook and skill.
Under it, the directory holds `local/` and `.state/` as a `--local` session does (see
[the two layouts](state-and-git.md#two-layouts-sorted-by-reader)), and the worktree holds
only the work.

- **Export it on the process.** The shim's calls, the model's session and the hooks all
  read it from the environment, which is the one place a driver can set all three at once.
  A `--state-dir` flag would not do, because no later verb could find what a flag set.
- **A relative value resolves against the repo root.** A missing directory is created.
- **A value inside the work tree is refused.** Every verb prints a notice naming the path,
  since a folder in the tree reopens the question of who ignores it.
- **A session under it is a `--local` session.** `start` writes no ignore file and no
  `settings.json`. The repo's own `.plumbbob/settings.json` and `.plumbbob/agents/` are
  still read where they are, because the check command and the agents belong to the code.
- **A reused state dir keeps its record.** `finish` files the record under
  `local/done/<date>-<title>/`, so the next task's `start` opens on an empty `local/`. A
  record still in `local/` itself, from a session that never finished, makes `start` refuse
  until the person moves or removes it.
- **Hooks stay quick.** With the variable set, the hooks take the state from it and the repo
  root from one `git rev-parse`; with it unset they run no git at all.

## Where the model can write

The model writes the plan, the log and the detail file with its own file tools, and those
files are now outside its working directory. A live run on Claude Code 2.1.336 settled what
a host allows there: four headless arms, `acceptEdits` and `bypassPermissions` each with and
without the flag, and a fifth under `acceptEdits` with `Edit` and `Write` taken out of
`--allowedTools`.

- **Reachable from wherever the model runs.** If the model runs in a container or a
  sandbox, the directory has to be mounted at a path the process there can open, and the
  variable has to hold that path. A path that exists on the host alone is a session nobody
  can find.
- **The file tools reach it without the flag.** PlumbBob's skills allow `Read`, `Edit` and
  `Write` by name, with no path, so the plan and the detail file landed in the state dir in
  every arm, the fifth included.
- **The Bash tool does not, under `acceptEdits`.** A `cat`, an `ls` or a `>` aimed at the
  state dir is refused as outside the working directories, and the model spends turns
  finding its way back to the file tools. `--add-dir <state dir>` lifts that, and
  `bypassPermissions` never had it. Pass the flag under any mode that confines the shell,
  since a session that never needs it pays nothing for it.
- **A user-level `permissions.additionalDirectories` does the same as the flag.** A
  project-level key does not work headless, so a driver cannot rely on a settings file it
  keeps in the repo.
- **Under a sandbox, the granted root is a sibling of volley's state root, never a child.**
  Grant the session's directory as a directory of its own beside the driver's, so one grant
  does not open the other.

The variable itself reached every Bash call and both kinds of hook, the shell scripts and
the CLI's `turn` and `relay`, in every arm.

## What a card names

Under a moved root a card, the build log and an agent's envelope name a state file as the
path **given in the variable, joined to the file**. That is the view of whoever ran the verb:
a file outside the repo has no relative form from it, and an absolute path differs between a
container and its host. A driver that reads a card from the other side of that line maps the
prefix itself. Links to work files stay relative to the repo root, as they are without the
variable.

`status` and the turn hook print one extra line, `state: <dir>`, only when the root has
moved, since that is the one fact a person or a model cannot see from the tree. The keys of
`status --json` do not change with the variable set or unset; a path printed inside the
card's text follows its file.

## What the guard refuses

Pointing a state dir at the wrong repo would land one task's steps on another's tree, so a
verb that finds a session under the variable checks it first and refuses, naming both sides,
when:

- the variable names a folder **inside the work tree**;
- the session's recorded **baseline commit is not in this repo**, which is the one fact that
  reads the same from the host and from inside a container; or
- the session was started on a **branch** that differs from the one this worktree is on, since
  worktrees of one repo hold each other's baselines and a task's worktree has its own branch.
  A detached `HEAD` at `start` records no branch, and the baseline alone decides. After a
  branch is renamed, the notice names the file to write the new name into.

`init`, `turn` and `relay` are not held by it. Under a state dir that holds another repo's
session, the turn hook still ticks that session's `TURN` and `MARK`, since the guard needs a
git call the hooks may not make. A refusal is a notice with a remedy, never a silent move:
point the variable at this worktree's own directory, or unset it.

## Where this is on the CLI

[`cli-reference.md`](cli-reference.md#environment) lists the variable beside the others, and
[`troubleshooting.md`](troubleshooting.md#a-verb-refuses-over-plumbbob_state_dir) has the three refusals with
their fixes.
