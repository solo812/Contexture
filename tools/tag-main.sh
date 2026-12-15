#!/usr/bin/env bash
set -euo pipefail

if [[ $GITHUB_EVENT_NAME != push || $GITHUB_REF != refs/heads/main || $GITHUB_SHA != "$(git rev-parse HEAD)" ]]; then
  echo 'Expected the checked-out commit from a push to main.' >&2
  exit 1
fi

version=$(git show "$GITHUB_SHA:version.txt")
if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo 'Expected a numeric plugin release in version.txt.' >&2
  exit 1
fi
tag="release-$version-${GITHUB_SHA:0:12}"
# Pushing the identical ref twice succeeds. A conflicting tag is never moved.
git push origin "$GITHUB_SHA:refs/tags/$tag"
