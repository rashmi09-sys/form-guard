#!/usr/bin/env bash
# Restores the Mac: removes the Leak Lab /etc/hosts block, untrusts AND deletes the local test CA, removes test certs.
# Safe to run more than once.
set -uo pipefail
cd "$(dirname "$0")/../.."
# Dedicated, experiment-only certificate authority (never your default mkcert CA, never any existing certificate).
export CAROOT="$PWD/.tmp/leaklab-ca"
if grep -q "# >>> leak-lab" /etc/hosts; then
  sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
fi
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder 2>/dev/null || true
if command -v mkcert >/dev/null && [ -f "$CAROOT/rootCA.pem" ]; then
  mkcert -uninstall || true          # removes trust for THIS CA only
fi
rm -rf "$CAROOT" .tmp/certs          # delete the CA private key: nothing can ever be issued from it again
ok=1
grep -q "leak-lab" /etc/hosts && { echo "WARNING: leak-lab entries still in /etc/hosts"; ok=0; }
if [ -f .tmp/leaklab-ca.sha1 ]; then
  FP=$(cat .tmp/leaklab-ca.sha1)
  if security find-certificate -a -Z /Library/Keychains/System.keychain 2>/dev/null | tr -d ' ' | grep -qi "SHA-1hash:$FP"; then echo "WARNING: the test CA ($FP) is still in the System keychain"; ok=0
  else rm -f .tmp/leaklab-ca.sha1; echo "Verified: test CA $FP is not in the System keychain."; fi
fi
if [ -f /etc/hosts.leaklab-backup ] && [ $ok = 1 ]; then
  if diff -q /etc/hosts /etc/hosts.leaklab-backup >/dev/null; then sudo rm -f /etc/hosts.leaklab-backup; echo "Verified: /etc/hosts is identical to the backup taken before setup (backup removed)."
  else echo "NOTE: /etc/hosts differs from /etc/hosts.leaklab-backup (another program may have changed it). Backup kept; compare with: diff /etc/hosts.leaklab-backup /etc/hosts"; fi
fi
[ $ok = 1 ] && echo "Restored: no Leak Lab hosts entries, test CA untrusted and deleted, test certificates removed."
