#!/usr/bin/env bash
# Builds an OTA release of the code in the working tree (its nsh.json version and build) for a static feed:
#   dist/ota/<version>/<id>-<build>.nshpkg     the signed package (upload to <package base>/<version>/)
#   dist/ota/feed/latest.json + latest.json.sig the signed manifest (upload last, to the feed)
# Upload order matters: the package first, the manifest and its signature last.
set -euo pipefail
. "$(dirname "$0")/env.sh"
check_nsh
need FEED_URL "ROVEBAND_FEED_URL: the latest.json URL the installed apps poll"
need PACKAGE_BASE_URL "ROVEBAND_PACKAGE_BASE_URL: the URL the package directories sit under, e.g. .../packages/generic/roveband"
for f in release.secret release.cert update.secret root.pub; do
  [ -f "$KEYS/$f" ] || { echo "error: $KEYS/$f missing (scripts/keys.sh)" >&2; exit 1; }
done

read -r version build < <(python3 -c 'import json,sys;a=json.load(open(sys.argv[1]));print(a["version"],a["build"])' "$ROOT/nsh.json")
pkg_dir="$DIST/ota/$version"
feed_dir="$DIST/ota/feed"
mkdir -p "$pkg_dir" "$feed_dir"
pkg="$pkg_dir/$APP_ID-$build.nshpkg"
notes="$(mktemp "${TMPDIR:-/tmp}/roveband-notes.XXXXXX")"
python3 - "$ROOT/release-notes.json" "$version" "$notes" <<'PY' || { echo "error: add \"$version\" to release-notes.json first" >&2; exit 1; }
import json, sys
notes = json.load(open(sys.argv[1]))
open(sys.argv[3], "w").write(notes[sys.argv[2]] + "\n")
PY

cd "$ROOT"
# Packages run on shells with this runtime or newer; shells and packages are both built with nsh $NSH_VERSION.
"$NSH" publish --key "$KEYS/release.secret" --cert "$KEYS/release.cert" --min-runtime "$NSH_VERSION" -o "$pkg"
"$NSH" verify "$pkg" --root "$KEYS/root.pub"
# The manifest is checked against the trust the installed apps carry: give it an nsh.json with that updater.
trust="$(mktemp -d "${TMPDIR:-/tmp}/roveband-trust.XXXXXX")"
trap 'rm -rf "$trust"' EXIT
cp "$ROOT/nsh.json" "$ROOT/App.tsx" "$trust/"
python3 "$ROOT/scripts/inject-updater.py" "$trust/nsh.json" "$FEED_URL" "$KEYS/update.pub" "$PACKAGE_ROOT" "${ROVEBAND_ALLOW_HTTP:-0}"
"$NSH" update-manifest --entry "$trust" --package "$pkg" --notes "$notes" --key "$KEYS/update.secret" \
  --base-url "${PACKAGE_BASE_URL%/}/$version/" -o "$feed_dir"
echo "OTA $version / $build:"
echo "  package  $pkg -> ${PACKAGE_BASE_URL%/}/$version/$(basename "$pkg")"
echo "  manifest $feed_dir/latest.json(.sig) -> ${FEED_URL:-<feed>}"
