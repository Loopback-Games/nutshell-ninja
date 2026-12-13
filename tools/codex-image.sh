#!/usr/bin/env bash
# Generates one image with the Codex CLI's built-in image tool and copies it to <out.png>.
# Usage: tools/codex-image.sh <out.png> <prompt...>
# Codex saves each generated image under $CODEX_HOME/generated_images/<thread id>/; the thread
# id comes from the run's JSON events, so parallel runs never pick up each other's images.
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "usage: $0 <out.png> <prompt...>" >&2
  exit 2
fi
out=$1
shift
prompt="Use your image generation tool to create $* Only generate the image; do not write or edit any files."

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

codex exec --json --skip-git-repo-check -s read-only -C "$work" "$prompt" \
  </dev/null >"$work/events.jsonl" 2>"$work/stderr.log" || {
  echo "codex exec failed" >&2
  tail -5 "$work/stderr.log" >&2
  exit 1
}

thread=$(jq -r 'select(.type == "thread.started") | .thread_id' "$work/events.jsonl" | head -1)
dir="${CODEX_HOME:-$HOME/.codex}/generated_images/$thread"
img=$(ls -t "$dir"/*.png 2>/dev/null | head -1 || true)
if [[ -z $thread || -z $img ]]; then
  echo "no image generated (thread '${thread}')" >&2
  jq -r 'select(.item.type == "agent_message") | .item.text' "$work/events.jsonl" >&2 || true
  exit 1
fi
mkdir -p "$(dirname "$out")"
cp "$img" "$out"
echo "$out"
