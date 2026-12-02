#!/usr/bin/env bash
# Restores the Mac: removes the Leak Lab /etc/hosts block, untrusts AND deletes the local test CA, removes test certs.
# Safe to run more than once.
set -uo pipefail
cd "$(dirname "$0")/../.."
if grep -q "# >>> leak-lab" /etc/hosts; then
  sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
fi
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder 2>/dev/null || true
if command -v mkcert >/dev/null; then
  CAROOT="$(mkcert -CAROOT)"
  mkcert -uninstall || true
  # delete the CA private key too, so no certificate can ever be issued from it again
  case "$CAROOT" in */mkcert) rm -rf "$CAROOT" ;; esac
fi
rm -rf .tmp/certs
ok=1
grep -q "leak-lab" /etc/hosts && { echo "WARNING: leak-lab entries still in /etc/hosts"; ok=0; }
security find-certificate -a -c "mkcert" /Library/Keychains/System.keychain >/dev/null 2>&1 && { echo "WARNING: an mkcert certificate is still in the System keychain"; ok=0; }
if [ -f /etc/hosts.leaklab-backup ] && [ $ok = 1 ]; then
  if diff -q /etc/hosts /etc/hosts.leaklab-backup >/dev/null; then sudo rm -f /etc/hosts.leaklab-backup; echo "Verified: /etc/hosts is identical to the backup taken before setup (backup removed)."
  else echo "NOTE: /etc/hosts differs from /etc/hosts.leaklab-backup (another program may have changed it). Backup kept; compare with: diff /etc/hosts.leaklab-backup /etc/hosts"; fi
fi
[ $ok = 1 ] && echo "Restored: no Leak Lab hosts entries, test CA untrusted and deleted, test certificates removed."
