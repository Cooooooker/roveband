#!/usr/bin/env bash
# Creates the OTA keys once, outside the repository:
#   root     the trust anchor baked into every installed app; keep root.secret offline after certifying
#   release  signs code packages (CI secret), certified by the root for this app id
#   update   signs latest.json (CI secret)
# Prints only file names, never key material.
set -euo pipefail
. "$(dirname "$0")/env.sh"
check_nsh

mkdir -p "$KEYS"
chmod 700 "$KEYS"
for name in root release update; do
  if [ -f "$KEYS/$name.secret" ]; then
    echo "keep  $KEYS/$name.{pub,secret}"
  else
    "$NSH" keygen "$KEYS/$name" >/dev/null
    chmod 600 "$KEYS/$name.secret"
    echo "made  $KEYS/$name.{pub,secret}"
  fi
done
"$NSH" certify --root "$KEYS/root.secret" --key "$KEYS/release.pub" --apps "$APP_ID" --days "${CERT_DAYS:-365}" -o "$KEYS/release.cert" >/dev/null
echo "made  $KEYS/release.cert (for $APP_ID)"
echo "next: move root.secret offline once the baseline apps are built; CI needs release.secret, release.cert, update.secret"
