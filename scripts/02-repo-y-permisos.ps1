# Repositorio publico en GitHub + prueba de permisos del directorio de Azure + clave de Gemini
. "$PSScriptRoot\_comun.ps1"
Set-Location (Split-Path $PSScriptRoot -Parent)

Paso "1/5 Iniciar el repositorio Git local" 'git init -b main'

Paso "2/5 Crear el repositorio PUBLICO en tu GitHub" 'gh repo create chatbot-sql-bd2 --public --description "Chatbot web que consulta y modifica una base de datos SQL con lenguaje natural (Base de Datos II)" --source . --remote origin'

Write-Host ""
Write-Host "=== 3/5 Prueba: crear una aplicacion en el directorio de Azure ===" -ForegroundColor Cyan
Write-Host ("PS " + (Get-Location).Path + "> az ad app create --display-name prueba-borrar-chatbot") -ForegroundColor Yellow
$id = (az ad app create --display-name prueba-borrar-chatbot --query id -o tsv 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -eq 0 -and $id) {
    az ad app delete --id $id 2>$null
    Write-Host "  SI se pueden crear aplicaciones (prueba borrada)." -ForegroundColor Green
} else {
    $m = ($id -replace '\s+',' ')
    if ($m.Length -gt 200) { $m = $m.Substring(0,200) }
    Write-Host "  NO se pueden crear aplicaciones: $m" -ForegroundColor Red
}
Pausa

Paso "4/5 Comprobar tu identidad de Git para los commits" 'git config --global user.name; git config --global user.email'

Write-Host ""
Write-Host "=== 5/5 Abrir Google AI Studio (aqui se crea la clave de Gemini) ===" -ForegroundColor Cyan
Write-Host "PS $((Get-Location).Path)> Start-Process https://aistudio.google.com/apikey" -ForegroundColor Yellow
Start-Process "https://aistudio.google.com/apikey"
Pausa
