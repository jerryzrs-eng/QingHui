#requires -Version 5.1
param(
    [switch]$Test,
    [string]$Cache = (Join-Path $env:LOCALAPPDATA 'QingHui-build')
)
$ErrorActionPreference = 'Stop'

# The pinned tools live outside OneDrive. No administrator rights or PATH setup.
$cache = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Cache)
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
$node = Join-Path $cache 'node-v24.24.0-win-x64'
$compiler = Join-Path $cache 'gcc-2.12.1'
$bin = Join-Path $compiler 'w64devkit\bin'
$sdk = 'microsoft.web.webview2.1.0.2903.40.nupkg'

function Invoke-Tool([string]$program) {
    & $program @args
    if ($LASTEXITCODE -ne 0) { throw "$program failed (exit $LASTEXITCODE)" }
}

function Get-Archive([string]$url, [string]$sha256) {
    $file = Join-Path $cache (Split-Path -Leaf $url)
    if ((Test-Path -LiteralPath $file) -and (Get-FileHash -LiteralPath $file).Hash -eq $sha256) {
        return $file
    }
    Write-Host "Downloading $url"
    $part = Join-Path $stage 'download.part'
    Invoke-Tool "$env:SystemRoot\System32\curl.exe" -fsSL --retry 2 --connect-timeout 30 -o $part $url
    if ((Get-FileHash -LiteralPath $part).Hash -ne $sha256) { throw "SHA256 mismatch for $url" }
    Move-Item -LiteralPath $part -Destination $file -Force
    return $file
}

function Initialize-Toolchain {
    if (!(Test-Path "$node\node.exe") -or !(Test-Path "$node\npm.cmd")) {
        $zip = Get-Archive 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
        Invoke-Tool $tar -xf $zip -C $cache
    }
    if (!(Test-Path "$bin\g++.exe") -or !(Test-Path "$bin\windres.exe")) {
        $archive = Get-Archive 'https://github.com/skeeto/w64devkit/releases/download/v2.12.1/w64devkit-x64-2.12.1.7z.exe' '4b83a2d99084cd47a63d7845cfcf6cb21423a2b941ef59f7b17d152d82e3333a'
        New-Item -ItemType Directory -Force -Path $compiler | Out-Null
        # Read the 7z payload with Windows tar, without launching the installer.
        Invoke-Tool $tar -xf $archive -C $compiler
    }
    $pkg = Get-Archive "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/$sdk" 'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74'
    Invoke-Tool $tar -xf $pkg -C $stage --strip-components 3 build/native/include/WebView2.h build/native/x64/WebView2Loader.dll
}

function Build-Editor {
    $key = (Get-FileHash -LiteralPath 'package-lock.json').Hash.Substring(0, 12)
    $env:QINGHUI_DEPS = Join-Path $cache "frontend-$key"
    New-Item -ItemType Directory -Force -Path $env:QINGHUI_DEPS | Out-Null
    Copy-Item -LiteralPath 'package.json','package-lock.json' -Destination $env:QINGHUI_DEPS
    Push-Location -LiteralPath $env:QINGHUI_DEPS
    try {
        if (!(Test-Path 'node_modules\.package-lock.json') -or !(Test-Path 'node_modules\@esbuild\win32-x64\esbuild.exe') -or
            !(Test-Path 'node_modules\lucide\LICENSE') -or !(Test-Path 'node_modules\esbuild\lib\main.js')) {
            Invoke-Tool "$node\npm.cmd" ci --ignore-scripts --no-audit --no-fund
        }
    } finally { Pop-Location }
    Invoke-Tool "$node\node.exe" build.js
}

function Build-Host {
    Copy-Item -LiteralPath 'native\main.cpp','native\pdf.h','native\app.rc','native\app.manifest','native\WebView2-LICENSE.txt','icon.ico','dist\index.html' -Destination $stage
    Push-Location -LiteralPath $stage
    try {
        # MinGW tools receive relative paths even when the project path contains Chinese.
        $env:Path = "$bin;$env:Path"
        Invoke-Tool "$bin\windres.exe" -DWITH_ICON --codepage=65001 app.rc -O coff -o resource.o
        $flags = @(
            '-std=c++17', '-Os', '-fno-rtti', '-static', '-s', '-municode', '-mwindows',
            '-DUNICODE', '-D_UNICODE', '-D_WIN32_WINNT=0x0A00', '-DWINVER=0x0A00',
            '-Wl,--nxcompat,--dynamicbase,--high-entropy-va,--no-insert-timestamp',
            '-Wall', '-Wextra', '-isystem', '.', 'main.cpp', 'resource.o',
            '-lole32', '-lruntimeobject', '-lshcore', '-lshlwapi', '-luuid', '-lshell32', '-o', 'QingHui.exe'
        )
        Invoke-Tool "$bin\g++.exe" @flags
    } finally {
        $env:Path = $originalPath
        Pop-Location
    }
}

$originalPath = $env:Path
$originalDeps = $env:QINGHUI_DEPS
$python = Get-Command py.exe,python.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if (!$python) { throw 'Install Python 3 for native/verify.py and retry.' }
$pythonArgs = @('-X','utf8')
if ($python.Name -eq 'py.exe') { $pythonArgs = @('-3') + $pythonArgs }
$stage = Join-Path $cache ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Push-Location -LiteralPath $PSScriptRoot
try {
    Write-Host '[1/4] Preparing Node.js, MinGW-w64 and WebView2 SDK'
    Initialize-Toolchain
    Write-Host '[2/4] Bundling offline editor'
    $env:Path = "$node;$originalPath"
    Build-Editor
    Write-Host '[3/4] Compiling Windows x64 host and resources'
    Build-Host
    Write-Host '[4/4] Checking executable'
    Invoke-Tool $python.Source @pythonArgs native\verify.py "$stage\QingHui.exe" dist\index.html
    if ($Test) {
        Invoke-Tool "$node\node.exe" --test 'tests/physics_*.mjs' 'tests/line_*.mjs' 'tests/laser.mjs' 'tests/coordinate_*.mjs' 'tests/vector_*.mjs' 'tests/image_edits.mjs' 'tests/view_trail.mjs'
        foreach ($suite in 'text','shapes','files','library','interface','connections','whiteboard','curves','gestures','quick','infinite','multitouch','pages','page_order','thumbnails','graph','graph_transform','graph_eraser','graph_markers','teaching','vectors','ink_refine','dock','long_class','drafts','protection','physics_board','pendulum_board','vector_board','line_board','mechanics_board','motion_board','reflection_board','refraction_board','lens_board','linked_board','particle_board','wave_board','explain','cover','coordinate_board','coordinate_files','geometry_board','vector_files','selectionImage','lesson','image_panel','navigation','mini_map','clear_view','scratch','piecewise','study','print','materials','recovery','pdf_import','lab','insert_ink','light_ray','math_board','graph_delete','wave_edit','parts','circuit_templates','demo','wires') {
            Invoke-Tool $python.Source @pythonArgs "tests\$suite.py"
        }
    }
    Copy-Item -LiteralPath "$stage\QingHui.exe" -Destination 'dist\QingHui.exe' -Force
    Write-Host "Built $PSScriptRoot\dist\QingHui.exe ($((Get-Item 'dist\QingHui.exe').Length) bytes)"
} finally {
    Pop-Location
    $env:Path = $originalPath
    $env:QINGHUI_DEPS = $originalDeps
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $resolved) -eq (Resolve-Path -LiteralPath $cache).Path -and
        (Split-Path -Leaf $resolved) -match '^[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
