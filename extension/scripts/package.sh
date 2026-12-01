#!/bin/sh
# Builds the Chrome Web Store / download zip from the extension folder.
# Only the files the extension needs at runtime go in: no tests, screenshots, node_modules
# or dev files.
#
#   sh scripts/package.sh                 # → ../public/downloads/jobtracker-extension.zip
#   sh scripts/package.sh /tmp/out.zip    # → somewhere else
set -eu

cd "$(dirname "$0")/.."
OUT="${1:-../public/downloads/jobtracker-extension.zip}"
case "$OUT" in /*) ;; *) OUT="$(pwd)/$OUT" ;; esac

node -e 'JSON.parse(require("fs").readFileSync("manifest.json", "utf8"))'
mkdir -p "$(dirname "$OUT")"
OUT="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"
rm -f "$OUT"
zip -q -r -X "$OUT" \
  manifest.json background.js popup.html popup.js options.html options.js \
  lib styles icons fonts \
  -x '*.DS_Store'
echo "Wrote $OUT"
unzip -l "$OUT" | tail -n +4 | sed '$d' | sed '$d' | awk '{print "  " $4}'
