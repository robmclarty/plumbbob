---
name: finish
description: "Finish the build: write the report (what shipped, decisions, parked/harvested items, deferred tangents), then make the final commit that closes the session. The build folder rides the branch into the PR: no separate archive. Report by default, no gate."
disable-model-invocation: true
allowed-tools: Read, Edit, Write, Bash(plumbbob status:*), Bash(plumbbob harvest:*), Bash(plumbbob order:*), Bash(plumbbob finish:*), Bash(plumbbob export:*)
---

# PlumbBob: finish the build (the close-out)

Current session state (injected when this skill runs): !`plumbbob status 2>/dev/null || echo "plumbbob CLI not on PATH in this session. Marketplace install: confirm the plugin is enabled in /plugin, then /reload-plugins. Skills-dir/global install: npm i -g plumbbob && plumbbob init."`

`/plumbbob:finish` ends the build: it captures what happened, then makes the final commit
that closes the session. **Report by default**: no refuse-without-report gate,
and no separate docs phase. The build folder is tracked: it merges with the
branch and shows up in the PR, so there is nothing to archive; the folder *is* the
record.

## What this skill does, in order

1. **Settle a stop card still waiting.** Read the build's detail file, at the path the
   card's `more details` link and `plumbbob build`'s last line print
   (`.plumbbob/builds/<slug>/detail.md` by default). When it opens on a
   `# Detail · Range <N>` header, the last range's stop card is waiting for its reply, and
   `/plumbbob:finish` typed at it is that reply, the move its Your Call block names
   (D102 (settle-in-one-reply)).
   Record it the way `looks good` would before anything else: fold each blocker its
   `## Harvest` section proposes into `intent.md` by the harvest skill's rules (read
   `../harvest/SKILL.md` from this skill's base directory), then run `plumbbob harvest`,
   which writes the range's review into the Log and flips the parks the card settled. A
   finish that skipped it would leave the last range's review out of the Log and its parks
   open in the report. When `plumbbob harvest` refuses with `step 13 joined it after it
   landed`, a blocker went into the range the card reviews: move that step to a range
   still to come, or a bare range of its own, leave the detail file as it is, fold nothing
   again, and run `plumbbob harvest` once more. On any other refusal, report what it names
   and stop before the report. Any other detail file, or none, has nothing waiting.
2. **Write the report** to the active build's `report.md`, in the same folder as the
   detail file and `intent.md`, from `intent.md` + `build-log.md`.
   The build-log's `## Log` is already the chronological history; `plumbbob checkpoint`
   wrote a dated line for every step as it landed. **Read it as the spine; do not
   re-narrate it.** The report adds only what the log does not already carry, one `##`
   section apiece, in this order:
   - `## What shipped`: summarize from the `## Log` timeline; don't rebuild it step by step.
   - `## Decisions and why`: the settled calls that shaped the build (the *why* behind
     the log). Copy each one's `D# (slug)` from `intent.md` (never a bare `D#`) so
     the report reads without flipping back to the intent.
   - `## Parked & harvested`: what was captured and how each was classified, as the
     table the stop card's leans use, with the settled class where the card had the lean
     (D112 (lean-table)):
     `| Park | Why it matters | Settled |`, one row per park: its handle in bold and a short
     title linked to the park's line in `build-log.md`, beside the report
     (`**P6**: [note on the card](build-log.md#L31)`), why it matters (the why the stop's
     record kept, or your own clause for a park harvested before the table), and the class
     it settled as with its reason
     (D125 (linked-park-names)).
   - `## Final status`: done or partial, and what is left.
   - `## Deferred tangents`: the harvested items that become future work.
   Stop there. `plumbbob finish` appends `## Footprint` (the contract paths touched, how
   the steps were proved, and the size), `## Checkpoints` (the baseline and step SHAs) and
   `## Stats` (the per-step receipts) itself, so do **not** hand-write any of them; a
   report that spells them out collides with the CLI's own tail. This is the "yeah, I did
   that" artifact. Write it by default; the human may edit it.
3. **Finish.** Run `plumbbob finish`, which appends the checkpoint SHAs to the
   report and makes the final commit (subject `chore(<scope>): finish`, its body
   led by a `plumbbob finish` marker plus an optional proportional `--body`), then
   clears the control state (the in-flight markers, then `STATE` last; one delete
   drops both the session sentinel and the active-build cursor it carries). A
   tracked build folder stays in place, committed, and rides the branch into the
   PR; an ignored build folder stays untracked where it is, and a `--local` record is
   filed under `local/done/`, at the path the ending names.

   `--body` reads the close-out message from **stdin via a single-quoted heredoc
   redirect**, the same form the other verbs use:

   ```
   plumbbob finish --body <<'BODY'
   …proportional close-out prose…
   BODY
   ```

   Redirect the heredoc *into* the command (`--body <<'BODY'`). Do **not** pass it as
   an argument value (`--body "$(cat <<'BODY'…)"`): `--body` ignores an argument and
   always reads stdin. Under an agent harness that stdin is a socket, and `--body` now
   refuses rather than blocking on one; the refusal names this exact heredoc form. End
   that line at `<<'BODY'`, with no `2>&1` after it: Claude Code's permission checker
   cannot analyze the extra redirect, so it blocks the command or stops to ask instead of
   letting this skill's allowance cover it. Omit `--body` entirely and the commit carries
   the `plumbbob finish` marker subject only.
4. **Point at the next goal.** Relay `plumbbob finish`'s output verbatim, blank lines
   included: its lead line, which names the branch the tracked folder now rides into the
   PR, any advisory beneath it, and its state table, whose one row is
   `| **Next Up** | Nothing planned - /plumbbob:plan |`. That is the orientation tier's close
   (the [turn anatomy](https://github.com/robmclarty/plumbbob/blob/main/docs/presentation.md)):
   the lead line, then the forward pointer. `finish` renders that pointer itself rather
   than leaving it to `plumbbob handoff`, because finish has just cleared the session
   handoff would read one from. Relay the block and write nothing after it.

## The hard contracts

- **Report by default, never a gate.** Always offer the report; never wall the exit. A
  bug fix's report can be three lines; size it to the work.
- **The log is the history; the report is the synthesis.** `checkpoint` already recorded
  what shipped, step by step; finish applies the *unique additions* (the why, the deferred
  tangents, the final status), it does not rewrite the timeline.
- **The folder is the archive, never destroy**. `finish` keeps intent +
  build-log + report in `builds/<slug>/` and commits them; nothing is copied out and
  nothing is deleted but the untracked control markers.
- **No version bump, no docs phase.** Updating real docs is a separate, explicit ask;
  cutting a release is the human's `/version`.
