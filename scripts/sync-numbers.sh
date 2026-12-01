#!/bin/zsh
# Syncs the "Job Applications Tracker" Numbers file into one student's JobTracker account.
#
#   npm run sync:numbers -- you@example.com ["/path/to/Job Applications Tracker.numbers"]
#
# Exports every table to CSV with Numbers (AppleScript) once, then runs the tracker import
# against the local database and, when ~/.jobtracker/live.env exists, the live one too:
# new rows become applications (with status history and heatmap activity on their real
# dates), existing rows pick up newer statuses, and logins are encrypted. Safe to re-run.
# Set SYNC_TARGETS="local" or "live" to sync just one.
set -euo pipefail

EMAIL="${1:?Usage: npm run sync:numbers -- <account email> [numbers file]}"
FILE="${2:-$HOME/jobs/Job Applications Tracker.numbers}"
[[ -f "$FILE" ]] || { echo "Not found: $FILE" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
OUT="$TMP/export"

osascript - "$FILE" "$OUT" <<'APPLESCRIPT'
on run argv
  set src to POSIX file (item 1 of argv)
  set dest to POSIX file (item 2 of argv)
  tell application "Numbers"
    set wasOpen to false
    repeat with d in documents
      try
        if (file of d as text) is (src as text) then set wasOpen to true
      end try
    end repeat
    set doc to open src
    if wasOpen then save doc
    export doc to dest as CSV
    if not wasOpen then close doc saving no
  end tell
end run
APPLESCRIPT

cd "$(dirname "$0")/.."
TARGETS="${SYNC_TARGETS:-local live}"
failed=0
for target in ${=TARGETS}; do
  if [[ "$target" == live && ! -f "$HOME/.jobtracker/live.env" ]]; then
    echo "[live] Skipped: ~/.jobtracker/live.env not found."
    continue
  fi
  npx tsx scripts/import-tracker.ts --email "$EMAIL" --dir "$OUT" --target "$target" || failed=1
  # The saved-answers base (private, next to the tracker) rides along with every sync.
  if [[ -f "$HOME/jobs/application-answers.json" ]]; then
    npx tsx scripts/sync-answers.ts --email "$EMAIL" --target "$target" || failed=1
  fi
done
exit $failed
