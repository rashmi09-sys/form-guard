#!/usr/bin/env bash
# Temporary macOS setup for the DuckDuckGo (manual) benchmark. Reversible with bench/mac/teardown.sh.
# Changes, all temporary:
#   1. /etc/hosts: one marked block mapping Leak Lab test hostnames to 127.0.0.1 (a backup copy is made first)
#   2. a local mkcert test CA trusted in the System keychain, plus one certificate for the test hostnames
set -euo pipefail
cd "$(dirname "$0")/../.."
# Dedicated, experiment-only certificate authority (never your default mkcert CA, never any existing certificate).
export CAROOT="$PWD/.tmp/leaklab-ca"
HOSTS=$(cat bench/mac/hosts.txt)
command -v mkcert >/dev/null || { echo "Install mkcert first:  brew install mkcert"; exit 1; }
if grep -q "# >>> leak-lab" /etc/hosts; then echo "/etc/hosts already has a leak-lab block; run bench/mac/teardown.sh first"; exit 1; fi
if [ -e /etc/hosts.leaklab-backup ]; then echo "/etc/hosts.leaklab-backup already exists (from an earlier run?). Not overwriting it. Run bench/mac/teardown.sh, or inspect it first: diff /etc/hosts.leaklab-backup /etc/hosts"; exit 1; fi
sudo cp -p /etc/hosts /etc/hosts.leaklab-backup
echo "Backed up /etc/hosts to /etc/hosts.leaklab-backup"
mkdir -p "$CAROOT"
mkcert -install   # creates a NEW CA in .tmp/leaklab-ca and trusts it (asks for your password)
openssl x509 -noout -fingerprint -sha1 -in "$CAROOT/rootCA.pem" | cut -d= -f2 | tr -d : > .tmp/leaklab-ca.sha1
echo "Test CA fingerprint (SHA-1): $(cat .tmp/leaklab-ca.sha1)"
mkdir -p .tmp/certs
# shellcheck disable=SC2086
mkcert -cert-file .tmp/certs/cert.pem -key-file .tmp/certs/key.pem $HOSTS
{ echo "# >>> leak-lab (remove with bench/mac/teardown.sh)"; echo "127.0.0.1 $HOSTS"; echo "# <<< leak-lab"; } | sudo tee -a /etc/hosts >/dev/null
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
echo "Setup done. Test hostnames (including connect.facebook.net) now point to this Mac until teardown."
