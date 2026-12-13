#!/bin/sh
# post-edit.sh — light feedback — D25 (light-then-heavy). PostToolUse, non-blocking, ALWAYS exits 0.
# Runs file-scoped oxlint + ast-grep on the changed file and injects any failures
# into the model's context via additionalContext (verified API — D25 (light-then-heavy)). No-ops when
# the tools are absent or there is no session. tsc is deferred to the heavy tier
# — D25 (light-then-heavy): it has no true single-file mode and would tax every keystroke.

# The repo root is the nearest ancestor whose STATE is NON-EMPTY, the per-worktree
# signal that a tracked build is live here, D28 (state-cursor). STATE lives at
# `.plumbbob/.state/STATE` and, for a repo not yet moved, at `.plumbbob/STATE`; the
# new home is tried first. Its content is the active-build cursor, so a non-empty
# STATE is exactly "a tracked build is live" (the `--local` layout leaves STATE empty,
# and this file-scoped check is a tracked-build affordance). `-s` tests both existence
# and non-emptiness, so there is no JSON parse and no cursor file to read.
find_root() {
  d=$(pwd -P)
  while [ -n "$d" ]; do
    if [ -s "$d/.plumbbob/.state/STATE" ] || [ -s "$d/.plumbbob/STATE" ]; then
      printf '%s' "$d"
      return 0
    fi
    [ "$d" = "/" ] && break
    d=$(dirname "$d")
  done
  return 1
}

# With PLUMBBOB_STATE_DIR set, the state sits outside the tree, where walking up
# cannot reach it: the repo root comes from `git rev-parse --show-toplevel`, the one
# git call a hook makes and only then, and the state from the variable, a relative
# value read from the repo root. A missing folder, or one inside the work tree,
# finds no session. Unset, the walk above finds the root with no git call at all.
state_dir_root() {
  root=$(git rev-parse --show-toplevel 2>/dev/null) || return 1
  [ -n "$root" ] || return 1
  case "$PLUMBBOB_STATE_DIR" in
    /*) sd="$PLUMBBOB_STATE_DIR" ;;
    *) sd="$root/$PLUMBBOB_STATE_DIR" ;;
  esac
  sd=$(cd "$sd" 2>/dev/null && pwd -P) || return 1
  top=$(cd "$root" 2>/dev/null && pwd -P) || return 1
  case "$sd/" in "$top/"*) return 1 ;; esac
  return 0
}

if [ -n "$(printf '%s' "${PLUMBBOB_STATE_DIR:-}" | tr -d '[:space:]')" ]; then
  state_dir_root || exit 0
else
  root=$(find_root) || exit 0
  sd="$root/.plumbbob"
fi
# No active tracked build here (STATE absent or empty, the `--local` layout and
# every session under a moved root): no feedback.
[ -s "$sd/.state/STATE" ] || [ -s "$sd/STATE" ] || exit 0

input=$(cat)
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' 2>/dev/null)
[ -z "$path" ] && path=$(printf '%s' "$input" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)
[ -z "$path" ] && exit 0

case "$path" in
  *.ts | *.tsx | *.js | *.jsx | *.mjs | *.cjs) ;;
  *) exit 0 ;;
esac
[ -f "$path" ] || exit 0

bin="$root/node_modules/.bin"
out=""
if [ -x "$bin/oxlint" ]; then
  o=$("$bin/oxlint" "$path" 2>&1) || out="${out}${o}
"
fi
if [ -x "$bin/ast-grep" ]; then
  a=$("$bin/ast-grep" scan "$path" 2>&1) || out="${out}${a}
"
fi

# Drop ast-grep's cosmetic postinstall notice (parked at step 1).
out=$(printf '%s' "$out" | grep -v 'postinstall script did not run' | grep -v 'Enable postinstall to avoid')

if [ -n "$(printf '%s' "$out" | tr -d '[:space:]')" ]; then
  ctx="Light check flagged $path:
$out"
  if command -v jq >/dev/null 2>&1; then
    jq -n --arg c "$ctx" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $c}}'
  else
    esc=$(printf '%s' "$ctx" | awk 'BEGIN{ORS="\\n"} {gsub(/\\/,"\\\\"); gsub(/"/,"\\\""); print}')
    printf '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"%s"}}\n' "$esc"
  fi
fi

exit 0
