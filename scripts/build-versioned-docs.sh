#!/usr/bin/env bash
# Assemble the latest published docs at /, tag snapshots at /v/<version>/ and main at /main/.
set -euo pipefail
base="${DOCS_BASE:-/}"
export DOCS_ROOT="${base%/}/"
DOCS_VERSIONS=$(node scripts/published-doc-versions.mjs)
export DOCS_VERSIONS
dist=docs/site/.vitepress/dist
out="$PWD/$dist"
picker="$PWD/docs/site/.vitepress/theme/VersionPicker.vue"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/v"

DOCS_VERSION=main DOCS_BASE="${DOCS_ROOT}main/" npm run docs:build
mv "$out" "$tmp/main"
if [[ -z "$DOCS_VERSIONS" ]]; then
  # Before the first release, serve the explicitly labelled preview at both entry points.
  DOCS_VERSION=main DOCS_BASE="$DOCS_ROOT" pnpm exec vitepress build docs/site
else
  IFS=, read -ra releases <<< "$DOCS_VERSIONS"
  for version in "${releases[@]}"; do
    dir="$tmp/tag"
    mkdir "$dir"
    git archive "v$version" | tar -x -C "$dir"
    (
      cd "$dir"
      test "$(node -p "require('./package.json').version")" = "$version"
      # Navigation belongs to this deployment; keep the tagged guide, plugin and demo intact.
      cp "$picker" docs/site/.vitepress/theme/VersionPicker.vue
      pnpm install --frozen-lockfile
      DOCS_VERSION="$version" DOCS_BASE="${DOCS_ROOT}v/$version/" npm run docs:build
      mv "$dist" "$tmp/v/$version"
      if [[ "$version" == "${releases[0]}" ]]; then
        # Reuse this release's built demo; rebuild only VitePress for root-relative deep links.
        DOCS_VERSION="$version" DOCS_BASE="$DOCS_ROOT" pnpm exec vitepress build docs/site
        mv "$dist" "$out"
      fi
    )
    rm -rf "$dir"
  done
fi
mv "$tmp/main" "$out/main"
mv "$tmp/v" "$out/v"
