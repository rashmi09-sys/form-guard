#!/usr/bin/env bash
# DuckDuckGo for macOS: manual pilot against Leak Lab (newsletter + phone, 3 runs each).
# DuckDuckGo has no command-line profile or host-mapping flags, so this is the one part that
# temporarily changes system settings (see setup.sh). Cleanup is registered BEFORE any change
# and runs on success, error or Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")/../.."
export CAROOT="$PWD/.tmp/leaklab-ca"
OUT=${OUT:-results/$(date -u +%Y-%m-%d)-mac-pilot-ddg}
mkdir -p "$OUT"
[ -d /Applications/DuckDuckGo.app ] || { echo "DuckDuckGo.app not found in /Applications"; exit 1; }
DDGV=$(defaults read "/Applications/DuckDuckGo.app/Contents/Info" CFBundleShortVersionString)
SRV=""
stop_server() {
  [[ "${SRV:-}" =~ ^[0-9]+$ ]] && [ "$SRV" -gt 1 ] || return 0
  ps -p "$SRV" -o command= 2>/dev/null | grep -q "packages/leak-lab/src/server.ts" || { echo "Not stopping PID $SRV: not the Leak Lab server"; return 0; }
  kill "$SRV" 2>/dev/null || true
  SRV=""
}
package_results() {
  [ -f ~/Desktop/mac-pilot-ddg.zip ] && return 0
  ls "$OUT"/*.jsonl >/dev/null 2>&1 || return 0
  (cd "$(dirname "$OUT")" && zip -qr ~/Desktop/mac-pilot-ddg.zip "$(basename "$OUT")") && echo "Saved ~/Desktop/mac-pilot-ddg.zip"
}
cleanup() { trap - EXIT INT TERM; stop_server; package_results; ./bench/mac/teardown.sh; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

./bench/mac/setup.sh

# Unprivileged port: the server never runs as root. Lab pages carry an explicit :8443 in every URL
# (hostnames, paths and same-origin/same-site/cross-site relationships are unchanged).
PORT=8443
node packages/leak-lab/src/server.ts --port $PORT --ws-port 8444 --public-port $PORT --results "$OUT" > "$OUT/ddg-server.log" 2>&1 &
SRV=$!
sleep 2
curl -sf --max-time 5 --cacert "$CAROOT/rootCA.pem" https://lab.test:8443/manual -o /dev/null || { echo "Test server not reachable at https://lab.test:8443/manual (see $OUT/ddg-server.log)"; exit 1; }
echo "Test server OK (TLS trusted, hostname mapped)."
{ echo "date: $(date -u +%FT%TZ)"; sw_vers; echo "DuckDuckGo $DDGV"; echo "commit: $(git rev-parse --short HEAD)"; echo "mode: manual, real DuckDuckGo window, default protections, existing DuckDuckGo profile; lab reached via /etc/hosts on explicit port 8443 (server unprivileged)"; } > "$OUT/environment.txt"
open -a DuckDuckGo "https://lab.test:8443/manual"
cat <<TXT

In the DuckDuckGo window (lab.test:8443/manual):
  Browser label:  duckduckgo-macos-$DDGV-default
  For "newsletter", then "phone", 3 times each:
    Start a new run → open the scenario page → follow the on-screen steps → close that tab → Record result.
  Leave DuckDuckGo's protections at their defaults.
Press Enter here when all 6 runs are recorded (or Ctrl-C to abort; cleanup runs either way).
TXT
read -r _
stop_server
python3 bench/analyse.py "$OUT" >/dev/null || true
package_results
