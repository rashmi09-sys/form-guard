#!/usr/bin/env bash
# Restores the Mac after the DuckDuckGo benchmark. Safe to run more than once.
#   1. removes the marked Leak Lab block from /etc/hosts and checks it against the pre-setup backup
#   2. untrusts the experiment-only test CA, VERIFIES it is gone from the System and login keychains,
#      and only then deletes its private key. If removal cannot be verified, the CA files are kept
#      and exact manual removal commands are printed.
set -uo pipefail
cd "$(dirname "$0")/../.."
export CAROOT="$PWD/.tmp/leaklab-ca"
SYS_KC=/Library/Keychains/System.keychain
USER_KC="$HOME/Library/Keychains/login.keychain-db"
ok=1

# --- 1. hosts file ---
if grep -q "# >>> leak-lab" /etc/hosts; then
  sudo sed -i '' '/# >>> leak-lab/,/# <<< leak-lab/d' /etc/hosts
fi
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder 2>/dev/null || true
if grep -q "leak-lab" /etc/hosts; then echo "WARNING: leak-lab entries still in /etc/hosts"; ok=0; fi
if [ -f /etc/hosts.leaklab-backup ]; then
  if diff -q /etc/hosts /etc/hosts.leaklab-backup >/dev/null; then
    sudo rm -f /etc/hosts.leaklab-backup; echo "Verified: /etc/hosts is identical to the pre-setup backup (backup removed)."
  else
    echo "NOTE: /etc/hosts differs from /etc/hosts.leaklab-backup (another program may have changed it). Backup KEPT."
    echo "      Compare with: diff /etc/hosts.leaklab-backup /etc/hosts"; ok=0
  fi
fi

# --- 2. test CA ---
FP=""
[ -f .tmp/leaklab-ca.sha1 ] && FP=$(cat .tmp/leaklab-ca.sha1)
[ -z "$FP" ] && [ -f "$CAROOT/rootCA.pem" ] && FP=$(openssl x509 -noout -fingerprint -sha1 -in "$CAROOT/rootCA.pem" | cut -d= -f2 | tr -d :)
in_kc() { security find-certificate -a -Z "$1" 2>/dev/null | tr -d ' ' | grep -qi "SHA-1hash:$FP"; }
if [ -n "$FP" ]; then
  if [ -f "$CAROOT/rootCA.pem" ] && command -v mkcert >/dev/null; then
    mkcert -uninstall || echo "mkcert -uninstall reported an error; verifying the keychains directly…"
  fi
  still=""
  in_kc "$SYS_KC" && still="$still system"
  [ -f "$USER_KC" ] && in_kc "$USER_KC" && still="$still login"
  # mkcert also installs into Java's trust store when a JDK is present; check it by exact fingerprint
  FPC=$(echo "$FP" | sed 's/../&:/g; s/:$//')
  JCACERTS=""
  if /usr/libexec/java_home >/dev/null 2>&1 && command -v keytool >/dev/null; then
    JCACERTS="$(/usr/libexec/java_home)/lib/security/cacerts"
    if keytool -list -v -keystore "$JCACERTS" -storepass changeit 2>/dev/null | grep -qi "SHA1: *$FPC"; then
      JALIAS=$(keytool -list -v -keystore "$JCACERTS" -storepass changeit 2>/dev/null | awk -v fp="$FPC" 'BEGIN{IGNORECASE=1} /^Alias name:/{a=substr($0,13)} index(toupper($0), toupper(fp)){print a; exit}')
      still="$still java"
    fi
  fi
  if [ -z "$still" ]; then
    echo "Verified: test CA $FP is in none of: System keychain, login keychain${JCACERTS:+, Java cacerts}."
    rm -rf "$CAROOT" .tmp/certs .tmp/leaklab-ca.sha1   # delete the CA private key only after verification
    echo "Deleted the test CA private key and test certificates."
  else
    ok=0
    echo "WARNING: test CA $FP is still trusted in:$still. CA files KEPT in $CAROOT for recovery."
    echo "Remove it manually, then re-run this script:"
    [[ "$still" == *system* ]] && echo "  sudo security delete-certificate -Z $FP $SYS_KC"
    [[ "$still" == *login* ]] && echo "  security delete-certificate -Z $FP \"$USER_KC\""
    [[ "$still" == *java* ]] && echo "  sudo keytool -delete -alias \"$JALIAS\" -keystore \"$JCACERTS\" -storepass changeit   # removes only this alias (fingerprint $FPC)"
  fi
else
  rm -rf .tmp/certs
  echo "No test CA was created (nothing to remove)."
fi

[ $ok = 1 ] && echo "Restored: no Leak Lab hosts entries; test CA untrusted, verified absent, and deleted." || { echo "Teardown INCOMPLETE: see warnings above."; exit 1; }
