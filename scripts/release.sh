#!/usr/bin/env bash
# One command from a code change to every installed app updating, through a static feed:
#   scripts/release.sh -m "What changed"    raise version (patch) and build, record the notes, commit, build and sign
#   scripts/release.sh                       release the version already in nsh.json (its notes must exist)
# Options: --push (push the commit), --skip-tests.
# With ROVEBAND_UPLOAD set it also uploads: a shell command run with $FILE (the local file) and $DEST (its path under
# the feed's base: the package at <version>/<file> under ROVEBAND_PACKAGE_BASE_URL, latest.json and its .sig next to
# ROVEBAND_FEED_URL; simplest when both share one base). The package goes first, the manifest last, so no manifest
# ever names a package that is not there yet. Examples: ROVEBAND_UPLOAD='aws s3 cp "$FILE" "s3://my-bucket/roveband/$DEST"',
# or for a feed kept in a Git repository: ROVEBAND_UPLOAD='scripts/upload-git.sh "$FILE" "$DEST"' (see that script).
set -euo pipefail
. "$(dirname "$0")/env.sh"
check_nsh
need FEED_URL "ROVEBAND_FEED_URL: the latest.json URL the installed apps poll"
need PACKAGE_BASE_URL "ROVEBAND_PACKAGE_BASE_URL: the URL the package directories sit under"

notes_text="" push=0 tests=1
while [ $# -gt 0 ]; do
  case "$1" in
    -m) notes_text="${2:?-m needs the release notes}"; shift 2 ;;
    --push) push=1; shift ;;
    --skip-tests) tests=0; shift ;;
    *) echo "unknown option $1" >&2; exit 1 ;;
  esac
done

cd "$ROOT"
[ -z "$(git status --porcelain)" ] || { echo "error: commit or stash your changes first; the release is built from HEAD" >&2; exit 1; }

if [ -n "$notes_text" ]; then
  python3 - "$ROOT/nsh.json" "$ROOT/release-notes.json" "$notes_text" <<'PY'
import json, re, sys
app_path, notes_path, text = sys.argv[1:]
src = open(app_path).read()
app = json.loads(src)
major, minor, patch = (int(x) for x in app["version"].split("."))
version, build = f"{major}.{minor}.{patch + 1}", app["build"] + 1
# Edit in place so the file keeps its layout.
src = re.sub(r'"version":\s*"[^"]+"', f'"version": "{version}"', src, count=1)
src = re.sub(r'"build":\s*\d+', f'"build": {build}', src, count=1)
open(app_path, "w").write(src)
notes = json.load(open(notes_path))
notes[version] = text
with open(notes_path, "w") as f:
    json.dump(notes, f, ensure_ascii=False, indent=2)
    f.write("\n")
print(f"version {version} / build {build}")
PY
fi

read -r version build < <(python3 -c 'import json,sys;a=json.load(open(sys.argv[1]));print(a["version"],a["build"])' "$ROOT/nsh.json")
python3 -c 'import json,sys;n=json.load(open(sys.argv[1]));sys.exit(0 if sys.argv[2] in n else 1)' "$ROOT/release-notes.json" "$version" \
  || { echo "error: add \"$version\" to release-notes.json, or pass -m" >&2; exit 1; }

if [ "$tests" = 1 ]; then
  "$NSH" check
  "$NSH" test
fi

if [ -n "$notes_text" ]; then
  git add nsh.json release-notes.json
  git commit -qm "release: OTA $version"
fi

"$ROOT/scripts/ota.sh"
pkg="$DIST/ota/$version/$APP_ID-$build.nshpkg"
feed="$DIST/ota/feed"

if [ -n "${ROVEBAND_UPLOAD:-}" ]; then
  upload() { FILE="$1" DEST="$2" bash -c "$ROVEBAND_UPLOAD"; }
  upload "$pkg" "$version/$(basename "$pkg")"
  upload "$feed/latest.json" "latest.json"
  upload "$feed/latest.json.sig" "latest.json.sig"
  # Static hosts and CDNs cache for a while (raw.githubusercontent.com about five minutes): wait for the new manifest.
  served=""
  for _ in $(seq 1 24); do
    served="$(curl -fsS -H 'Cache-Control: no-cache' "$FEED_URL" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["version"], d["package"]["build"])' 2>/dev/null || true)"
    [ "$served" = "$version $build" ] && break
    sleep 15
  done
  [ "$served" = "$version $build" ] || { echo "error: the feed serves ${served:-nothing readable}, expected $version $build" >&2; exit 1; }
  echo "the feed serves $served: installed apps find it at their next check"
else
  echo "upload the package first, then latest.json and latest.json.sig (or set ROVEBAND_UPLOAD)"
fi

if [ "$push" = 1 ]; then git push origin HEAD; fi
