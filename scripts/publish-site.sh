#!/usr/bin/env bash
# Publish only files from the stable release, even if a rebuild produced different bytes.
set -euo pipefail
tag=$1
site="$PWD/site"
mkdir -p published "$site"
gh release download "$tag" --repo "$GITHUB_REPOSITORY" --dir published \
  --pattern svguest_excalidraw-web.zip --pattern manifest.json --pattern svguest_excalidraw.plugin.js
unzip -q published/svguest_excalidraw-web.zip -d "$site"
test -s site/index.html
test -d site/assets
test -d site/fonts
test ! -e site/CNAME
test -z "$(find site -type l -print -quit)"
cmp published/manifest.json site/manifest.json
cmp published/svguest_excalidraw.plugin.js site/svguest_excalidraw.plugin.js
expected=$(jq -er '.pluginSha256' site/manifest.json)
actual=$(sha256sum site/svguest_excalidraw.plugin.js | cut -d ' ' -f 1)
test "$actual" = "$expected"
# The original v0.1.0 ZIP predates EdgeOne. Keep its published assets intact.
if [[ ! -f site/edgeone.json ]]; then
  cp edgeone.json site/
fi
jq -e '.headers | length > 0' site/edgeone.json >/dev/null

# An independent static history keeps the source tree out of the deployment.
# A normal fast-forward push also protects concurrent publishers.
export GIT_INDEX_FILE="$RUNNER_TEMP/site-index"
git -C site --git-dir="$PWD/.git" --work-tree="$site" add --all --force -- .
tree=$(git write-tree)
unset GIT_INDEX_FILE
set --
if [[ -n "$(git ls-remote --heads origin refs/heads/release)" ]]; then
  git fetch --no-tags --depth=1 origin refs/heads/release
  if [[ "$(git rev-parse 'FETCH_HEAD^{tree}')" == "$tree" ]]; then
    echo "The release branch already matches $tag."
    exit 0
  fi
  set -- -p FETCH_HEAD
fi
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "$@" -m "Publish $tag static site for EdgeOne")
git push origin "$commit:refs/heads/release"
