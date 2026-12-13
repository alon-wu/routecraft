#!/usr/bin/env bash
# Assemble main and immutable tag sources in one Pages artifact (Linux / CI).
set -euo pipefail
export DOCS_ROOT="${DOCS_BASE:-/}"
releases=()
while read -r tag; do
  if [[ $tag =~ ^v([0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?)$ ]]; then
    releases+=("${BASH_REMATCH[1]}")
  fi
done < <(git tag --sort=-version:refname --list 'v*')
DOCS_VERSIONS=$(IFS=,; printf '%s' "${releases[*]}")
export DOCS_VERSIONS
DOCS_VERSION=main DOCS_BASE="$DOCS_ROOT" npm run docs:build
out="$PWD/docs/site/.vitepress/dist/v"
mkdir -p "$out"
for version in "${releases[@]}"; do
  dir=$(mktemp -d)
  git archive "v$version" | tar -x -C "$dir"
  (
    cd "$dir"
    test "$(node -p "require('./package.json').version")" = "$version"
    pnpm install --frozen-lockfile
    DOCS_VERSION="$version" DOCS_BASE="${DOCS_ROOT}v/$version/" npm run docs:build
  )
  mv "$dir/docs/site/.vitepress/dist" "$out/$version"
  rm -rf "$dir"
done
