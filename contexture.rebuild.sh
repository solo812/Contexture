#!/bin/sh
# Rider and terminal entry point. All paths are relative to this checkout.
set -eu
cd "$(dirname "$0")"
export CONTEXTURE_HOST_ROOT="${CONTEXTURE_HOST_ROOT:-$(cd ../.. && pwd -P)}"
shell_node="$(command -v node || true)"
export PATH="$PATH:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin"
toolchain="$HOME/.config/contexture/toolchain"
if ! command -v cargo >/dev/null 2>&1 && [ -x "$toolchain/cargo/bin/cargo" ]; then
    export CARGO_HOME="$toolchain/cargo" RUSTUP_HOME="$toolchain/rustup"
    export PATH="$CARGO_HOME/bin:$PATH"
fi

# GUI launchers may not load nvm or the shell profile.
for node in "${CONTEXTURE_NODE:-}" "$HOME"/.nvm/versions/node/v*/bin/node "$shell_node" /opt/homebrew/bin/node /usr/local/bin/node; do
    [ -x "$node" ] || continue
    if "$node" -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22 || major===22 && minor>=14 ? 0 : 1)' 2>/dev/null; then
        export PATH="$(dirname "$node"):$PATH"
        exec "$node" tools/rebuild.mjs "$@"
    fi
done
echo "Contexture needs Node 22.14+ with npm. Set CONTEXTURE_NODE to the node executable." >&2
exit 1
