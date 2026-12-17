# Build the source zip to upload to a cloud Mac (excludes node_modules, android, build outputs, temp files).
# Usage (Windows, repo root): powershell -ExecutionPolicy Bypass -File scripts\make-ios-upload-zip.ps1
# Output: myfinance-ledger-ios-src.zip -> upload to cloud Mac -> unzip -> bash scripts/ios-cloud-build.sh
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'myfinance-ledger-ios-src.zip'
if (Test-Path $out) { Remove-Item $out -Force }

$include = @(
  'App.tsx', 'index.js', 'app.json', 'package.json', 'package-lock.json', 'tsconfig.json',
  'babel.config.js', 'metro.config.js', 'jest.config.js', 'Gemfile', '.watchmanconfig',
  'patches', 'src', 'ios', 'scripts', 'assets', '__mocks__', '__tests__', 'LICENSE', 'README.md', '.github'
)
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
& $tar -a -c -f $out -C $root @include
if ($LASTEXITCODE -ne 0) { throw "tar failed (exit $LASTEXITCODE)" }
$size = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Host "Created: $out ($size MB)"
Write-Host "Next: upload to the cloud Mac, unzip, then run: bash scripts/ios-cloud-build.sh"
