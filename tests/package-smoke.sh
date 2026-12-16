#!/usr/bin/env bash
set -euo pipefail
assets="$PWD/target/release-assets"
version=$(node -p 'require("./manifest.json").version')
root=$(mktemp -d)
cd "$root"
git init -q
export XDG_CONFIG_HOME="$root/private" CONTEXTURE_NAME=fixture
mkdir -p "$root/app"
cd "$root/app"
git init -q
tar -xzf "$assets/contexture.tar.gz"
bundle="contexture/$version"
export CONTEXTURE_WORKTREE="local-$(node -p "require('crypto').createHash('sha256').update(process.cwd()).digest('hex').slice(0,24)")"
export CONTEXTURE_STATE_DIR="$XDG_CONFIG_HOME/contexture/state"
export CONTEXTURE_UID="$(id -u)" CONTEXTURE_GID="$(id -g)"
export CONTEXTURE_PORT="$(node -e "let s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
export COMPOSE_PROJECT_NAME="fixture-$$-contexture"
sed -i.bak 's|ghcr.io/solo812/contexture-|contexture-fixture-|g' "$bundle/compose.yaml"
compose() { docker compose --env-file /dev/null -f "$bundle/compose.yaml" "$@"; }
cleanup() { compose down; }
trap cleanup EXIT
node "$bundle/distribution/manage.mjs" migrate
compose up --pull never -d --wait
curl -fsS "http://127.0.0.1:$CONTEXTURE_PORT/health/ready"
curl -fsS "http://127.0.0.1:$CONTEXTURE_PORT/" | grep 'id="root"'
