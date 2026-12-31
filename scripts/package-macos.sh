#!/bin/sh
# Release assets for the existing DSH Approvals protocol. Does not install.
set -eu
umask 022
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="${1:-$ROOT/.build/macos}"
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
APP="DSH Approvals.app"
VERSION=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$ROOT/helper/Info.plist")
BASE="DSH-Approvals-$VERSION-macOS-universal"
MIN=13.0
mkdir -p "root/$APP/Contents/MacOS" packages
BIN="root/$APP/Contents/MacOS/DSHApprovals"
for ARCH in arm64 x86_64; do
    xcrun swiftc -O -target "$ARCH-apple-macosx$MIN" -module-name DSHApprovals \
        -file-prefix-map "$ROOT"=. "$ROOT/helper/Sources/main.swift" -o "$ARCH"
done
xcrun lipo -create arm64 x86_64 -output "$BIN"
xcrun lipo "$BIN" -verify_arch arm64 x86_64
chmod 755 "$BIN"
install -m 644 "$ROOT/helper/Info.plist" "root/$APP/Contents/Info.plist"
plutil -insert LSMinimumSystemVersion -string "$MIN" "root/$APP/Contents/Info.plist"
codesign --force --sign - "root/$APP"
codesign --verify --all-architectures --strict --verbose "root/$APP"
ditto -c -k --norsrc --keepParent "root/$APP" "$BASE.zip"

# Only permit CurrentUserHomeDirectory. /Applications is relative to this
# installation domain. Disable relocation to other copies of the app.
pkgbuild --analyze --root root components.plist
plutil -replace 0.BundleIsRelocatable -bool false components.plist
pkgbuild --root root --component-plist components.plist --install-location /Applications \
    --identifier org.dsh-notify-plus.approvals.pkg --version "$VERSION" packages/Approvals.pkg
cat > distribution.xml <<XML
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>DSH Approvals $VERSION</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
  <domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="false"/>
  <allowed-os-versions><os-version min="$MIN"/></allowed-os-versions>
  <choices-outline><line choice="helper"/></choices-outline>
  <choice id="helper" visible="false" title="DSH Approvals">
    <pkg-ref id="org.dsh-notify-plus.approvals.pkg"/>
  </choice>
  <pkg-ref id="org.dsh-notify-plus.approvals.pkg" version="$VERSION" onConclusion="none">Approvals.pkg</pkg-ref>
</installer-gui-script>
XML
productbuild --distribution distribution.xml --package-path packages "$BASE.pkg"
pkgutil --expand-full "$BASE.pkg" unpacked
ditto -x -k "$BASE.zip" unzipped
diff -r "root/$APP" "unzipped/$APP"
diff -r "root/$APP" "unpacked/Approvals.pkg/Payload/$APP"
codesign --verify --all-architectures --strict "unpacked/Approvals.pkg/Payload/$APP"
shasum -a 256 "$BASE.pkg" "$BASE.zip" > "$BASE-SHA256SUMS.txt"
cp "$BASE.pkg" "$BASE.zip" "$BASE-SHA256SUMS.txt" "$OUT/"
cat "$BASE-SHA256SUMS.txt"
