#!/usr/bin/env bash
# Automated part of the competitive benchmark on macOS:
#   Chrome (default), Brave Standard, Brave Aggressive, Chrome for Testing (no guard),
#   Chrome for Testing + Form Guard. Evidence = Leak Lab receiver logs.
set -euo pipefail
cd "$(dirname "$0")/../.."
RUNS=${RUNS:-10}
SCENARIOS=${SCENARIOS:-}   # empty = all scenarios; the pilot sets newsletter,phone
OUT=${OUT:-results/$(date -u +%Y-%m-%d)-mac}
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
BRAVE="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
mkdir -p "$OUT"

echo "== Downloading Chrome for Testing (used for 'Chromium + Form Guard') =="
npx -y @puppeteer/browsers@2 install chrome@stable --path "$PWD/.browsers" >/dev/null
CFT=$(find "$PWD/.browsers" -type f -path '*Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' | head -1)
[ -n "$CFT" ] || { echo "Chrome for Testing download failed"; exit 1; }

run() { echo; echo "== $1 =="; shift; node bench/run.ts --runs "$RUNS" --out "$OUT" ${SCENARIOS:+--scenarios "$SCENARIOS"} "$@"; }
[ -x "$CHROME" ] && run "Chrome default" --browser "$CHROME" --label chrome-default --guard off --headful || echo "Chrome not installed, skipping"
if [ -x "$BRAVE" ]; then
  [ -d .profiles/brave-standard ]   || { echo "Run bench/mac/prepare-brave.sh first"; exit 1; }
  run "Brave Standard"   --browser "$BRAVE" --profile-template .profiles/brave-standard   --label brave-standard   --guard off --headful
  run "Brave Aggressive" --browser "$BRAVE" --profile-template .profiles/brave-aggressive --label brave-aggressive --guard off --headful
else echo "Brave not installed, skipping"; fi
run "Chrome for Testing (no guard)" --browser "$CFT" --label cft --guard off
run "Chrome for Testing + Form Guard" --browser "$CFT" --label cft --guard on

python3 bench/analyse.py "$OUT"
python3 bench/compare.py "$OUT"
echo; echo "Results in $OUT (comparison.md, summary.md, raw *.jsonl)."
