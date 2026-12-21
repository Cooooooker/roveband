# Shared settings for the release scripts. Source it; every value can be overridden from the environment.
# shellcheck shell=bash

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The NSH release every build, package and OTA uses: shells and packages must share one runtime.
NSH_VERSION="${NSH_VERSION:-0.10.1}"
NSH="${NSH:-$HOME/.nsh-releases/v$NSH_VERSION/nsh/bin/nsh}"
# Signing keys live outside the repository. Never commit or print a .secret.
KEYS="${ROVEBAND_KEYS:-$HOME/.config/roveband/keys}"
APP_ID="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["id"])' "$ROOT/nsh.json")"
DIST="${DIST:-$ROOT/dist}"
# The update feed: a static host (any web server, object storage, a release page) serving latest.json, its .sig and
# the packages. Installers carry FEED_URL, the manifest key and the package root for good.
FEED_URL="${ROVEBAND_FEED_URL:-}"
PACKAGE_BASE_URL="${ROVEBAND_PACKAGE_BASE_URL:-}"
# The root installed apps trust for packages: your own root.pub (scripts/keys.sh), or a key a hosting service gives.
PACKAGE_ROOT="${ROVEBAND_PACKAGE_ROOT:-$KEYS/root.pub}"

need() {
  [ -n "${!1:-}" ] || { echo "error: $1 is not set ($2)" >&2; exit 1; }
}

check_nsh() {
  [ -x "$NSH" ] || { echo "error: nsh $NSH_VERSION not found at $NSH" >&2; exit 1; }
  "$NSH" --version | grep -q " $NSH_VERSION " || { echo "error: $NSH is not nsh $NSH_VERSION" >&2; exit 1; }
}
