#!/usr/bin/env bash
# Run on Linux with MinGW-w64, curl and unzip. No Windows SDK installation needed.
set -euo pipefail
base=$(cd -- "$(dirname -- "$0")" && pwd)
html=$(realpath "${1:-$base/../dist/index.html}")
output=$(realpath -m "${2:-$base/../dist/QingHui.exe}")
icon=${3:-$base/../icon.ico}
cache="${XDG_CACHE_HOME:-$HOME/.cache}/qinghui-sdk"
mkdir -p "$cache" "$(dirname "$output")"
build=$(mktemp -d)
trap 'rm -rf -- "$build"' EXIT
sdk="microsoft.web.webview2.1.0.2903.40.nupkg"
file="$cache/$sdk"
hash=ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74
if ! echo "$hash  $file" | sha256sum --check --status; then
    curl -fsSL --retry 2 "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/$sdk" -o "$build/sdk.zip"
    echo "$hash  $build/sdk.zip" | sha256sum --check
    cp "$build/sdk.zip" "$file"
fi
cp "$html" "$build/index.html"
cp "$base"/{app.rc,app.manifest,WebView2-LICENSE.txt} "$build/"
opts=()
if [[ -f "$icon" ]]; then
    cp "$icon" "$build/icon.ico"
    opts+=(-DWITH_ICON)
fi
cd "$build"
unzip -qj "$file" build/native/include/WebView2.h build/native/x64/WebView2Loader.dll
# MinGW supplies lowercase header names on case-sensitive systems.
echo '#include <eventtoken.h>' > EventToken.h
x86_64-w64-mingw32-windres "${opts[@]}" --codepage=65001 app.rc -O coff -o resource.o
x86_64-w64-mingw32-g++ -std=c++17 -Os -fno-rtti -static -s -municode -mwindows \
    -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00 \
    -Wl,--nxcompat,--dynamicbase,--high-entropy-va,--no-insert-timestamp \
    -Wall -Wextra -isystem . "$base/main.cpp" resource.o \
    -lole32 -lruntimeobject -lshcore -lshlwapi -luuid -lshell32 -o "$build/QingHui.exe"
cp "$build/QingHui.exe" "$output"
echo "Built $output ($(stat -c %s "$output") bytes)"
