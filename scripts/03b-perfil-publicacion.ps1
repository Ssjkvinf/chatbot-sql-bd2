# Vuelve a guardar el perfil de publicacion de la web app como secret de GitHub (con reintentos)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)
$repo = 'Ssjkvinf/chatbot-sql-bd2'
$rg  = terraform -chdir=infra output -raw grupo_recursos
$app = terraform -chdir=infra output -raw app_nombre

Paso "1/3 Ver que recursos hay en el grupo $rg" "az resource list -g $rg --query `"[].{Nombre:name, Tipo:type}`" -o table"
Paso "2/3 Comprobar la web app" "az webapp show -g $rg -n $app --query `"{Nombre:name, Estado:state, Sitio:defaultHostName}`" -o table"

Write-Host ""
Write-Host "=== 3/3 Guardar el perfil de publicacion como secret ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> az webapp deployment list-publishing-profiles --xml | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --repo $repo" -ForegroundColor Yellow
$xml = ''
for ($i = 1; $i -le 8; $i++) {
    $xml = (az webapp deployment list-publishing-profiles -g $rg -n $app --xml -o tsv 2>$null | Out-String)
    if ($xml -match 'publishProfile') { break }
    Write-Host "  Intento $i/8: Azure aun no entrega el perfil. Esperando 20 segundos..."
    Start-Sleep -Seconds 20
}
if ($xml -notmatch 'publishProfile') {
    Write-Host "No se pudo obtener el perfil de publicacion. No se guardo nada. Mandame la captura." -ForegroundColor Red
    return
}
$tmp = Join-Path $env:TEMP 'perfil-publicacion.xml'
[IO.File]::WriteAllText($tmp, $xml, (New-Object System.Text.UTF8Encoding($false)))
Get-Content -Raw $tmp | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --repo $repo
Remove-Item $tmp -Force
$xml = $null
Write-Host "Perfil guardado." -ForegroundColor Green
Pausa
