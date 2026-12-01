#!/usr/bin/env bash
set -euo pipefail
sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
sudo pfctl -a com.apple/leaklab -F all 2>/dev/null || true
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder || true
echo "Removed Leak Lab hosts entries and port forwarding. (mkcert CA left installed: 'mkcert -uninstall' to remove.)"
