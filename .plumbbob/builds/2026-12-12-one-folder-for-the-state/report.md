# Report · One folder for the state

## What shipped

Fifteen steps over five ranges, 2026-12-12 to 2026-12-13. One function now names where the state lives, and the machine's files sit under `.plumbbob/.state/` while a person's files stay in sight: the record in `builds/<slug>/`, the detail file beside it, the settings at the root. One untracked, self-ignoring `.plumbbob/.gitignore` replaces every `info/exclude` write, so a `--local` session in one worktree no longer hides `.plumbbob/` in every checkout. A `--local` session keeps its record in `.plumbbob/local/`. `PLUMBBOB_STATE_DIR` moves the whole root outside the work tree for every verb, hook and skill, with a guard against another repo's or worktree's session and a `state:` line wherever the root has moved. Old layouts move on the first verb, never over a file. The skills and notices print resolved paths instead of composing them, the docs describe both layouts and a driver's page, `docs/decisions.md` records the build as D174 to D192, a 17-case upgrade matrix covers the migrations, and the latched sweep read 90/95 with no fail.

## Decisions and why

- **D1 (one-root)**, recorded as D174: two helpers join the folder's name to a path, so moving the state is a change to one function.
- **D2 (machine-files-hidden)**: files only the CLI and the hooks touch live under `.state/`, a sort by reader that places the next new file.
- **D3 (ignore-in-the-sidecar)**: one untracked ignore file inside the sidecar, because `info/exclude` is shared by every worktree.
- **D4 (local-in-its-folder)**: a local session is known by its record in `local/`, never by an empty cursor. Under a moved root, `start` refuses over a record there, since no finish commit carries it.
- **D5 (detail-beside-intent)**: the detail file lives beside the build it describes, and records copy links as written.
- **D6 (move-on-first-verb)**: the first verb moves an old layout, and a move never lands over a file.
- **D8 (state-dir-env)**: an environment variable is the one setting a driver can hand to the shim, the model and the hooks at once. There is no flag.
- **D9 (settings-stay-home)**: settings and agents are still read from the repo under a moved root, because they belong to the code.
- **D10 (guard-by-baseline)**: a session whose baseline is not in this repo, or whose recorded branch differs, is refused.
- **D11 (path-printed-not-composed)** and **D19 (state-paths-as-given)**: the CLI prints every state path, as the variable gave it joined to the file.
- **D17 (two-layouts-reported)**: control files in both layouts are reported, never merged.
- **D18 (stage-around-uncovered)**: where the repo tracks its own ignore file, staging goes around the uncovered paths.
- **D20 (check-output-under-state)**: plumbbob writes no ignore at the repo root, and its own check output goes under `.state/check/`.

Q1 (add-dir-live) was settled by step 14's live run. The file tools reach a state dir outside the worktree in both modes without `--add-dir`, under the skills' own grant, but under `acceptEdits` the Bash tool is refused there until the flag is passed. The docs now say so ([record](../../../docs/evals/2026-12-13-state-dir-live.md)).

## Parked & harvested

| Park | Why it matters | Settled |
| --- | --- | --- |
| **P1**: [move can overwrite](build-log.md#L48) | a move that can overwrite breaks C2 (nothing-lost) | blocker: folded into step 7 (link then unlink) |
| **P2**: [flat detail shadowed](build-log.md#L49) | it could commit a stray file and hand handoff a stale detail | blocker: folded into step 7 |
| **P3**: [two layouts silent](build-log.md#L50) | Rob hit it live, and `doctor` alone was too quiet | blocker: folded into step 8 as a one-line advisory |
| **P4**: [doctor deletes](build-log.md#L51) | an old migration drops lines and files | tangent: predates the build, fixed next |
| **P5**: [reused state dir](build-log.md#L52) | a second task's `start` lost the last one's record | blocker: became step 15 |
| **P6**: [link fails, no move](build-log.md#L53) | a file stays put across devices, unreported | tangent: nothing is lost; with the doctor work |
| **P7**: [stale flat detail](build-log.md#L54) | a stale detail could log against the wrong build | tangent: needs an old skill text after the move |
| **P8**: [hook ticks another session](build-log.md#L55) | the hooks do not guard a reused state dir | blocker: a line in `docs/drivers.md`, step 14 |
| **P9**: [detail path unprinted](build-log.md#L56) | some skills compose the path from `intent.md`'s folder | tangent: a card change for its own build |
| **P10**: [stale decision numbers](build-log.md#L57) | rule messages and test titles named the wrong decisions | blocker: renumbered in step 15 |

## Final status

Done. All fifteen steps landed on a green check, and the five range stops were recorded. Nothing is released: the version and the changelog are Rob's `/version`.

## Deferred tangents

- P4 and P6: `doctor`'s legacy migration deletes, and the move that gives up when a hard link fails. Both go to the doctor fix Rob queued next.
- P7: a stale flat `detail.md` filed under the cursor's build.
- P9: a `status` line naming the detail and build-folder paths.
- c7's validity check voids runs where the model declines to build by hand; the instrument, not this build, needs the fix.

## Footprint

- **Proof**: 12 of 15 steps by a command; steps 10, 11, 14 in words
- **Size**: 134 files, +6542 -2322, over 15 steps

## Checkpoints

- baseline fb05dc5c4f68440280fe81bc7f6ced53c87d581c
- plan ae248b214fc07a1682490668bd4329ee4257d43e
- step 1 2ebf6ac0a4d18bec6edfe0b9c6c3404234cf91b4
- step 6 22ff9ecc831ccd50a27de349102d16bf8c4c1bfe
- step 2 995d52b6c076559a08101c8d2825b9773b491dbe
- step 3 56f4a6bf152219a3ca532b23623c93e742a51035
- step 4 56ec45b05c84f004b2c27b50a76545a952cb7b88
- step 5 28632864b9c59feb69818812307e077a90c96857
- step 7 be7702cad09656efea9b3c01c42e203c82141981
- step 8 6d8e8950cfb2b8d6568699a3beee3d539f4b638e
- step 9 49d9ea7f17f30c8d91b1f422ccced31bf2c10b77
- step 10 199d89f2f0d4138e3b42e2e49bcd79f08131567c
- step 11 a95deeeb542fb0406e0f9ac18bf1e106c10d10c1
- step 12 3fd871fdc13cc325fa6126d940437900c1e40a26
- step 15 0322942f9181b15fa96ea92fda00bc0835d3b470
- step 13 560bff83cb79eed60c343a33b004eafbbffc2978
- step 14 d457e9ce6fa83fbe62f36e13b3a28eb8dd751306

## Stats

| step | red checks | drift warnings | reverts | wall-clock |
| ---- | ---------- | -------------- | ------- | ---------- |
| 1 | 0 | 1 | 0 | 13m |
| 2 | 1 | 0 | 0 | 65m |
| 3 | 0 | 0 | 0 | 40m |
| 4 | 0 | 0 | 0 | 32m |
| 5 | 0 | 0 | 0 | 46m |
| 6 | 0 | 0 | 0 | 8m |
| 7 | 0 | 0 | 0 | 157m |
| 8 | 0 | 0 | 0 | 20m |
| 9 | 1 | 0 | 0 | 38m |
| 10 | 0 | 0 | 0 | 3m |
| 11 | 0 | 0 | 0 | 4m |
| 12 | 0 | 0 | 0 | 11m |
| 13 | 0 | 0 | 0 | 5m |
| 14 | 0 | 1 | 0 | 96m |
| 15 | 0 | 1 | 0 | 7m |
| **total** | 2 | 3 | 0 | 545m |
