param([switch]$Reset, [switch]$SeedOnly, [switch]$Build, [switch]$Live)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $python = 'platform-backend\.venv\Scripts\python.exe'
    if (!(Test-Path $python)) { $python = '..\universal-dashboard-sdk\platform-backend\.venv\Scripts\python.exe' }
    if (!(Test-Path $python)) { throw 'Prepare platform-backend\.venv from requirements.txt first.' }
    if (!$SeedOnly -and ($Build -or !(Test-Path 'dist/dashboard-studio/browser/index.html'))) {
        foreach ($project in 'dashboard-sdk','dashboard-studio') {
            npm.cmd run build -- $project --configuration production
            if ($LASTEXITCODE) { throw 'Production build failed.' }
        }
    }
    $flags = @()
    if ($Live) { $flags += '--live' }
    if ($Reset) { $flags += '--reset' }
    if ($SeedOnly) { $flags += '--seed-only' }
    & $python platform-backend/scripts/seed_demo.py @flags
    if ($LASTEXITCODE) { throw 'Demo failed.' }
} finally { Pop-Location }
