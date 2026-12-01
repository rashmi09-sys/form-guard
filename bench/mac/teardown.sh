#!/usr/bin/env bash
set -euo pipefail
sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
echo "Removed Leak Lab entries from /etc/hosts. (The mkcert CA stays installed; remove with: mkcert -uninstall)"
