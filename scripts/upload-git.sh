#!/usr/bin/env bash
# An upload command for release.sh when the feed is a Git repository served as static files (a public GitHub
# repository through raw.githubusercontent.com, GitHub Pages): copies FILE to DEST in the clone at ROVEBAND_FEED_REPO,
# then commits and pushes it. Use it as ROVEBAND_UPLOAD='scripts/upload-git.sh "$FILE" "$DEST"'.
set -euo pipefail
file="${1:?file}" dest="${2:?destination path}"
repo="${ROVEBAND_FEED_REPO:?ROVEBAND_FEED_REPO: the clone of the feed repository}"
mkdir -p "$repo/$(dirname "$dest")"
cp "$file" "$repo/$dest"
git -C "$repo" add -- "$dest"
git -C "$repo" commit -qm "Publish $dest"
git -C "$repo" push -q
echo "published $dest"
