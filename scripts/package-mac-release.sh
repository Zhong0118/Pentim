#!/bin/bash
set -euo pipefail

# Run from the repository root after a production Tauri app,dmg build.
version=$(node -p "require('./src-tauri/tauri.conf.json').version")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
image="src-tauri/target/release/bundle/dmg/Pentim_${version}_aarch64.dmg"
destination=${1:?Specify the output directory}
filename="Pentim-${version}-arm64.dmg"
mount_dir=$(mktemp -d)
mounted=false
cleanup() {
  if "$mounted"; then hdiutil detach "$mount_dir" >/dev/null; fi
  rmdir "$mount_dir"
}
trap cleanup EXIT

hdiutil verify "$image"
hdiutil attach -readonly -nobrowse -mountpoint "$mount_dir" "$image" >/dev/null
mounted=true
apps=("$mount_dir"/*.app)
[[ ${#apps[@]} == 1 && "${apps[0]}" == "$mount_dir/Pentim.app" ]]
app=${apps[0]}
plist="$app/Contents/Info.plist"
[[ $(plutil -extract CFBundleIdentifier raw "$plist") == com.pentim.app ]]
[[ $(plutil -extract CFBundleShortVersionString raw "$plist") == "$version" ]]
[[ $(lipo -archs "$app/Contents/MacOS/pentim") == arm64 ]]
[[ $(readlink "$mount_dir/Applications") == /Applications ]]
codesign --verify --deep --strict "$app"

mkdir -p "$destination"
cp "$image" "$destination/$filename"
archive="src-tauri/target/release/bundle/macos/Pentim.app.tar.gz"
update="Pentim-${version}-arm64.app.tar.gz"
[[ -s "$archive" && -s "$archive.sig" ]]
cp "$archive" "$destination/$update"
cp "$archive.sig" "$destination/$update.sig"
cd "$destination"
shasum -a 256 "$filename" > "$filename.sha256"
shasum -a 256 -c "$filename.sha256"
