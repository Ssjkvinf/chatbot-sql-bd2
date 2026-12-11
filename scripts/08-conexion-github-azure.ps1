# Crea la identidad con la que GitHub Actions abre el firewall de SQL solo durante la carga (OIDC: sin contrasenas)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)
$repo   = 'Ssjkvinf/chatbot-sql-bd2'
$rg     = terraform -chdir=infra output -raw grupo_recursos
$sql    = (terraform -chdir=infra output -raw sql_fqdn).Split('.')[0]
$sub    = az account show --query id -o tsv
$tenant = az account show --query tenantId -o tsv
$nombre = 'gh-chatbot-sql-bd2'

Write-Host ""
Write-Host "=== 1/5 Crear la identidad de GitHub Actions ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az ad app create --display-name $nombre" -ForegroundColor Yellow
$appId = az ad app list --display-name $nombre --query "[0].appId" -o tsv
if (-not $appId) { $appId = az ad app create --display-name $nombre --query appId -o tsv }
if (-not $appId) { Write-Host "No se pudo crear la identidad. Mandame la captura." -ForegroundColor Red; return }
Write-Host "Identidad lista." -ForegroundColor Green
Pausa

Write-Host ""
Write-Host "=== 2/5 Crear su service principal ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az ad sp create --id (identidad)" -ForegroundColor Yellow
$spId = az ad sp show --id $appId --query id -o tsv 2>$null
if (-not $spId) { $spId = az ad sp create --id $appId --query id -o tsv }
if (-not $spId) { Write-Host "No se pudo crear el service principal. Mandame la captura." -ForegroundColor Red; return }
Write-Host "Service principal listo." -ForegroundColor Green
Pausa

Write-Host ""
Write-Host "=== 3/5 Permitir que solo este repositorio (rama main) use la identidad ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az ad app federated-credential create --id (identidad) --parameters credencial.json" -ForegroundColor Yellow
$existe = az ad app federated-credential list --id $appId --query "[?name=='github-main'].name" -o tsv
if (-not $existe) {
    $json = '{"name":"github-main","issuer":"https://token.actions.githubusercontent.com","subject":"repo:' + $repo + ':ref:refs/heads/main","audiences":["api://AzureADTokenExchange"]}'
    $tmp = Join-Path $env:TEMP 'credencial-federada.json'
    [IO.File]::WriteAllText($tmp, $json, $sinBom)
    az ad app federated-credential create --id $appId --parameters "@$tmp" | Out-Null
    Remove-Item $tmp -Force
}
$existe = az ad app federated-credential list --id $appId --query "[?name=='github-main'].name" -o tsv
if (-not $existe) { Write-Host "No se pudo crear la credencial federada. Mandame la captura." -ForegroundColor Red; return }
Write-Host "Credencial federada lista." -ForegroundColor Green
Pausa

Write-Host ""
Write-Host "=== 4/5 Darle permiso de Contributor solo sobre el grupo de recursos $rg ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az role assignment create --assignee-object-id (identidad) --role Contributor --scope (grupo de recursos)" -ForegroundColor Yellow
$scope = "/subscriptions/$sub/resourceGroups/$rg"
$ok = $false
for ($i = 1; $i -le 8; $i++) {
    $r = az role assignment create --assignee-object-id $spId --assignee-principal-type ServicePrincipal --role Contributor --scope $scope --query id -o tsv 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0 -or $r -match 'already exists') { $ok = $true; break }
    Write-Host "  Intento $i/8: Azure aun no reconoce la identidad. Esperando 15 segundos..."
    Start-Sleep -Seconds 15
}
if (-not $ok) { Write-Host "No se pudo asignar el rol. Mandame la captura:" -ForegroundColor Red; $r; return }
Write-Host "Rol asignado." -ForegroundColor Green
Pausa

Write-Host ""
Write-Host "=== 5/5 Guardar los datos de la identidad en GitHub (no se muestran) ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> gh secret set / gh variable set --repo $repo" -ForegroundColor Yellow
gh secret set AZURE_CLIENT_ID --repo $repo --body $appId
gh secret set AZURE_TENANT_ID --repo $repo --body $tenant
gh secret set AZURE_SUBSCRIPTION_ID --repo $repo --body $sub
gh variable set AZURE_RG --repo $repo --body $rg
gh variable set SQL_SERVER_NAME --repo $repo --body $sql
Write-Host ""
Write-Host "PS $((Get-Location).Path)> gh secret list --repo $repo" -ForegroundColor Yellow
gh secret list --repo $repo
Pausa
