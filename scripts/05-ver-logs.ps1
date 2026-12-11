# Guarda en docs\logs el registro de las ejecuciones fallidas de GitHub Actions (para revisarlas)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)
$repo = 'Ssjkvinf/chatbot-sql-bd2'
New-Item -ItemType Directory -Force -Path docs\logs | Out-Null

Write-Host "PS $((Get-Location).Path)> gh run list --repo $repo --limit 6" -ForegroundColor Yellow
gh run list --repo $repo --limit 6

$fallidas = gh run list --repo $repo --limit 6 --status failure --json databaseId --jq '.[].databaseId'
foreach ($id in $fallidas) {
    Write-Host "PS $((Get-Location).Path)> gh run view $id --log-failed" -ForegroundColor Yellow
    gh run view $id --repo $repo --log-failed | Out-File -FilePath "docs\logs\run-$id.txt" -Encoding utf8
    Write-Host "  guardado en docs\logs\run-$id.txt"
}
if (-not $fallidas) { Write-Host "No hay ejecuciones fallidas." -ForegroundColor Green }
Pausa
