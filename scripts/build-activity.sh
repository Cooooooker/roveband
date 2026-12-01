#!/usr/bin/env bash
# Builds the Live Activity's widget extension (ios/RovebandActivity) for devices and the simulator, unsigned, into
# <root>/ios/RovebandActivity/build/<sdk>/RovebandActivity.appex, where nsh.json `ios.extensions` finds it.
#   scripts/build-activity.sh [root]   (default: the repository; scripts/package.sh passes its staged copy)
set -euo pipefail
root="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
dir="$root/ios/RovebandActivity"
command -v xcodegen >/dev/null || { echo "error: xcodegen is needed (brew install xcodegen)" >&2; exit 1; }
(cd "$dir" && xcodegen generate --quiet)
for sdk in iphoneos iphonesimulator; do
  derived="$dir/build/derived-$sdk"
  xcodebuild -quiet -project "$dir/RovebandActivity.xcodeproj" -scheme RovebandActivity -configuration Release \
    -sdk "$sdk" -derivedDataPath "$derived" CODE_SIGNING_ALLOWED=NO build
  rm -rf "$dir/build/$sdk"
  mkdir -p "$dir/build/$sdk"
  cp -R "$derived/Build/Products/Release-$sdk/RovebandActivity.appex" "$dir/build/$sdk/"
done
echo "built the Live Activity extension -> $dir/build"
