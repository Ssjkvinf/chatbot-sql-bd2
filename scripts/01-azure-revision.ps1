# Revision de Azure: suscripcion, proveedores y regiones permitidas con cuota de App Service F1
. "$PSScriptRoot\_comun.ps1"

Paso "1/4 Suscripcion activa" 'az account show --query "{Nombre:name, Estado:state}" -o table'

Paso "2/4 Registrar proveedores (puede tardar un par de minutos)" 'az provider register --namespace Microsoft.Web --wait; az provider register --namespace Microsoft.Sql --wait; az provider register --namespace Microsoft.Insights --wait'

Paso "3/4 Regiones permitidas por la politica de la suscripcion" 'az policy assignment list --query "[].{Politica:displayName, Regiones:parameters.listOfAllowedLocations.value}" -o json'

Write-Host ""
Write-Host "=== 4/4 Prueba de cuota de App Service F1 por region ===" -ForegroundColor Cyan
$regs = @(az policy assignment list --query "[].parameters.listOfAllowedLocations.value[]" -o tsv) | Where-Object { $_ }
if (-not $regs -or $regs.Count -eq 0) {
    $regs = @('brazilsouth','eastus2','centralus','canadacentral','mexicocentral','westus3')
}
foreach ($r in $regs) {
    $rg = "rg-prueba-$r"
    Write-Host ("PS " + (Get-Location).Path + "> az appservice plan create --sku F1 --is-linux -l $r") -ForegroundColor Yellow
    az group create -n $rg -l $r -o none 2>$null
    $out = (az appservice plan create -g $rg -n plan-prueba --sku F1 --is-linux -l $r -o none 2>&1 | Out-String)
    if ($LASTEXITCODE -eq 0) {
        Write-Host ("  $r : OK, hay cuota F1") -ForegroundColor Green
    } else {
        $msg = ($out -replace '\s+',' ')
        if ($msg.Length -gt 160) { $msg = $msg.Substring(0,160) }
        Write-Host ("  $r : NO -> $msg") -ForegroundColor Red
    }
    az group delete -n $rg --yes --no-wait 2>$null
}
Write-Host ""
Write-Host "Los grupos de prueba se estan borrando solos." -ForegroundColor Green
Pausa
