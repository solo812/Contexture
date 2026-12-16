#!/usr/bin/env bash
# Use local release files and image builds. Never install clients into the real home.
set -euo pipefail
assets="$PWD/target/release-assets"
archive="${1:?Pass the filename returned by npm pack}"
version=$(node -p 'require("./manifest.json").version')
root=$(mktemp -d)
export DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}"
export HOME="$root/home" XDG_CONFIG_HOME="$root/config" CTX_ASSETS="$root/downloads"
export CTX_DOCKER="$(command -v docker)"
mkdir -p "$root/bin" "$HOME" "$CTX_ASSETS" "$root/app"
cd "$root"
tar -xzf "$assets/$archive"
tar -xzf "$assets/contexture.tar.gz"
sed -i.bak 's|ghcr.io/solo812/contexture-|contexture-fixture-|g' "contexture/$version/compose.yaml"
tar -czf "$CTX_ASSETS/contexture.tar.gz" contexture
(cd "$CTX_ASSETS" && shasum -a 256 contexture* > checksums.sha256)
cat > bin/curl <<'SH'
#!/bin/sh
set -eu
case "$6" in
  */releases/latest/download/*|*/releases/download/*) cp "$CTX_ASSETS/${6##*/}" "$8" ;;
  *) exit 1 ;;
esac
SH
cat > bin/docker <<'SH'
#!/bin/sh
case "$*" in *"compose "*" pull") exit 0 ;; esac
exec "$CTX_DOCKER" "$@"
SH
for agent in codex claude gemini; do
  printf '#!/bin/sh\nexit 1\n' > "bin/$agent"
done
chmod +x bin/*
export PATH="$root/bin:$PATH" CONTEXTURE_NAME="fixture-$$"
project="$CONTEXTURE_NAME-contexture"
cd app
git init -q
cli() { node "$root/package/cli.mjs" "$@"; }
cleanup() {
  if [ -e "contexture/$version/compose.yaml" ]; then
    CONTEXTURE_WORKTREE=cleanup CONTEXTURE_STATE_DIR="$XDG_CONFIG_HOME/contexture/state" \
      docker compose -p "$project" -f "contexture/$version/compose.yaml" down
  fi
}
trap cleanup EXIT
cli install
cli status
cli doctor
test ! -e "$HOME/.config/contexture/bin/contexture"
test -f contexture/config.json
test ! -e contexture/deployment.json
cli migrate --dry-run "$version"
node - "$version" <<'NODE'
const {spawnSync}=require('node:child_process');
const m=require('./contexture/'+process.argv[2]+'/plugins/contexture/.mcp.json').mcpServers.contexture;
const request=JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}}});
const result=spawnSync(m.command,m.args,{input:request+'\n',encoding:'utf8',timeout:15000});
if(!result.stdout?.includes('serverInfo'))throw Error(result.stderr||result.stdout||'MCP failed');
NODE
cli stop
cli backup
stamp=$(find "$XDG_CONFIG_HOME/contexture/recovery" -name snapshot.json | sort | tail -1)
stamp=$(basename "$(dirname "$stamp")")
echo '{}' > contexture/products/temporary.json
cli restore "$stamp"
test ! -e contexture/products/temporary.json
cli start
cli update "$version"
cli uninstall
test -f contexture/manifest.json
unset CONTEXTURE_NAME
cli install
cli doctor
