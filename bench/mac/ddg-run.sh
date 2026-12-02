#!/usr/bin/env bash
# DuckDuckGo for macOS: manual pilot against Leak Lab (newsletter + phone, 3 runs each).
# DuckDuckGo has no command-line profile or host-mapping flags, so this is the one part that
# temporarily changes system settings (see setup.sh). Cleanup is registered BEFORE any change
# and runs on success, error or Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=${OUT:-results/$(date -u +%Y-%m-%d)-mac-pilot-ddg}
mkdir -p "$OUT"
[ -d /Applications/DuckDuckGo.app ] || { echo "DuckDuckGo.app not found in /Applications"; exit 1; }
DDGV=$(defaults read "/Applications/DuckDuckGo.app/Contents/Info" CFBundleShortVersionString)
SRV=""; SUDO_SRV=0
stop_server() {
  [[ "${SRV:-}" =~ ^[0-9]+$ ]] && [ "$SRV" -gt 1 ] || return 0
  ps -p "$SRV" -o command= 2>/dev/null | grep -q "packages/leak-lab/src/server.ts" || { echo "Not stopping PID $SRV: not the Leak Lab server"; return 0; }
  if [ $SUDO_SRV = 1 ]; then sudo kill "$SRV" 2>/dev/null || true; else kill "$SRV" 2>/dev/null || true; fi
  SRV=""
}
cleanup() { trap - EXIT INT TERM; stop_server; ./bench/mac/teardown.sh; [ -d "$OUT" ] && sudo chown -R "$(id -un)" "$OUT" 2>/dev/null || true; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

./bench/mac/setup.sh

# Prefer running the server WITHOUT root: recent macOS lets ordinary users listen on port 443.
if node -e "require('net').createServer().listen(443,'127.0.0.1',function(){this.close();}).on('error',()=>process.exit(1))" 2>/dev/null; then
  node packages/leak-lab/src/server.ts --port 443 --results "$OUT" > "$OUT/ddg-server.log" 2>&1 &
  SRV=$!
else
  echo "Port 443 needs administrator rights on this Mac; starting the test server with sudo."
  SUDO_SRV=1
  sudo "$(which node)" packages/leak-lab/src/server.ts --port 443 --results "$OUT" > "$OUT/ddg-server.log" 2>&1 &
  SRV=$!
fi
sleep 2
curl -sf --max-time 5 --cacert "$(mkcert -CAROOT)/rootCA.pem" https://lab.test/manual -o /dev/null || { echo "Test server not reachable at https://lab.test/manual (see $OUT/ddg-server.log)"; exit 1; }
echo "Test server OK (TLS trusted, hostname mapped)."
{ echo "date: $(date -u +%FT%TZ)"; sw_vers; echo "DuckDuckGo $DDGV"; echo "commit: $(git rev-parse --short HEAD)"; echo "mode: manual, real DuckDuckGo window, default protections, existing DuckDuckGo profile"; } > "$OUT/environment.txt"
open -a DuckDuckGo "https://lab.test/manual"
cat <<TXT

In the DuckDuckGo window (lab.test/manual):
  Browser label:  duckduckgo-macos-$DDGV-default
  For "newsletter", then "phone", 3 times each:
    Start a new run → open the scenario page → follow the on-screen steps → close that tab → Record result.
  Leave DuckDuckGo's protections at their defaults.
Press Enter here when all 6 runs are recorded (or Ctrl-C to abort; cleanup runs either way).
TXT
read -r _
stop_server
python3 bench/analyse.py "$OUT" >/dev/null || true
cd results && zip -qr ~/Desktop/mac-pilot-ddg.zip "$(basename "$OUT")" && echo "Saved ~/Desktop/mac-pilot-ddg.zip"
