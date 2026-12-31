#!/bin/sh
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
APP="$HOME/Applications/DSH Approvals.app"
QUEUE="$HOME/.dsh/tools/dsh-approval-queue"
mkdir -p "$HOME/Applications"
STAGE=$(mktemp -d "$HOME/Applications/.dsh-build.XXXXXX")
trap 'rm -rf "$STAGE"' EXIT
NEW="$STAGE/DSH Approvals.app"
mkdir -p "$NEW/Contents/MacOS" "$NEW/Contents/Resources"
swiftc -O "$HERE/helper/Sources/main.swift" -o "$NEW/Contents/MacOS/DSHApprovals"
cp "$HERE/helper/Info.plist" "$NEW/Contents/Info.plist"
codesign --force --sign - "$NEW"
codesign --verify --strict "$NEW"
if [ "${1:-}" = "--check" ]; then
    echo "Verified helper build and signature."
    exit 0
fi
for request in "$QUEUE"/*.pending "$QUEUE"/*.json; do
    if [ -f "$request" ] && [ "$request" != "$QUEUE/status.json" ]; then
        echo "An approval is pending. Retry after it settles." >&2
        exit 1
    fi
done
for pid in $(pgrep -x DSHApprovals || true); do
    if [ "$(ps -p "$pid" -o comm=)" = "$APP/Contents/MacOS/DSHApprovals" ]; then
        kill -TERM "$pid"
    fi
done
if [ -d "$APP" ]; then mv "$APP" "$STAGE/old.app"; fi
if ! mv "$NEW" "$APP"; then
    if [ -d "$STAGE/old.app" ]; then mv "$STAGE/old.app" "$APP"; fi
    exit 1
fi
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"
echo "built: $APP"
