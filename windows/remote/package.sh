#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${LIFESWITCH_ELECTRON_ZIP:?Set the Electron Windows x64 ZIP path}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
payload="$work/runtime"
unzip -q "$LIFESWITCH_ELECTRON_ZIP" -d "$payload"
mv "$payload/electron.exe" "$payload/LifeSWITCH Remote.exe"
rm "$payload/resources/default_app.asar"
desktop="$payload/resources/app"
mkdir -p "$desktop" releases
cp windows/remote/{package.json,main.js,preload.js,index.html,style.css,remote.js} "$desktop/"
cp android/res/drawable-nodpi/lifeswitch_wordmark.png "$desktop/wordmark.png"
cp android/res/drawable-nodpi/lifeswitch_icon.png "$desktop/icon.png"
python3 - "$desktop/icon.png" "$payload/LifeSWITCH.ico" <<'PY'
from PIL import Image
import sys
Image.open(sys.argv[1]).save(sys.argv[2], sizes=[(16,16), (24,24), (32,32), (48,48), (256,256)])
PY
python3 - "$payload" >"$work/uninstall.nsh" <<'PY'
from pathlib import Path
import sys

root = Path(sys.argv[1])
safe = lambda path: str(path.relative_to(root)).replace('/', '\\')
for path in sorted(root.rglob('*')):
    if path.is_file():
        print('    Delete "$INSTDIR\\{}"'.format(safe(path)))
for path in sorted(root.rglob('*'), key=lambda path: len(path.parts), reverse=True):
    if path.is_dir():
        print('    RMDir "$INSTDIR\\{}"'.format(safe(path)))
PY
"${MAKENSIS:-makensis}" -WX "-DPAYLOAD_DIR=$payload" "-DUNINSTALL_FILES=$work/uninstall.nsh" \
    "-DSETUP_OUTPUT=$work/LifeSWITCH-Remote-Setup.exe" windows/remote/setup.nsi
mv "$work/LifeSWITCH-Remote-Setup.exe" releases/
