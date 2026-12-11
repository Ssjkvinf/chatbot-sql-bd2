# Mueve la web app (plan F1) a otra region con Terraform y vuelve a guardar el perfil de publicacion
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)

Paso "1/5 Validar la configuracion de Terraform" 'terraform -chdir=infra validate'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }

Write-Host ""
Write-Host "=== 2/5 Clave de Gemini (se escribe oculta) ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> `$env:TF_VAR_gemini_api_key = Read-Host -AsSecureString" -ForegroundColor Yellow
$seguro = Read-Host "Pega la clave de Gemini y presiona Enter (no se vera al pegarla)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
$env:TF_VAR_gemini_api_key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
if (-not $env:TF_VAR_gemini_api_key) { Write-Host "No se recibio ninguna clave. Vuelve a ejecutar el script." -ForegroundColor Red; return }
$env:ARM_SUBSCRIPTION_ID = (az account show --query id -o tsv)
Write-Host "Clave recibida." -ForegroundColor Green
Pausa

Paso "3/5 Ver que va a cambiar Terraform" 'terraform -chdir=infra plan "-out=plan.tfplan"'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }
Paso "4/5 Aplicar los cambios (tarda unos minutos)" 'terraform -chdir=infra apply plan.tfplan'
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform reporto errores. No se continua; mandame la captura." -ForegroundColor Red; return }

Write-Host ""
Write-Host "=== 5/5 Guardar el nuevo perfil de publicacion ===" -ForegroundColor Cyan
& "$PSScriptRoot\03b-perfil-publicacion.ps1"
