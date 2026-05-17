$packageJson = Get-Content package.json | ConvertFrom-Json
$version = $packageJson.version
$zipName = "b2b-site-v$version.zip"
$outputDir = "releases"

if (-not (Test-Path $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir | Out-Null
}

$exclude = @(
    'node_modules',
    'dist',
    '.output',
    '.astro',
    '.wrangler',
    '.git',
    '.github',
    'releases',
    '.dev.vars',
    '.env',
    '.env.local',
    '.DS_Store',
    'Thumbs.db',
    'pagefind',
    '.claude'
)

$items = Get-ChildItem -Path . -Exclude $exclude

Compress-Archive -Path $items.FullName -DestinationPath "$outputDir\$zipName" -Force

Write-Host "Created $outputDir\$zipName"