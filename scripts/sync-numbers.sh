#!/bin/zsh
# Syncs the "Job Applications Tracker" Numbers file into one student's JobTracker account.
#
#   npm run sync:numbers -- you@example.com ["/path/to/Job Applications Tracker.numbers"]
#
# Exports every table to CSV with Numbers (AppleScript), then runs the tracker import:
# new rows become applications (with status history and heatmap activity on their real
# dates), existing rows pick up newer statuses, and logins are encrypted. Safe to re-run.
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
npx tsx scripts/import-tracker.ts --email "$EMAIL" --dir "$OUT"
