#!/bin/zsh
set -eu
cd "$(dirname "$0")"
new="$PWD/out/staging.noindex/kstudio.app"
dest="$HOME/Applications/kstudio.app"
archive="$PWD/previous/$(date +%Y%m%d-%H%M%S).noindex"
register="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if pgrep -x kstudio >/dev/null; then echo 'Close kstudio before replacing it.'; exit 1; fi
codesign --verify --strict "$new"
mkdir -m 700 -p "$archive"
if [[ -d "$dest" ]]; then
 "$register" -u "$dest" || true
 mv "$dest" "$archive/installed.backup"
fi
if ! mv "$new" "$dest"; then
 if [[ -d "$archive/installed.backup" ]]; then mv "$archive/installed.backup" "$dest"; fi
 exit 1
fi
codesign --verify --strict "$dest"
"$register" -f "$dest"
echo "$archive"
open "$dest"
