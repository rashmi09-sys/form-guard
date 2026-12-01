#!/usr/bin/env bash
# Creates two warmed Brave profiles (Standard and Aggressive) used as templates.
set -euo pipefail
cd "$(dirname "$0")/../.."
BRAVE="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
[ -x "$BRAVE" ] || { echo "Brave not found at $BRAVE"; exit 1; }
mkdir -p .profiles results/brave-settings
echo "STEP 1 — Brave Standard. A Brave window will open with a fresh profile."
echo "  a) Wait 2 minutes so Brave downloads its blocklists."
echo "  b) Open brave://components and check that 'Brave Ad Block Updater' shows a version (click 'Check for update' if not)."
echo "  c) Open brave://settings/shields and confirm 'Trackers & ads blocking' = Standard. Take a screenshot (Cmd+Shift+4) and save it as results/brave-settings/brave-standard.png"
echo "  d) Quit Brave completely (Cmd+Q). Then come back here."
"$BRAVE" --user-data-dir="$PWD/.profiles/brave-standard" --no-first-run "brave://components" >/dev/null 2>&1 || true
rm -rf .profiles/brave-aggressive && cp -R .profiles/brave-standard .profiles/brave-aggressive
echo
echo "STEP 2 — Brave Aggressive. Brave opens again."
echo "  a) In brave://settings/shields set 'Trackers & ads blocking' = Aggressive."
echo "  b) Screenshot the setting → results/brave-settings/brave-aggressive.png"
echo "  c) Quit Brave (Cmd+Q)."
"$BRAVE" --user-data-dir="$PWD/.profiles/brave-aggressive" --no-first-run "brave://settings/shields" >/dev/null 2>&1 || true
echo "Templates ready: .profiles/brave-standard and .profiles/brave-aggressive"
