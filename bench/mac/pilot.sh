#!/usr/bin/env bash
# ONE command for the macOS pilot benchmark (real installed browsers, fresh throw-away profiles).
#   Scenarios: newsletter + phone (covers unknown third party, known tracker, first-party and
#   same-origin collectors, plaintext / hashed / encoded identifiers, before- and after-submit
#   disclosures, and the legitimate submission). 3 runs each. Browsers run one at a time (8 GB RAM).
# Your normal Chrome/Brave/DuckDuckGo profiles, cookies and history are not touched.
# The optional DuckDuckGo part temporarily adds test hostnames to /etc/hosts and a local test
# certificate; both are removed automatically at the end (bench/mac/teardown.sh).
set -euo pipefail
cd "$(dirname "$0")/../.."
# Always clean up throw-away browser profiles, even after Ctrl-C or an error.
cleanup_profiles() { rm -rf "${TMPDIR:-/tmp}"/fg-profile-* 2>/dev/null || true; }
trap cleanup_profiles EXIT
# Stop the DuckDuckGo test server only if SRV is a real PID that we started for Leak Lab.
stop_server() {
  [[ "${SRV:-}" =~ ^[0-9]+$ ]] && [ "$SRV" -gt 1 ] || return 0
  ps -p "$SRV" -o command= 2>/dev/null | grep -q "packages/leak-lab/src/server.ts" || { echo "Not stopping PID $SRV: it is not the Leak Lab server"; return 0; }
  sudo kill "$SRV" 2>/dev/null || true
}
command -v python3 >/dev/null || { echo "Need python3 (run: xcode-select --install)"; exit 1; }
export RUNS=${RUNS:-3} SCENARIOS=${SCENARIOS:-newsletter,phone}
export OUT=${OUT:-results/$(date -u +%Y-%m-%d)-mac-pilot}
mkdir -p "$OUT"
v=$(node -p 'process.versions.node' 2>/dev/null || echo 0); [ "$(printf '%s\n22.18.0\n' "$v" | sort -V | head -1)" = "22.18.0" ] || { echo "Need Node 22.18+ (found $v): brew install node@22"; exit 1; }
[ -d node_modules ] || npm ci
npm test 2>&1 | tail -3

{ echo "date: $(date -u +%FT%TZ)"; sw_vers 2>/dev/null; sysctl -n machdep.cpu.brand_string 2>/dev/null; echo "commit: $(git rev-parse --short HEAD)"
  for a in "Google Chrome" "Brave Browser" "DuckDuckGo" "Safari"; do p="/Applications/$a.app/Contents/Info.plist"; [ -f "$p" ] && echo "$a $(defaults read "/Applications/$a.app/Contents/Info" CFBundleShortVersionString)"; done; } > "$OUT/environment.txt"
cat "$OUT/environment.txt"

BRAVE="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
if [ -x "$BRAVE" ] && [ ! -d .profiles/brave-standard ]; then ./bench/mac/prepare-brave.sh; fi
./bench/mac/run-automated.sh

echo
read -r -p "Run the DuckDuckGo part now? (asks for your Mac password for /etc/hosts and the temporary test CA) [y/N] " yn
if [[ "$yn" =~ ^[Yy] ]]; then OUT="$OUT-ddg" ./bench/mac/ddg-run.sh; fi
python3 bench/analyse.py "$OUT" >/dev/null && python3 bench/compare.py "$OUT" > /dev/null || true
zip -qr ~/Desktop/form-guard-mac-pilot.zip "$OUT"
echo; echo "Done. Attach ~/Desktop/form-guard-mac-pilot.zip in the chat with Claude."
