# Prueba en que regiones permitidas se puede crear un servidor de Azure SQL
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host ""
Write-Host "=== 1/2 Limpiar servidores SQL que hayan quedado a medias ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az sql server list -g rg-chatbot-sql-bd2" -ForegroundColor Yellow
$viejos = @(az sql server list -g rg-chatbot-sql-bd2 --query "[].name" -o tsv 2>$null) | Where-Object { $_ }
if ($viejos.Count -eq 0) { Write-Host "  No hay servidores a medias." -ForegroundColor Green }
foreach ($n in $viejos) {
    Write-Host "  Borrando $n ..."
    az sql server delete -g rg-chatbot-sql-bd2 -n $n --yes 2>$null
}
Pausa

Write-Host ""
Write-Host "=== 2/2 Crear un servidor SQL de prueba en cada region (tarda unos minutos) ===" -ForegroundColor Cyan
$chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
$bytes = New-Object byte[] 20
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$clave = (($bytes | ForEach-Object { $chars[$_ % $chars.Length] }) -join '') + 'Aa1'
foreach ($r in @('westus3','centralus','canadacentral','southcentralus','brazilsouth')) {
    $rg = "rg-prueba-sql-$r"
    $nom = 'sqlprueba' + ([guid]::NewGuid().ToString('N').Substring(0,10))
    Write-Host ("PS " + (Get-Location).Path + "> az sql server create -l $r") -ForegroundColor Yellow
    az group create -n $rg -l $r -o none 2>$null
    $out = (az sql server create -g $rg -n $nom -l $r -u adminprueba -p $clave -o none 2>&1 | Out-String)
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  $r : OK, se puede crear SQL aqui" -ForegroundColor Green
    } else {
        $msg = ($out -replace '\s+',' ')
        if ($msg -match 'ProvisioningDisabled|restricted from provisioning') { $msg = 'ProvisioningDisabled (region restringida para esta suscripcion)' }
        elseif ($msg.Length -gt 150) { $msg = $msg.Substring(0,150) }
        Write-Host "  $r : NO -> $msg" -ForegroundColor Red
    }
    az group delete -n $rg --yes --no-wait 2>$null
}
$clave = $null
Write-Host ""
Write-Host "Los grupos de prueba se estan borrando solos." -ForegroundColor Green
Pausa
