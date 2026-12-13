#!/usr/bin/env bash
set -euo pipefail
base="${DOCS_BASE:-/}"
export DOCS_ROOT="${base%/}/"
DOCS_VERSIONS=$(node scripts/published-doc-versions.mjs)
export DOCS_VERSIONS
if [[ -z "$DOCS_VERSIONS" ]]; then
  printf '%s\n' '没有可部署的 npm 版本；保留现有 Pages 站点。' >&2
  exit 1
fi

IFS=, read -ra releases <<< "$DOCS_VERSIONS"
for version in "${releases[@]}"; do
  [[ -f "docs/releases/$version/index.md" ]] || {
    printf '缺少 npm 版本 %s 的文档。\n' "$version" >&2
    exit 1
  }
done

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/v"
out="$PWD/docs/site/.vitepress/dist"
# Prose and theme may receive corrections. Build the demo from the release tag,
# never from the current branch, even when the package.json versions match.
for version in "${releases[@]}"; do
  dir="$tmp/tag"
  mkdir "$dir"
  git archive "v$version" | tar -x -C "$dir"
  (
    cd "$dir"
    test "$(node -p "require('./package.json').version")" = "$version"
    pnpm install --frozen-lockfile
    npm run docs:demo
  )
  export DOCS_PUBLIC_DIR="$dir/docs/site/public" DOCS_VERSION="$version"
  DOCS_BASE="${DOCS_ROOT}v/$version/" pnpm exec vitepress build docs/site --outDir "$tmp/v/$version"
  if [[ "$version" == "${releases[0]}" ]]; then
    DOCS_BASE="$DOCS_ROOT" pnpm exec vitepress build docs/site --outDir "$tmp/root"
  fi
  rm -rf "$dir"
done
mv "$tmp/v" "$tmp/root/v"
node scripts/check-versioned-docs.mjs "$tmp/root" "$DOCS_VERSIONS"
# Replace, don't merge: obsolete versions and the old /main/ must not survive.
mkdir -p "$(dirname "$out")"
if [[ -d "$out" ]]; then mv "$out" "$tmp/previous"; fi
mv "$tmp/root" "$out"
