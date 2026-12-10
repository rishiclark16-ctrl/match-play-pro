#!/usr/bin/env bash
# Pulls the screenshots that ios-e2e.yml prints into its job log.
#   gh api repos/OWNER/REPO/actions/jobs/JOB_ID/logs > job.log
#   scripts/maestro-screens-from-log.sh job.log out-dir/
set -euo pipefail
log=$1; out=${2:-maestro-screens}; mkdir -p "$out"
awk -v out="$out" '
  { sub(/^[0-9TZ:.-]+ /, "") }
  /^=====SHOT-BEGIN / { name=$2; gsub(/[^A-Za-z0-9_.-]/, "_", name); file=out "/" name ".b64"; printf "" > file; on=1; next }
  /^=====SHOT-END/ { close(file); on=0; next }
  on { printf "%s", $0 >> file }
' "$log"
for f in "$out"/*.b64; do [ -e "$f" ] || continue; base64 -d "$f" > "${f%.b64}.jpg" && rm "$f"; done
ls "$out"
