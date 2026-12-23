// A fake `claude` for the doctor tests: an executable shell script in a temp bin
// folder. doctor asks the `claude` on PATH for its version, so a test that puts
// this folder first settles the answer itself. Shadowing beats taking the real
// one off PATH, as strip-atis.ts does for atis: an npm install puts `claude`
// beside `node`, and dropping that folder would take node with it. Node builtins
// only; the folder goes with the caller's `cleanupTempRepos`.

import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeTempDir } from './temp-repo.ts'

/** The bin folder of a fake `claude` that runs `script`, by default one that answers `--version`. */
export function fakeClaudeBin(script = "echo '9.9.9 (Claude Code)'"): string {
  const dir = makeTempDir()
  writeFileSync(join(dir, 'claude'), `#!/bin/sh\n${script}\n`)
  chmodSync(join(dir, 'claude'), 0o755)
  return dir
}
