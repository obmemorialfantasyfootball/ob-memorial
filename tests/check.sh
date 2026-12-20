#!/bin/bash
set -eu
find ob-* supabase -name '*test.mjs' |sort |while read -r f; do
 echo "SUITE $f"
 (cd "$(dirname "$f")"; node "$(basename "$f")")
done
node tests/edge.mjs
node tests/schedule-edge.mjs
node tests/nfl-preview-edge.mjs
