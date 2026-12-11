# Agrega la credencial federada con el formato de "subject" que GitHub usa ahora (incluye los ID numericos del usuario y del repositorio)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)
$repo = 'Ssjkvinf/chatbot-sql-bd2'
$appId = az ad app list --display-name 'gh-chatbot-sql-bd2' --query "[0].appId" -o tsv
if (-not $appId) { Write-Host "No existe la identidad gh-chatbot-sql-bd2. Ejecuta antes el script 08." -ForegroundColor Red; return }
$idUsuario = gh api "repos/$repo" --jq ".owner.id"
$idRepo    = gh api "repos/$repo" --jq ".id"
$subject   = "repo:Ssjkvinf@$idUsuario/chatbot-sql-bd2@${idRepo}:ref:refs/heads/main"

Write-Host ""
Write-Host "=== Crear credencial federada con los ID de GitHub ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az ad app federated-credential create --id (identidad) --parameters credencial.json" -ForegroundColor Yellow
Write-Host "subject: $subject"
$existe = az ad app federated-credential list --id $appId --query "[?name=='github-main-id'].name" -o tsv
if (-not $existe) {
    $json = '{"name":"github-main-id","issuer":"https://token.actions.githubusercontent.com","subject":"' + $subject + '","audiences":["api://AzureADTokenExchange"]}'
    $tmp = Join-Path $env:TEMP 'credencial-federada-id.json'
    [IO.File]::WriteAllText($tmp, $json, $sinBom)
    az ad app federated-credential create --id $appId --parameters "@$tmp" | Out-Null
    Remove-Item $tmp -Force
}
$existe = az ad app federated-credential list --id $appId --query "[?name=='github-main-id'].name" -o tsv
if ($existe) { Write-Host "Credencial lista." -ForegroundColor Green } else { Write-Host "No se pudo crear la credencial. Mandame la captura." -ForegroundColor Red }
Pausa
