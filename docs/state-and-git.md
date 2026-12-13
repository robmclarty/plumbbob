# State files and git

PlumbBob keeps a handful of small files under `.plumbbob/` that are deliberately never
committed, and it keeps them out of your commits with one ignore file of its own, inside
`.plumbbob/`, that it never commits either. It writes nothing to `.git`. This page is the
full account: what those files hold, why they have to exist, where each one lives and who
reads it, exactly what the ignore file says, and the honest answers to the objections that
follow, including "why are you touching my repo at all?"

If you just want the layout, [`cli-reference.md`](cli-reference.md#the-plumbbob-sidecar)
has the tree. This page is the *why*.

## The short version

- PlumbBob writes **nothing inside `.git`**. Earlier versions appended 20 lines to
  `info/exclude`; that file is shared by every worktree of a clone, so a line written for one
  session governed all of them, and the lines are gone from the code.
- It keeps one file, **`.plumbbob/.gitignore`**, untracked, which lists itself and each path
  that stays out of git. It is written at `plumbbob setup` (`/plumbbob:setup`) if you run
  it, else at the first `start`. It sits inside one worktree, so it governs that worktree
  alone.
- It **never** writes your root `.gitignore`; that file is tracked, and nothing
  PlumbBob-specific belongs in a file your whole team commits. A repo that tracks its own
  `.plumbbob/.gitignore` keeps it untouched.
- Everything else it does to git goes through ordinary porcelain: commits that advance your
  branch, worktrees for spikes (all listed [below](#what-else-does-plumbbob-do-to-my-git)),
  never a hand-edited `.git/config`, hook, or remote.
- The write is append-only and idempotent: it adds only the lines that are missing, never
  duplicates, reorders, or deletes a line it didn't write.
- To undo it: delete `.plumbbob/.gitignore`. Nothing breaks; the control files show up as
  untracked in `git status` until the next `checkpoint` or `finish` writes the file again on
  its way into `git add -A`.
- A driver that wants the worktree to hold only the work can set `PLUMBBOB_STATE_DIR`, and
  then no ignore file is needed at all ([below](#a-state-dir-outside-the-repo)).

Audit any of this yourself:

```sh
cat .plumbbob/.gitignore                          # every line, including its own
git check-ignore -v .plumbbob/.state/STATE        # which file ignored it, and on what line
git status --ignored                              # what is being hidden from you
```

## Why there are state files at all

PlumbBob has no daemon and no memory. The CLI is a process that starts, does one thing,
and exits. Between two invocations (usually between two *human turns*, sometimes across a
context compaction, a new terminal, or a reboot), every fact about the session has to be
sitting on disk somewhere or it is gone. That somewhere is `.plumbbob/`.

The sidecar splits by **lifetime** ([D17 (two-planes)](decisions.md#d17)/[D26 (build-folders)](decisions.md#d26);
the sidecar has a tracked artifact plane and an ignored control plane), and the control
plane splits again by **reader**, which is where each file sits on disk:

- The **artifact plane** is *tracked on purpose*. `intent.md`, `build-log.md`,
  `checkpoints`, `report.md`, `stats.json`, `harness.json`, and each spike's
  `spike-NN-<slug>.md` (the decisions and the record) ride the branch into the PR,
  because "what did we decide, and why" is exactly the thing that normally evaporates.
  Two derived files ride with them when a build has them: `plan.json`, the plan as data
  ([`plan-export.md`](plan-export.md)), and `reach.json`, what atis answered for each
  step's seam ([`reach.md`](reach.md); [D155 (reach-is-computed)](decisions.md#d155)).
  `reach.json` is tracked because a landed step's record was measured against it, and a
  reviewer on another machine, with no atis, should see the same split.
  `research.md` rides with them too, when the plan ran a research pass: what it checked
  before it was approved, under a stamp of the date, the lockfiles and the versions it was
  checked against ([`research.md`](research.md);
  [D158 (research-is-dated)](decisions.md#d158)). It is tracked because a finding is part
  of why a Decision was made, and the stamp is only worth reading if it travels with the
  plan it dates.
- The **control plane** is what this page is about: facts about *your working copy at this
  instant*. Which step is mid-flight. How many times you've pressed enter. These are true
  for you, in this worktree, for the next ten minutes.

Committing the second kind would be pure noise: a diff on every step, a conflict on every
merge, and a `STATE` file that says something different for every person who checks out the
branch.

### Two layouts, sorted by reader

**A file a person reads or edits stays in sight; a file only the CLI and the hooks touch goes
in `.state/`.** That one rule places every file, and a new file is placed by asking who opens
it. `.state/` is spelled with a leading dot because `.plumbbob/STATE` already exists and
macOS folds case; the dot also dims it in an editor's tree, so `.plumbbob/` at rest shows
`settings.json`, `builds/`, and one quiet folder.

The tracked layout, which is what `start` builds:

```text
.plumbbob/
  .gitignore            untracked; lists itself and the rest
  settings.json         tracked
  settings.local.json   ignored, yours
  builds/<slug>/
    intent.md build-log.md checkpoints research.md plan.json stats.json
    report.md harness.json          tracked, they ride the PR
    detail.md evidence/             ignored, yours, in sight
  .state/               ignored, the machine's
    STATE TURN GRANT RUN PROMPT INVOKED RELAY BRANCH
    builds/<slug>/
      STEP SEAM SPIKE TICK PAUSE STOP MARK BASE handoff.json
    check/
```

The `--local` layout, which `start --local` builds, keeps the record in one folder and the
markers at the top of `.state/`:

```text
.plumbbob/
  .gitignore            the same file, with one more line for local/
  local/                ignored whole
    intent.md build-log.md checkpoints research.md plan.json stats.json report.md
    detail.md evidence/
    done/               finished local records, one folder each
      <date>-<title>/
  .state/
    STATE TURN GRANT RUN PROMPT INVOKED RELAY BRANCH
    STEP SEAM SPIKE TICK PAUSE STOP MARK BASE handoff.json
    check/
```

`finish` files a local session's record under `local/done/`, named for the day and the
title, so the next `start --local` opens on an empty `local/`
([D193 (local-record-filed)](decisions.md#d193)).

In the tracked layout a build's folder holds only what rides the PR, plus `detail.md`, which
the ignore file keeps out of every commit. A session is local because `local/`
holds its record, never because an ignore line says so.

#### The files a person reads

| File | What it holds | Written by | Cleared |
| --- | --- | --- | --- |
| `settings.local.json` | Your personal settings overlay (for example a per-worktree `"check"` command) | you, by hand | you |
| `builds/<slug>/detail.md`, or `local/detail.md` | The in-flight step's full detail, written by the model before each pause, or a landed range's at its stop; `handoff` renders the turn from it ([D81 (detail-file)](decisions.md#d81)) | the model | `checkpoint`, which records a step's in the build log's Log first (unless its header names another step), or `plumbbob harvest`, which records a range's |
| `builds/<slug>/evidence/<n>/` | What an agent saved for you to look at while step `n` was open: screenshots, traces, the diff a reviewer read ([D157 (evidence-is-shown)](decisions.md#d157)) | an agent, under `agent run` | never; it is yours to clear |

The detail file sits beside the build it describes, so a session that holds several builds
through `use` never reads another build's detail, and a link from the record to it is a
plain relative link that resolves where it is written.

#### The files only the machine reads

| File (under `.plumbbob/`) | What it holds | Written by | Cleared |
| --- | --- | --- | --- |
| `.state/STATE` | Session sentinel (its *presence* means a session is live), and its content is the active-build cursor ([D28 (state-cursor)](decisions.md#d28): the cursor lives in STATE, not settings) | `start` | `finish` |
| `.state/TURN` | Monotonic count of human turns in this repo. A background job's notice reaches the same hook and is not a turn, so it never ticks ([D90 (notice-not-turn)](decisions.md#d90)) | the `UserPromptSubmit` hook | never (it's a counter) |
| `.state/GRANT` | A one-turn self-approval, minted only when *you* typed `/plumbbob:build --auto` (`auto`), a step range (`steps 5-9,20`, exactly the steps it names; [D91 (step-list-grants)](decisions.md#d91)), or `/plumbbob:run` (the steps its range has left, read from the plan as you typed it; [D96 (plan-names-the-grant)](decisions.md#d96)) | the same hook | your next prompt (a notice leaves it) |
| `.state/RUN` | The range a run you typed is landing, so the checkpoint that completes it owes the stop card ([D103 (stop-latched)](decisions.md#d103)); the latch never reads it | the same hook | your next prompt, unless a step of that range waits at its pause (a notice leaves it) |
| `.state/PROMPT` | The id of the last prompt the hook saw, typed or not, so a notice folded into a running turn is told from one that starts its own ([D90 (notice-not-turn)](decisions.md#d90)) | the same hook | the next prompt overwrites it |
| `.state/INVOKED` | What you typed after `/plumbbob:build` or `/plumbbob:run` this turn, so the build can tell your arguments from its own | the `UserPromptSubmit` hook | the next prompt overwrites it |
| `.state/RELAY` | The ending the CLI printed last: its tier, its render, the command that reprints a pause, the `TURN` it printed in, and the text itself, so the `Stop` check can tell whether the turn closed on it ([D89 (block-once)](decisions.md#d89)), and, once the check has held a turn open over it, that `TURN` too, so it holds at most once a turn. Written only while `TURN` keeps a count | `handoff` and every verb that prints an ending; the hold, `relay` | the next ending overwrites it; the turn hook clears it when a notice starts a turn of its own |
| `.state/BRANCH` | The branch `HEAD` named when `start` opened the session; absent when `HEAD` was detached. A moved root checks it against the worktree it is used from | `start` | the next `start` overwrites it |
| `.state/builds/<slug>/STEP` | The step number in flight; its presence *is* the BUILD phase | `build` | `checkpoint` / `revert` / `abandon` |
| `.state/builds/<slug>/SEAM` | The step's declared paths, one per line (awareness, not a lock) | `build` | `checkpoint` / `revert` / `abandon` |
| `.state/builds/<slug>/SPIKE` | Marker: a spike fork is open | `spike` | `spike done` / `finish` |
| `.state/builds/<slug>/TICK` | The `TURN` value at the moment the step was entered, or the session opened, so the plan commit waits for a human turn too | `build`, and `start` for the plan commit | `checkpoint` / `abandon` |
| `.state/builds/<slug>/PAUSE` | Which card has shown: the step whose pause card showed (`2`, or `2 plan:<hash>` when that card showed a plan edit, so an edit made since brings the card back) or, after a checkpoint, the step whose boundary did (`landed 2`, `landed 2 answered` when that landing answered step 2's pause card, which shortens the stop card after it), so a repeat prints its one line whatever changed since ([D110 (reply-after-the-card)](decisions.md#d110)) | `handoff`, `checkpoint` | `revert` / `abandon` |
| `.state/builds/<slug>/STOP` | The range whose stop card has shown and the `TURN` it printed in, so a repeat prints the reminder and `plumbbob harvest` records only a range a card showed, a turn later ([D103 (stop-latched)](decisions.md#d103), [D110 (reply-after-the-card)](decisions.md#d110)) | `handoff --stop` | `plumbbob harvest` |
| `.state/builds/<slug>/MARK` | The plan as PlumbBob last knew it approved: a copy of `intent.md` under the `TURN` it was taken in and the step whose entry settled it. A later `intent.md` is compared with it, so a plan edited during a step is counted and shown at that step's pause. While an edit waits it also holds a hash of the plan as it stood at your last typed prompt, which is the edit a checkpoint will land ([D162 (plan-edit-shown)](decisions.md#d162)) | `start`, `checkpoint` (the first plan commit, and each landing after its tick), `build`, `turn` at each typed prompt, and `order` and `defer` after their own writes | `finish` |
| `.state/builds/<slug>/BASE` | The plan as it stood when you typed a grant with `--plan-edits`: a copy of `intent.md` under that `TURN`, the steps that have landed a plan edit since, whether `order` or `defer` wrote the plan meanwhile, whether a card has listed them, and, once your next prompt has ended the allowance, the plan as it stood then. While `TURN` still reads that turn, a plan edit lands; the next card lists the run's edits against this copy ([D163 (plan-edits-grant)](decisions.md#d163)). | `turn`, at a prompt whose grant carries `--plan-edits`, and at the next prompt, which freezes it; `checkpoint`, which adds a step that landed an edit; `order` and `defer`; `handoff`, which marks it shown | `turn`, for a run that edited nothing; `build` and a recorded `harvest`, once a card has shown it; `finish` |
| `.state/builds/<slug>/handoff.json` | Ledger of agent runs for this step, so a later call can thread earlier results ([D47 (handoff-ledger)](decisions.md#d47)) | `agent run` | `checkpoint` / `revert` / `abandon` |
| `.state/check/` | The raw output of the check runs PlumbBob makes itself: the built-in gate, a configured command, the plan-drift check and a step's proof ([below](#where-the-check-output-goes)) | `check`, `checkpoint` | overwritten each run |

`TURN` and `TICK` are the least obvious pair, and they justify the whole mechanism. The
approval latch ([D64 (approval-latch)](decisions.md#d64); the checkpoint tick refuses until a human turn
lands) needs to know one thing: *has a human taken a turn since this step began?* That is a
fact about a conversation, and a conversation leaves no other durable trace. A counter file
and a stamp file are the entire implementation. Delete them and the latch reads "ledger
dormant" and stands down: it fails open, it never wedges.

`MARK` is the one control file that holds a copy of something tracked, and it is the same
kind of fact as the pair above: what the plan said the last time a person stood behind it.
Git cannot answer that. `HEAD` holds the plan as of the last commit, and a plan refined at a
boundary, with you there, is ahead of `HEAD` and still approved. So the CLI keeps its own
copy and moves it only at the moments it knows the plan is sanctioned: its own writes, a
landing, and the prompt you type, since the plan as it stands when you speak is the plan you
are speaking over. A step's entry does not move it on a host that counts turns, so what
changed after your last prompt rides into the step. The file blocks nothing. An `intent.md` that differs from it is reported at the pause, in the Readout's
`plan` row and the diff beneath it, and a build started before the mark existed has none and
reports nothing until its next step is entered. `abandon` and `revert` leave the mark where
it is, so a step dropped and entered again is still measured against the plan as approved,
and an edit a dropped step never showed outlasts your next prompt and is shown at the next
entry. Like the ledger pair, the mark fails open: delete the file and the build has no mark,
reports nothing, and gains a fresh one from the plan as it stands at the next entry or
landing. That loss is silent, so a missing `MARK` in the middle of a step is worth a look at
`git diff` on `intent.md`.

Phase is **derived, not stored**: SPIKE present ⇒ SPIKE, STEP present ⇒ BUILD, otherwise
DESIGN. No status field exists to drift out of sync with reality, which is why these are
mostly empty marker files rather than a state blob.

A step in flight has three exits, and each settles these markers differently.
`checkpoint` lands the step and clears them on its way; `revert` resets the working tree
to a recorded SHA and clears the step markers with it; `abandon` clears the markers and
writes a build-log line, touching neither the tree nor git, so the diff stays put and the
step keeps its `[ ]` in the plan ([D79 (abandon-keeps-work)](decisions.md#d79)).

### The evidence folder

**Evidence is ignored, and the build log keeps what it showed.** An agent can save a file
for you to look at and name it in its envelope ([the contract](agents.md#evidence-something-to-look-at));
the files land in `builds/<slug>/evidence/<n>/`, one folder a step. It is the one entry in
the tables above that holds neither a marker nor a counter, and the one PlumbBob never
clears. It stays beside its build, where you can open it, and out of git for a plainer reason than the rest: a screenshot
tracked with the build folder rides every PR and swells the repo for good, where one that
is excluded costs nothing and dies with the clone.

What survives is the line. When `agent run` keeps a piece of evidence it appends one line
to the build log's `## Log`, which is tracked:

```text
- 2026-11-13 — step 3 evidence from walkthrough · `.plumbbob/builds/rate-limit/evidence/3/01-login.png` — the form, filled
```

The path rides in a code span, never a link, since in any other clone the file is not
there. The record says what was seen after the image is gone. No verb deletes the folder,
at a checkpoint, a revert, an abandon or a finish
([C4 (never-destroy)](decisions.md#c4)), so it stays until you remove it.

## How the ignoring works

Git reads ignore patterns from three places, in this order of specificity:

1. **`.gitignore`**: tracked, committed, shared with everyone who clones. A `.gitignore`
   in a subfolder counts too, and governs that folder.
2. **`.git/info/exclude`**: local to the clone, never committed, never pushed, and shared by
   every worktree of it.
3. **`core.excludesFile`**: your personal global ignores, across every repo on the machine.

PlumbBob used the middle one for most of its life, on the reason [D33 (info-exclude)](decisions.md#d33)
gave: excludes are personal machinery, never the repo's tracked ignore file. The reason
stands. What failed was the mechanism, because "local to the clone" is wider than "local to
the worktree". A `--local` session in one worktree wrote `.plumbbob/` into that shared file,
and every other checkout of the repo stopped seeing its own tracked builds. So the
mechanism moved to the first place on the list, in a form that keeps the reason: a
`.gitignore` inside `.plumbbob/`, never committed, which lists itself. A file that ignores
itself never shows in `git status` and never reaches a diff, so nothing is imposed on the
repo; and since it sits inside one worktree, it governs that worktree alone.

The rule that PlumbBob never names your root `.gitignore` is enforced in the codebase, not
just documented: `rules/no-gitignore.yml` fails the build if a string under `src/` names
`.gitignore`, outside the one module that owns the sidecar's own file.

Here is the complete file for the tracked layout:

```text
# plumbbob's own: this file ignores itself and never rides a commit.
/.gitignore
/.state/
/settings.local.json
/builds/*/detail.md
/builds/*/evidence/
```

Each line is anchored to `.plumbbob/`. Two kinds of line join it on demand: `/local/`, when
`start --local` opens a session, and `/builds/<slug>/`, when `start --local` is typed on an
open tracked session whose plan has not landed (the `keep it local` move the plan card
offers, [D117 (publish-on-the-card)](decisions.md#d117)), so that one build stays untracked
where it is and every other build beside it stays tracked. A `detail.md` that an older
PlumbBob left flat at the sidecar's top gets a `/detail.md` line for as long as it is there.

Note what is *not* there: no `.plumbbob/` and no `builds/`. The build folders and
`settings.json` stay visible to git, because they're meant to be committed.

**When it's written.** `plumbbob start` writes it when it opens a session, and `setup` and
`doctor --migrate` write it too. `checkpoint`, `finish` and `agent run` write it again on
their way in: it self-heals the one gap that could bite, since a PlumbBob upgraded
*mid-build* can introduce a control file the running session's ignore file never learned
about, and staging with `git add -A` would sweep it into a commit. Every call appends only
what's missing, so the common case is a read and no write.

**A repo that tracks its own `.plumbbob/.gitignore`.** Then the file is the repo's, and
PlumbBob leaves it untouched. If it lacks a line, `checkpoint` and `finish` stage around the
paths it leaves uncovered, with an exclusion pattern, so a step commit never holds a file
under `.state/`, and they print one advisory that names `doctor`. `doctor` names the lines
the file lacks, for you to add and commit, and counts a control file that git already
tracks; `setup`'s notice names the `git rm --cached` that removes one from the index. PlumbBob never edits
a tracked copy and never rewrites the index itself ([C5 (additive-git)](decisions.md#c5)).

**Worktrees.** The ignore file is a file in the tree, so a linked worktree has its own, and
the main checkout's `git status` and `info/exclude` are exactly as they were. That is the
point of the move: two sessions in two worktrees no longer share a line. It also holds for
the throwaway worktrees `spike` creates.

**What an upgrade leaves behind.** Lines an earlier PlumbBob wrote to `info/exclude` stay,
since they name paths nothing writes any more and harm nothing. The one exception is the
blanket `.plumbbob/` line an old `--local` session wrote, which now hides the new layout's
tracked folders: `doctor` reports it and `doctor --migrate` removes it, and moves an old flat
local record into `local/`. The first verb to run in an old session moves each control file
to its new path, never over a file already there, so a session caught mid-step lands its step
with nothing lost. If an older PlumbBob (on another host, say) then writes into the old
layout, the control files exist in both; `doctor`, `status` and the turn hook say so, name
the layout this CLI reads, and merge nothing.

### Where the check output goes

PlumbBob writes no ignore at the repo root, and that includes `.check/`. The check output it
makes itself (the built-in gate, a configured `check` command's one-check summary, the
plan-drift lines, a step's proof run) goes under `.plumbbob/.state/check/`, covered by the
`/.state/` line. The `.check/` folder at the repo root belongs to the repo's own checkride,
and how it is ignored is that repo's call. The readout still reads a summary the repo's tool
left in `.check/`, and takes whichever of the two is newer. A repo that never chose checkride
therefore gets no `.check/` folder at all; a repo that did has the folder it already had.

### A state dir outside the repo

`PLUMBBOB_STATE_DIR` moves the whole state's root out of the work tree. With it set, the
tracked and `--local` layouts above both collapse into the second one: the directory holds
`local/` and `.state/`, there is no ignore file and nothing to ignore, and the worktree holds
only the work. A relative value resolves against the repo root, a missing directory is
created, and a value inside the work tree is refused by every verb with a notice naming the
path, since a folder in the tree reopens the question of who ignores it. The repo's own
`.plumbbob/settings.json` and `.plumbbob/agents/` are still read where they are, and `start`
writes neither, because the check command and the agents are the team's and belong to the
code.

It takes no flag, because no later verb could find what a flag set; the variable is the one
setting a driver can hand to every call at once. The variable, what a driver has to grant the
model, and what the guard refuses are on [`drivers.md`](drivers.md).

## Objections

### "Why are you modifying my repo?"

Because the alternative is making you configure it by hand, and the cost is smaller than it
sounds. Be precise about what is written. Nothing inside `.git`: not history, not refs, not
config, not `info/exclude`. One file inside `.plumbbob/`, which is already PlumbBob's own
folder, and which is untracked by construction (it lists itself, so git does not offer it for
a commit and a `git add -A` skips it), so no teammate, no CI run, and no push is affected by
what's in it.

The write is append-only and idempotent. PlumbBob adds the lines that are missing and leaves
every other line alone, including yours. Exactly one thing *removes* a line:
`doctor --migrate`, dropping the legacy blanket `.plumbbob/` line from `info/exclude` so the
build folders can become trackable, and it only ever removes its own line.

And it's reversible. Delete the file and the consequence is a noisier `git status`, until
the next `checkpoint` or `finish` writes it back. PlumbBob reads git's ignore answers for
two decisions, both small. `checkpoint --plan` probes whether git ignores the build folder,
because an ignored folder lands its plan commit record-only. And when the ignore file is the
repo's own, it asks git which of its paths are covered, to know what to stage around.

### "Why not just put it in `.gitignore`?"

Because `.gitignore` is tracked, and that changes everything about the decision.

Writing there would commit PlumbBob into your repo. It shows up in a PR diff as an unrelated
change. It becomes a thing to argue about in review. It conflicts when two branches each add
their own tool's lines. Most of all, it imposes your tool choice on every teammate who
clones, including the ones who will never run PlumbBob and now carry its patterns forever.

A tool you might drop in a week has no business leaving a permanent mark on a shared file.
Uninstalling PlumbBob should be `rm -rf .plumbbob` and nothing else: not a commit, not a PR,
not a conversation.

### "Then why not ship a `.plumbbob/.gitignore`?"

This page used to answer no, and it now answers yes, with one change that matters. The old
objection was that a nested `.gitignore` only helps a teammate if it is **committed**, so it
is the same imposition wearing a smaller hat, and that it could not express the `--local`
layout, where the whole directory was untracked and there was nothing to commit it *into*.
Both held for a committed file. The file PlumbBob writes is not committed: it lists itself,
so it is an untracked file that governs its own worktree and imposes nothing on a teammate,
which is the reason the old answer gave for `info/exclude`. And the `--local` layout no
longer needs a blanket line, since its record lives in `local/` and one line ignores that.
What `info/exclude` could never do was stay inside one worktree, and that was the bug.

### "Why can't the state live in `~/.plumbbob/` or an XDG directory?"

By default it can't, and the four reasons still hold, in rough order of how much they hurt:

1. **It's per-worktree, not per-user.** Two worktrees of the same repo are two live sessions
   with two different steps in flight. A home directory store has to key on *something*,
   and a path key breaks the moment you move, rename, clone, or mount the repo somewhere
   else, silently, with the tool cheerfully reporting the wrong step.
2. **Its neighbours are tracked on purpose.** `intent.md` and `build-log.md` sit in the same
   folder and are *meant* to be committed. Splitting the sidecar across two filesystems to
   relocate the control files would complicate every path in the tool to save you one
   untracked file.
3. **It has to be inspectable and disposable.** `cat .plumbbob/.state/builds/*/STEP` answers
   "where was I?" without a tool. `rm -rf .plumbbob` is a complete, obvious uninstall. A home
   directory cache is the opposite: invisible, accumulating state for repos you deleted
   months ago, and impossible to reason about from inside the project.
4. **The shell hooks read them without a parser.** `pre-bash-commit.sh` reads `STATE` and
   `STEP`, and `post-edit.sh` reads `STATE`: a `head -n1` and a file test, with no
   markdown to parse and no table that maps a repo to a home directory folder. `SEAM` is a
   plain list of paths for the same reason, though its readers are `handoff` and
   `checkpoint`, not a hook.

What changed the answer for one kind of user is the driver. A program that runs a task in
its own worktree, one move per headless run, has no use for a session in the tree: the tree
is the task's output, and the session is the driver's. For that case `PLUMBBOB_STATE_DIR`
puts the state somewhere else on purpose, and the four reasons are answered by the driver
rather than by a key PlumbBob invents: the driver names one directory per worktree, so reason
1 is its bookkeeping; it grants the model that directory, so the record is still readable;
and `rm -rf` of the directory is the uninstall. It is opt-in, there is no flag, and the
default stays in the repo.

The split isn't dogma, though; it's by lifetime, and it cuts both ways. Personal *agents*
genuinely are per-user, and those **do** live in `~/.plumbbob/agents/`
(see [`agents.md`](agents.md)). Per-user config goes home; per-worktree state stays with the
worktree.

### "My team won't accept a tool folder in the repo at all."

Use `plumbbob start --local`. The record lives in `.plumbbob/local/`, which one line in the
ignore file keeps out of git, and the tool seeds no `settings.json`. Typed while a session is
already open and its plan not yet committed, the same command keeps the folder where it is,
at `builds/<slug>/`, and adds only that build's line: the `keep it local` move the plan card
offers ([D117 (publish-on-the-card)](decisions.md#d117)). Once the plan has landed it
refuses, since an ignore cannot take a folder back out of a commit. The cost is real and
worth stating: the build record dies with the worktree instead of riding into the PR, so
nobody reviewing the change sees the intent behind it.

A local session sits beside tracked builds without touching them: a `start --local` in a repo
that tracks `.plumbbob/builds/` leaves each tracked build byte for byte as it was. If even the
untracked `.plumbbob/` is too much to leave in the tree, set `PLUMBBOB_STATE_DIR` and the
worktree holds nothing of the session.

### "What else does PlumbBob do to my git?"

The complete list. It **reads** (`rev-parse`, `status`, `ls-files`, `rev-list`,
`check-ignore`, `for-each-ref`, `worktree list`, `diff-tree`, and `diff` in three shapes:
`--cached`, `--numstat` or a patch against `HEAD`, and `--no-index` against `/dev/null`
for an untracked file), it **stages** (`add -A`, or a single path for the plan commit), it
**commits forward**, it opens **worktrees and branches** for spikes (`worktree add -b
spike/<slug>-<opt>`) and takes them down on `spike done` (`worktree remove`, `worktree
prune`, and `branch -D` on every `spike/*` branch, the only branches it ever deletes), and
`revert` runs **`reset --hard`**, only ever to a SHA it recorded in that build's own
`checkpoints` file.

It never rewrites pushed history: no `push`, no `rebase`, no `--amend`. That's
[C5 (additive-git)](decisions.md#c5) (an additive git footprint), and like the `.gitignore` rule it's
machine-enforced: `rules/additive-git-only.yml` fails the build if a history-rewriting git
token appears in the source at all, and `resetHard` is importable by exactly one file.

A plan commit you make by hand declares itself with a `plumbbob plan` line in its body, and
`status` and `handoff` both leave such a commit out of the count of commits that landed
outside the ledger ([D66 (oob-commits-surfaced)](decisions.md#d66)).

## Removing everything

```sh
plumbbob finish        # or just delete the directory; nothing depends on a clean exit
rm -rf .plumbbob
```

That is all, for a repo that started on this layout. The commits PlumbBob made are ordinary
commits on your branch and stay exactly as they are; your normal squash-merge collapses them
at PR time. See [`faq.md`](faq.md#what-ends-up-in-my-git-history) for what those look like.

Two leftovers are worth a look. A repo that ran an earlier PlumbBob may hold lines in
`"$(git rev-parse --git-path info/exclude)"`; they name paths that no longer exist and are
harmless, and `doctor --migrate` removes the blanket `.plumbbob/` one. A repo that ran with a
moved root keeps its state outside the tree, so `rm -rf` the directory `PLUMBBOB_STATE_DIR`
named as well; the repo itself has nothing to clean.
