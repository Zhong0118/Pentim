#!/bin/sh
# Exit 0 to skip Vercel build when only unrelated app files changed; exit 1 to build.
git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD -- \
  api \
  site \
  scripts/vercel-ignore.sh \
  src/styles/tokens.css \
  src/lib/comparison/pairDiff.ts \
  src/lib/comparison/lineAlignment.ts \
  src/lib/comparison/options.ts \
  src-tauri/icons/128x128.png \
  vercel.json \
  package.json \
  pnpm-lock.yaml \
  pnpm-workspace.yaml || exit 1
