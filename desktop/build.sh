set -eu
cd "$(dirname "$0")"
dest="out/staging.noindex/kstudio.app/Contents"
if [ -d "$dest" ]; then mv "$dest" "out/old-$(date +%s)-$$.noindex"; fi
mkdir -p "$dest/MacOS" "$dest/Resources"
swiftc -module-cache-path "$PWD/out/cache" main.swift Secrets.swift ProjectPreview.swift Media.swift Apple.swift -o out/kstudio

mkdir -p out/kstudio.iconset
swift -module-cache-path "$PWD/out/cache" render-mark.swift
for size in 16 32 128 256 512; do
 sips -z "$size" "$size" mark.png --out "out/kstudio.iconset/icon_${size}x${size}.png" >/dev/null
 twice=$((size*2))
 sips -z "$twice" "$twice" mark.png --out "out/kstudio.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
swift -module-cache-path "$PWD/out/cache" build-icon.swift out/kstudio.iconset "$dest/Resources/kstudio.icns"
cp out/kstudio "$dest/MacOS/"
python=/Library/Frameworks/Python.framework/Versions/3.14/bin/python3
if ! cmp -s requirements.txt out/lc-lib.lock || [ ! -d out/lc-lib/langchain_core ]; then
 deps=$(mktemp -d "$PWD/out/deps.XXXXXXXX")
 "$python" -I -m pip install --only-binary=:all: --no-compile --target "$deps" -r requirements.txt
 if [ -d out/lc-lib ]; then mv out/lc-lib "$deps.previous"; fi
 mv "$deps" out/lc-lib
 cp requirements.txt out/lc-lib.lock
fi
mkdir -p "$dest/Resources/lc-lib"
for lib in out/lc-lib/*; do
 if [ "${lib##*/}" != bin ]; then cp -R "$lib" "$dest/Resources/lc-lib/"; fi
done
mkdir -p "$dest/Resources/clock"
cp clock/setup.sh clock/worker.mjs clock/wrangler.jsonc "$dest/Resources/clock/"
cp agents.js flow.py agenda.py interface.js spaces.py links.py machine.py team.py engines.py workspace.js mark.png index.html app.js tools.js library.js backend.py studio.py runner.py connectors.py style.css "$dest/Resources/"
cp -R logos "$dest/Resources/logos"
cat > "$dest/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>kstudio</string>
<key>CFBundleDisplayName</key><string>kstudio</string>
<key>CFBundleIconFile</key><string>kstudio.icns</string>
<key>CFBundleName</key><string>kstudio</string>
<key>CFBundleIdentifier</key><string>local.kstudio.desktop</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>9.3.0</string>
<key>NSAppleEventsUsageDescription</key><string>Read the current Safari page only when you request a local summary.</string>
<key>NSMicrophoneUsageDescription</key><string>Dictate messages on this Mac.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Transcribe speech with on-device recognition only.</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSDocumentsFolderUsageDescription</key><string>Preview files from projects you open.</string>
</dict></plist>
PLIST
codesign --force --sign - "out/staging.noindex/kstudio.app"
