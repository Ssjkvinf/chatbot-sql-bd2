# Crea la infraestructura en Azure con Terraform y guarda variables y secrets en GitHub (sin mostrarlos)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)
$repo = 'Ssjkvinf/chatbot-sql-bd2'

Paso "1/6 Preparar Terraform y validar la configuracion" 'terraform -chdir=infra init; terraform -chdir=infra validate'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }

Write-Host ""
Write-Host "=== 2/6 Clave de Gemini (se escribe oculta) ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> `$env:TF_VAR_gemini_api_key = Read-Host -AsSecureString" -ForegroundColor Yellow
$seguro = Read-Host "Pega la clave de Gemini y presiona Enter (no se vera al pegarla)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
$env:TF_VAR_gemini_api_key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
if (-not $env:TF_VAR_gemini_api_key) { Write-Host "No se recibio ninguna clave. Vuelve a ejecutar el script." -ForegroundColor Red; return }
$env:ARM_SUBSCRIPTION_ID = (az account show --query id -o tsv)
Write-Host "Clave recibida." -ForegroundColor Green
Pausa

Paso "3/6 Ver que va a crear Terraform" 'terraform -chdir=infra plan "-out=plan.tfplan"'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }
Paso "4/6 Crear la infraestructura en Azure (tarda varios minutos)" 'terraform -chdir=infra apply plan.tfplan'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }

Write-Host ""
Write-Host "=== 5/6 Guardar variables y secrets en GitHub ===" -ForegroundColor Cyan
$app = terraform -chdir=infra output -raw app_nombre
$rg  = terraform -chdir=infra output -raw grupo_recursos
$url = terraform -chdir=infra output -raw sitio_url
$sql = terraform -chdir=infra output -raw sql_fqdn
$adm = terraform -chdir=infra output -raw sql_admin_usuario
$bd  = terraform -chdir=infra output -raw nombre_bd
$vars = [ordered]@{ AZURE_WEBAPP_NAME = $app; APP_URL = $url; DB_SERVER = $sql; DB_NAME = $bd; DB_ADMIN_USER = $adm }
foreach ($n in $vars.Keys) {
    Write-Host "PS $((Get-Location).Path)> gh variable set $n --repo $repo" -ForegroundColor Yellow
    gh variable set $n --repo $repo --body $vars[$n]
}
$p1 = terraform -chdir=infra output -raw sql_admin_password
Write-Host "PS $((Get-Location).Path)> gh secret set DB_ADMIN_PASSWORD --repo $repo" -ForegroundColor Yellow
gh secret set DB_ADMIN_PASSWORD --repo $repo --body $p1
$p2 = terraform -chdir=infra output -raw app_db_password
Write-Host "PS $((Get-Location).Path)> gh secret set APP_DB_PASSWORD --repo $repo" -ForegroundColor Yellow
gh secret set APP_DB_PASSWORD --repo $repo --body $p2
$p1 = $null; $p2 = $null

Write-Host "PS $((Get-Location).Path)> az webapp deployment list-publishing-profiles --xml | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --repo $repo" -ForegroundColor Yellow
$xml = (az webapp deployment list-publishing-profiles -g $rg -n $app --xml -o tsv | Out-String)
$tmp = Join-Path $env:TEMP 'perfil-publicacion.xml'
[IO.File]::WriteAllText($tmp, $xml, (New-Object System.Text.UTF8Encoding($false)))
Get-Content -Raw $tmp | gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --repo $repo
Remove-Item $tmp -Force
$xml = $null
Pausa

Write-Host ""
Write-Host "=== 6/6 Comprobar lo guardado en GitHub (solo nombres) ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> gh secret list --repo $repo" -ForegroundColor Yellow
gh secret list --repo $repo
Write-Host "PS $((Get-Location).Path)> gh variable list --repo $repo" -ForegroundColor Yellow
gh variable list --repo $repo
Write-Host ""
Write-Host "Sitio: $url" -ForegroundColor Green
Remove-Item Env:\TF_VAR_gemini_api_key -ErrorAction SilentlyContinue
Pausa
