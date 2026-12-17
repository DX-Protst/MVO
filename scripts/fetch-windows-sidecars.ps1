param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$binaryDirectory = Join-Path $projectRoot "src-tauri\binaries"
$archiveUrl = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip"
$archive = Join-Path $env:TEMP "jingxu-ffmpeg-win64-lgpl.zip"
$extractDirectory = Join-Path $env:TEMP "jingxu-ffmpeg-win64-lgpl"

New-Item -ItemType Directory -Force -Path $binaryDirectory | Out-Null

$targets = @(
    @{ Source = "ffmpeg.exe"; Target = "ffmpeg-x86_64-pc-windows-msvc.exe" },
    @{ Source = "ffprobe.exe"; Target = "ffprobe-x86_64-pc-windows-msvc.exe" }
)

if (-not $Force -and ($targets | Where-Object { Test-Path (Join-Path $binaryDirectory $_.Target) } | Measure-Object).Count -gt 0) {
    Write-Host "One or more sidecars already exist. Use -Force to replace them."
    exit 0
}

Write-Host "Downloading the LGPL FFmpeg build from BtbN/FFmpeg-Builds..."
if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    & curl.exe -L --fail --retry 3 --progress-bar -o $archive $archiveUrl
    if ($LASTEXITCODE -ne 0) { throw "FFmpeg download failed." }
} else {
    Invoke-WebRequest -UseBasicParsing -Uri $archiveUrl -OutFile $archive
}

if (Test-Path $extractDirectory) {
    Remove-Item -Recurse -Force $extractDirectory
}
New-Item -ItemType Directory -Force -Path $extractDirectory | Out-Null
tar.exe -xf $archive -C $extractDirectory
$package = Get-ChildItem $extractDirectory -Directory | Select-Object -First 1
if (-not $package) { throw "The FFmpeg archive did not contain a package directory." }

foreach ($item in $targets) {
    $source = Join-Path $package.FullName ("bin\" + $item.Source)
    if (-not (Test-Path $source)) { throw "Missing $($item.Source) in the downloaded archive." }
    Copy-Item -Force $source (Join-Path $binaryDirectory $item.Target)
}

$licenseSource = Join-Path $package.FullName "LICENSE.txt"
if (Test-Path $licenseSource) {
    $licenseTarget = Join-Path $projectRoot "src-tauri\resources\licenses\FFmpeg-LICENSE.txt"
    New-Item -ItemType Directory -Force -Path (Split-Path $licenseTarget) | Out-Null
    Copy-Item -Force $licenseSource $licenseTarget
}

Write-Host "Installed FFmpeg sidecars in $binaryDirectory"
Write-Host "The archive remains at $archive; remove it if you do not need it."
