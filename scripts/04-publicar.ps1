# Revisa que no haya secretos, hace el commit y sube todo a GitHub (dispara los workflows)
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)

$nombre = git config user.name
$correo = git config user.email
if (-not $nombre -or -not $correo) {
    Write-Host "Git no tiene tu nombre o correo configurados. Ejecuta (con tus datos):" -ForegroundColor Red
    Write-Host '  git config --global user.name "Tu Nombre"'
    Write-Host '  git config --global user.email "tu-correo@ejemplo.com"'
    return
}

Paso "1/5 Preparar los archivos" 'git add -A; git status --short'

Write-Host ""
Write-Host "=== 2/5 Buscar claves o contrasenas en lo que se va a subir ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> git grep --cached -nE (patrones de claves)" -ForegroundColor Yellow
$hallazgos = git grep --cached -nE "AIza[0-9A-Za-z_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|publishData|userPWD|ghp_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}" -- . ':!scripts/04-publicar.ps1'
if ($hallazgos) {
    Write-Host "ATENCION: se encontraron posibles secretos. NO se sube nada:" -ForegroundColor Red
    $hallazgos
    git reset | Out-Null
    return
}
Write-Host "Sin claves en los archivos." -ForegroundColor Green
Pausa

Paso "3/5 Crear el commit" 'git commit -m "Chatbot SQL: app, base de datos, infraestructura y workflows"'
Paso "4/5 Subir a GitHub (dispara los workflows)" 'git push -u origin main'
Start-Sleep -Seconds 8
Paso "5/5 Ver las ejecuciones en GitHub Actions" 'gh run list --repo Ssjkvinf/chatbot-sql-bd2 --limit 5'
