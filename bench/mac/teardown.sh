#!/usr/bin/env bash
# Restores the Mac exactly: removes the Leak Lab /etc/hosts block and the local test CA.
set -euo pipefail
cd "$(dirname "$0")/../.."
sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
command -v mkcert >/dev/null && mkcert -uninstall || true
rm -rf .tmp/certs
grep -q "leak-lab" /etc/hosts && echo "WARNING: leak-lab entries still in /etc/hosts" || echo "Restored: /etc/hosts has no Leak Lab entries; local test certificate removed."
