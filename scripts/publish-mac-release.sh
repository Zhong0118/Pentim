#!/bin/bash
set -euo pipefail

tag=${1:?Specify the tag}
[[ "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { echo 'Expected vX.Y.Z' >&2; exit 1; }
version=${tag#v}
repo=${GITHUB_REPOSITORY:-Zhong0118/Pentim}
cd "${2:?Specify the verified artifact directory}"
file="Pentim-$version-arm64.dmg"
digest=$(shasum -a 256 "$file" | cut -d' ' -f1)
[[ $(cat "$file.sha256") == "$digest  $file" ]] || { echo 'Installer checksum mismatch' >&2; exit 1; }
jq -n --arg version "$version" --arg sha256 "$digest" --argjson bytes "$(wc -c < "$file")" \
  '{version:$version, sha256:$sha256, bytes:$bytes}' > pentim-release.json

# A retry must never replace an already public installer with a rebuild.
if existing=$(gh release view "$tag" -R "$repo" --json isDraft,isPrerelease,assets); then
  if [[ $(jq -r '.isDraft' <<< "$existing") == false ]]; then
    jq -e --arg file "$file" '
      (.isPrerelease == false) and
      ([$file, ($file + ".sha256"), "pentim-release.json"] - [.assets[] | select(.state == "uploaded") | .name] == [])
    ' <<< "$existing" >/dev/null || { echo 'Existing public release is incomplete' >&2; exit 1; }
    echo "$tag is already published"
    exit 0
  fi
else
  gh release create "$tag" -R "$repo" --verify-tag --draft --title "Pentim $version" \
    --notes 'Apple Silicon macOS · [官网下载与安装说明](https://www.moclab.top/pentim/)'
fi
gh release upload "$tag" -R "$repo" "$file" "$file.sha256" pentim-release.json --clobber

# Publish the set atomically. A late build of an older tag must not move Latest back.
latest=''
if response=$(gh api "repos/$repo/releases/latest" 2>&1); then
  latest=$(jq -r '.tag_name' <<< "$response")
elif [[ "$response" != *"HTTP 404"* ]]; then
  echo 'Cannot determine latest release' >&2
  exit 1
fi
promote=$(node -e 'console.log(!process.argv[2] || process.argv[1].localeCompare(process.argv[2], "en", {numeric:true}) > 0)' "$tag" "$latest")
gh release edit "$tag" -R "$repo" --draft=false --latest="$promote"
