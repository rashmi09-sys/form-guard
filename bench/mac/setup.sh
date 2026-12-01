#!/usr/bin/env bash
# macOS setup for the competitive benchmark. Reversible with teardown.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
HOSTS=$(cat bench/mac/hosts.txt)
command -v mkcert >/dev/null || { echo "install mkcert: brew install mkcert nss"; exit 1; }
mkcert -install
mkdir -p .tmp/certs
# shellcheck disable=SC2086
mkcert -cert-file .tmp/certs/cert.pem -key-file .tmp/certs/key.pem $HOSTS
if ! grep -q "# >>> leak-lab" /etc/hosts; then
  { echo "# >>> leak-lab (remove with bench/mac/teardown.sh)"; echo "127.0.0.1 $HOSTS"; echo "# <<< leak-lab"; } | sudo tee -a /etc/hosts >/dev/null
fi
# Forward :443 → :8443 on loopback so browsers using /etc/hosts reach the unprivileged Leak Lab server.
echo "rdr pass on lo0 inet proto tcp from any to 127.0.0.1 port 443 -> 127.0.0.1 port 8443" | sudo pfctl -a com.apple/leaklab -f - 2>/dev/null
sudo pfctl -E 2>/dev/null || true
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
echo "Leak Lab hosts mapped; 443→8443 forwarding enabled. Run bench/mac/teardown.sh when done."
