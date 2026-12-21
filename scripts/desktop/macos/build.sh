#!/bin/bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo 'Usage: bash build.sh <origin> <output.app>' >&2
  exit 2
fi

source_dir=$(cd "$(dirname "$0")" && pwd)
origin=$1
output=$2
if [[ "$output" != *.app || -e "$output" ]]; then
  echo 'Choose a new .app output path.' >&2
  exit 2
fi

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
bundle="$stage/Gantt V2.app"
mkdir -p "$bundle/Contents/MacOS"
cp "$source_dir/Info.plist" "$bundle/Contents/Info.plist"
/usr/bin/plutil -replace GanttOrigin -string "$origin" "$bundle/Contents/Info.plist"
swiftc -module-cache-path "$stage/module-cache" "$source_dir/GanttShortcut.swift" "$source_dir/main.swift" -framework AppKit -o "$bundle/Contents/MacOS/GanttShortcut"
printf '%s' '{"format":"gantt","version":1,"projectId":"12345678-1234-1234-1234-123456789abc"}' > "$stage/check.ppmp"
"$bundle/Contents/MacOS/GanttShortcut" --resolve "$origin" "$stage/check.ppmp" >/dev/null
codesign --force --sign - "$bundle"
mkdir -p "$(dirname "$output")"
mv "$bundle" "$output"
echo "Created $output"
