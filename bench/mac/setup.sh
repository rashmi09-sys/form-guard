#!/usr/bin/env bash
# One-time macOS setup for the DuckDuckGo (manual) part of the benchmark.
# Chrome and Brave runs do NOT need this (they map hostnames internally).
# Reversible with bench/mac/teardown.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
HOSTS=$(cat bench/mac/hosts.txt)
command -v mkcert >/dev/null || { echo "Install mkcert first:  brew install mkcert nss"; exit 1; }
mkcert -install                                   # adds a local CA to the macOS keychain (asks for your password)
mkdir -p .tmp/certs
# shellcheck disable=SC2086
mkcert -cert-file .tmp/certs/cert.pem -key-file .tmp/certs/key.pem $HOSTS
if ! grep -q "# >>> leak-lab" /etc/hosts; then
  { echo "# >>> leak-lab (remove with bench/mac/teardown.sh)"; echo "127.0.0.1 $HOSTS"; echo "# <<< leak-lab"; } | sudo tee -a /etc/hosts >/dev/null
fi
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
echo
echo "Done. Leak Lab hostnames now point to this Mac (including connect.facebook.net!)."
echo "Run bench/mac/teardown.sh when you finish the DuckDuckGo runs."
