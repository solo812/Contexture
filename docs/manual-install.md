# Install Contexture without npm

Start at your application’s Git root on macOS or Linux with Docker Compose v2+, Node.js 22.14+, curl, shasum and tar. Use the same terminal throughout. Keep the portal on a trusted single-user machine because anyone who can reach it has owner access.

Prefer guided setup? [Use the npm installer](get-started/README.md).

## 1. Download one release

Choose one block. For a specific release, replace `x.x` with its [major.minor tag](https://github.com/solo812/Contexture/releases).

**Latest stable release**

```bash
release=https://github.com/solo812/Contexture/releases/latest/download
curl -fsSL "$release/contexture.tar.gz" -o contexture.tar.gz
```

**Specific release**

```bash
release=https://github.com/solo812/Contexture/releases/download/x.x
curl -fsSL "$release/contexture.tar.gz" -o contexture.tar.gz
```

## 2. Verify and extract

Continue in the same shell. Stop if verification fails. Extract only into a new version directory.

```bash
curl -fsSL "$release/checksums.sha256" -o checksums.sha256 &&
  grep '  contexture\.tar\.gz$' checksums.sha256 | shasum -a 256 -c - &&
  bundle=$(tar -tzf contexture.tar.gz | sed -nE 's|^(contexture/[0-9]+\.[0-9]+)/manifest\.json$|\1|p') &&
  test -n "$bundle" && test ! -e "$bundle" &&
  tar -xzf contexture.tar.gz && echo "Extracted $bundle"
```

Continue only if you see `Extracted contexture/<version>`. If the directory already exists, verify the existing bundle before reusing it.

## 3. Configure this checkout

Replace `helloworld` with your lowercase application key. Use another port for a second project. Keep the same state directory and worktree identity across upgrades.

```bash
export CONTEXTURE_NAME=helloworld
export COMPOSE_PROJECT_NAME="$CONTEXTURE_NAME-contexture"
export CONTEXTURE_PORT=4780
export CONTEXTURE_UID="$(id -u)" CONTEXTURE_GID="$(id -g)"
export CONTEXTURE_WORKTREE="local-$(node -p "require('crypto').createHash('sha256').update(process.cwd()).digest('hex').slice(0,24)")"
export CONTEXTURE_STATE_DIR="$HOME/.config/contexture/state"
```

## 4. Initialize a new handbook

For an unversioned handbook follow [first upgrade](operations.md#first-upgrade-from-an-unversioned-handbook). For a packaged installation follow [upgrade or downgrade](operations.md#upgrade-or-downgrade). This block uses only shell commands and creates empty inventories for one product. It never runs the npm installer.

```bash
(
  set -eu
  test -f "$bundle/compose.yaml"
  test ! -e contexture/manifest.json
  test ! -e contexture/products
  test ! -e contexture/inspector
  product="contexture/products/$CONTEXTURE_NAME"
  test ! -e contexture/config.json
  case "$CONTEXTURE_NAME" in ""|*[!a-z0-9-]*|-*) exit 1 ;; esac
  mkdir -p "$product" "$CONTEXTURE_STATE_DIR"
  grep -Fqx '/[0-9]*.[0-9]*/' contexture/.gitignore 2>/dev/null ||
    printf '\n/[0-9]*.[0-9]*/\n' >> contexture/.gitignore
  printf '{"application":"%s","version":"%s"}\n' "$CONTEXTURE_NAME" "${bundle##*/}" > contexture/config.json
  printf '{"format":"contexture/1","schemaVersion":"%s","repo":"%s","products":["%s"],"roots":{"%s":["."]}}\n' \
    "${bundle##*/}" "$CONTEXTURE_NAME" "$CONTEXTURE_NAME" "$CONTEXTURE_NAME" > contexture/manifest.json
  printf '{"revision":"unindexed","source":"Git"}\n' > "$product/index.json"
  for layer in frontend backend documentation tests; do
    printf '[]\n' > "$product/$layer.json"
  done
  scope=$(printf '%s' "/api/v1/workspaces/$CONTEXTURE_NAME/$CONTEXTURE_WORKTREE/$CONTEXTURE_NAME" | shasum -a 256 | cut -d' ' -f1)
  mkdir -m 700 "$CONTEXTURE_STATE_DIR/$scope"
  printf '{"version":"%s"}\n' "${bundle##*/}" > "$CONTEXTURE_STATE_DIR/$scope/schema.json"
)
```

## 5. Start both services and check readiness

HTTP 204 means the API is ready. Open the portal at the printed address.

```bash
docker compose --env-file /dev/null -f "$bundle/compose.yaml" up -d --wait
curl -fsS -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:$CONTEXTURE_PORT/health/ready"
echo "http://127.0.0.1:$CONTEXTURE_PORT/"
```

## 6. Optional agent support

Run only the blocks for clients you use. The release plugin launches MCP through Docker in the API container for the active Git root. No native host binary is needed. Start Docker and the project's services before connecting.

**Codex**

```bash
codex plugin marketplace add "$PWD/$bundle"
codex plugin add contexture@contexture-local
```

**Claude Code**

```bash
claude plugin marketplace add "$PWD/$bundle"
claude plugin install contexture@contexture-local --scope local
```

**Gemini CLI**

Gemini CLI and Claude Code read the same hook filename but expect different events. Create a separate extension with the release’s Gemini hooks before linking it.

```bash
node --input-type=module -e '
  const bundle = process.argv[1]
  const {geminiExtension} = await import("./" + bundle + "/distribution/manage.mjs")
  geminiExtension(bundle + "/plugins/contexture", bundle)
' "$bundle" && gemini extensions link "$PWD/$bundle/gemini"
```

[Verify the MCP connection](mcp/README.md#check-the-connection) · [Connect another client](mcp/README.md#connect-another-local-mcp-client) · [Document your first feature](get-started/README.md#4-document-your-first-feature) · [Manage a manual installation](operations.md#upgrade-or-downgrade)
