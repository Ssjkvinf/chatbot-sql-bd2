# Revisa que no haya secretos, hace un commit con el mensaje indicado y lo sube (dispara los workflows)
param([string]$Mensaje = "Actualizar proyecto")
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)

Paso "1/4 Preparar los archivos" 'git add -A; git status --short'

Write-Host ""
Write-Host "=== 2/4 Buscar claves o contrasenas en lo que se va a subir ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> git grep --cached -nE (patrones de claves)" -ForegroundColor Yellow
$hallazgos = git grep --cached -nE "AIza[0-9A-Za-z_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|publishData|userPWD|ghp_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}" -- . ':!scripts/04-publicar.ps1' ':!scripts/07-subir-cambios.ps1'
if ($hallazgos) {
    Write-Host "ATENCION: se encontraron posibles secretos. NO se sube nada:" -ForegroundColor Red
    $hallazgos
    git reset | Out-Null
    return
}
Write-Host "Sin claves en los archivos." -ForegroundColor Green
Pausa

Write-Host ""
Write-Host "=== 3/4 Crear el commit ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> git commit -m `"$Mensaje`"" -ForegroundColor Yellow
git commit -m "$Mensaje"
Pausa

Paso "4/4 Subir a GitHub y ver las ejecuciones" 'git push origin main; Start-Sleep -Seconds 8; gh run list --repo Ssjkvinf/chatbot-sql-bd2 --limit 5'
