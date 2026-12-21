#!/usr/bin/env bash
# Personal Apple Silicon build. No Developer ID or notarization is performed.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -s) == Darwin ]] || { echo 'A macOS build host is required.' >&2; exit 1; }

pnpm package --arch arm64
name='YouTube Music Desktop App'
app="$PWD/out/$name-darwin-arm64/$name.app"
frameworks="$app/Contents/Frameworks"
native='Contents/Resources/app.asar.unpacked/node_modules/@xosms/xosms-darwin-arm64/xosms.darwin-arm64.node'
dest="$PWD/out/make/zip/darwin/arm64"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Forge changes the helper names, Info.plists and ASAR after the fuse step.
# Finish all changes first, then sign the nested apps before the outer app.
# Leave the pre-signed native library intact because ASAR records its hash.
for helper in "$frameworks"/*.app; do
  codesign --force --sign - --timestamp=none "$helper"
done
codesign --force --sign - --timestamp=none "$app"

verify_app() {
  local bundle="$1"
  lipo "$bundle/Contents/MacOS/youtube-music-desktop-app" -verify_arch arm64
  lipo "$bundle/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework" -verify_arch arm64
  lipo "$bundle/$native" -verify_arch arm64
  codesign --verify --deep --strict --all-architectures --verbose=2 "$bundle"
  codesign --verify --strict --verbose=2 "$bundle/$native"
  codesign --display --verbose=2 "$bundle"
}

verify_app "$app"
# Check what a recipient gets after extracting the ZIP, before publishing it.
zip="$tmp/YTMDesktop-Apple-Silicon.zip"
ditto -c -k --keepParent "$app" "$zip"
ditto -x -k "$zip" "$tmp/extracted"
verify_app "$tmp/extracted/$name.app"
shasum -a 256 "$zip"
mkdir -p "$dest"
mv "$zip" "$dest/"
echo "Verified archive at $dest/YTMDesktop-Apple-Silicon.zip"
