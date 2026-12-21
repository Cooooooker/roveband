#!/usr/bin/env bash
# Builds an installable app for one platform.
#   scripts/package.sh <macos|ios-simulator|ios|android> [--updater] [-- extra nsh package flags]
# --updater bakes the OTA trust into the app: the feed URL, the manifest's public key and the package root.
# Those cannot change after install, so a release baseline is always built with --updater.
set -euo pipefail
. "$(dirname "$0")/env.sh"
check_nsh

target="${1:?target: macos, ios-simulator, ios or android}"
shift
updater=0
if [ "${1:-}" = "--updater" ]; then updater=1; shift; fi
[ "${1:-}" = "--" ] && shift

stage="$(mktemp -d "${TMPDIR:-/tmp}/roveband-stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
# A clean copy, so the injected updater never lands in the working tree.
(cd "$ROOT" && git ls-files -z --cached --others --exclude-standard | xargs -0 -I{} rsync -R "{}" "$stage/")

if [ "$updater" = 1 ]; then
  [ -f "$KEYS/update.pub" ] || { echo "error: run scripts/keys.sh first" >&2; exit 1; }
  # What goes in now stays in the installed app for good: an empty or wrong feed cannot be fixed by an update.
  need FEED_URL "ROVEBAND_FEED_URL: the latest.json URL the installed apps will poll"
  python3 "$ROOT/scripts/inject-updater.py" "$stage/nsh.json" "$FEED_URL" "$KEYS/update.pub" "$PACKAGE_ROOT" "${ROVEBAND_ALLOW_HTTP:-0}"
fi

# The Live Activity's widget extension is built apart and carried by the iOS packages (nsh.json `ios.extensions`).
case "$target" in ios|ios-simulator) "$ROOT/scripts/build-activity.sh" "$stage" ;; esac
# Since NSH 0.10 an unsigned macOS package gets no signature and no update archive: keep the ad hoc one by default.
if [ "$target" = macos ] && [[ " $* " != *" --sign "* ]]; then set -- "$@" --sign -; fi

version="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$stage/nsh.json")"
out="$DIST/$version/$target"
mkdir -p "$out"
(cd "$stage" && "$NSH" package --target "$target" -o "$out" "$@")
echo "packaged $APP_ID $version for $target -> $out (updater: $([ "$updater" = 1 ] && echo "$FEED_URL" || echo none))"
