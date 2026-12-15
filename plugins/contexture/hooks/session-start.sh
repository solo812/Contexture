#!/bin/sh

if [ "${CONTEXTURE_SESSION_HOOK:-}" != "1" ]; then
    exit 0
fi

binary="${CONTEXTURE_BIN:-$HOME/.config/contexture/bin/contexture}"
if [ -x "$binary" ]; then
    "$binary" session-start 2>/dev/null
elif command -v contexture >/dev/null 2>&1; then
    contexture session-start 2>/dev/null
fi
exit 0
