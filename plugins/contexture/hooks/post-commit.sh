#!/bin/sh

# Optional Git trigger. Refresh the committed snapshot of every registered product,
# or only CONTEXTURE_PRODUCT when set. A failure prints one line and never blocks.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
script="$here/../skills/contexture-maintain/scripts/apply.mjs"
node="${CONTEXTURE_NODE:-node}"
binary="${CONTEXTURE_BIN:-$HOME/.config/contexture/bin/contexture}"
product=${CONTEXTURE_PRODUCT:+--product}
if [ -f "$script" ] && command -v "$node" >/dev/null 2>&1; then
    # The plugin's own script also rebuilds the product reference and trace queue.
    "$node" "$script" --root . --quiet $product ${CONTEXTURE_PRODUCT:+"$CONTEXTURE_PRODUCT"} 2>/dev/null
elif [ -x "$binary" ]; then
    "$binary" refresh --quiet --root . 2>/dev/null
elif command -v contexture >/dev/null 2>&1; then
    contexture refresh --quiet --root . 2>/dev/null
else
    exit 0
fi
status=$?
if [ "$status" -ne 0 ]; then
    echo "Contexture refresh failed after this commit (exit $status). Run: node \"$script\" --root . to see why." >&2
fi
exit 0
