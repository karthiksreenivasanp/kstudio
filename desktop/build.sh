set -eu
cd "$(dirname "$0")"
dest="out/staging.noindex/kstudio.app/Contents"
mkdir -p "$dest/MacOS" "$dest/Resources"
swiftc -module-cache-path "$PWD/out/cache" main.swift Media.swift Apple.swift Companion.swift Planner.swift Control.swift Observe.swift VoicePanel.swift -o out/kstudio
node sprites.cjs "$dest/Resources/sprites"
mkdir -p out/kstudio.iconset
swift -module-cache-path "$PWD/out/cache" render-mark.swift
for size in 16 32 128 256 512; do
 sips -z "$size" "$size" mark.png --out "out/kstudio.iconset/icon_${size}x${size}.png" >/dev/null
 twice=$((size*2))
 sips -z "$twice" "$twice" mark.png --out "out/kstudio.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns out/kstudio.iconset -o "$dest/Resources/kstudio.icns"
cp out/kstudio "$dest/MacOS/"
cp mark.png index.html app.js tools.js library.js mac.js backend.py studio.py runner.py connectors.py style.css "$dest/Resources/"
cat > "$dest/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>kstudio</string>
<key>CFBundleDisplayName</key><string>kstudio</string>
<key>CFBundleIconFile</key><string>kstudio.icns</string>
<key>CFBundleName</key><string>kstudio</string>
<key>CFBundleIdentifier</key><string>local.kstudio.desktop</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>7</string>
<key>NSAppleEventsUsageDescription</key><string>Read the current Safari page only when you request a local summary.</string>
<key>NSMicrophoneUsageDescription</key><string>Dictate messages on this Mac.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Transcribe speech with on-device recognition only.</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSDocumentsFolderUsageDescription</key><string>Preview files from projects you open.</string>
</dict></plist>
PLIST
codesign --force --sign - "out/staging.noindex/kstudio.app"
