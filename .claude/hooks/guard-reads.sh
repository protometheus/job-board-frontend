#!/bin/bash
# PreToolUse hook (Bash): block whole-file reads that waste context.
# Blocks `cat` of CLAUDE.md / README.md and `cat` of two or more files.
# Conservative: heredocs, piped input, redirects-to-file and anything
# unparseable are allowed. Bash 3.2 compatible.
cmd=$(jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0
case "$cmd" in *'<<'*) exit 0 ;; esac

fix="use grep -n '^## ' FILE then sed -n 'a,bp' FILE, or grep -n for one thing (CLAUDE.md is already in context)"

# Split on command separators, then inspect each segment that starts with cat.
segs=$(printf '%s\n' "$cmd" | awk '{ gsub(/&&|\|\||[;|]/, "\n"); print }')
while IFS= read -r seg; do
  set -f
  # shellcheck disable=SC2086
  set -- $seg
  set +f
  [ "$1" = "cat" ] || continue
  shift
  n=0; bad=""
  while [ $# -gt 0 ]; do
    a=$1; shift
    case "$a" in
      '>'|'>>'|'<'|'2>'|'2>>'|'&>') shift; continue ;;
      '>'*|'<'*|'2>'*|'&>'*|-*) continue ;;
    esac
    n=$((n + 1))
    a=${a#\"}; a=${a%\"}; a=${a#\'}; a=${a%\'}
    case "$a" in
      CLAUDE.md|*/CLAUDE.md|README.md|*/README.md) bad=$a ;;
    esac
  done
  if [ -n "$bad" ]; then
    echo "Blocked: cat $bad reads the whole file; $fix" >&2; exit 2
  fi
  if [ "$n" -ge 2 ]; then
    echo "Blocked: cat of $n files at once; $fix" >&2; exit 2
  fi
done <<SEGS
$segs
SEGS
exit 0
