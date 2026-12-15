#!/bin/sh

# Optional Git trigger. Refresh the committed snapshot only.
binary="${CONTEXTURE_BIN:-$HOME/.config/contexture/bin/contexture}"
if [ -x "$binary" ]; then
    "$binary" refresh --quiet --root . >&2
elif command -v contexture >/dev/null 2>&1; then
    contexture refresh --quiet --root . >&2
fi
exit 0
