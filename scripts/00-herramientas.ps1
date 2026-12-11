# Preparacion de herramientas - Actividad grupal 01-U3 (Base de Datos II)
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Pausa {
    Write-Host ""
    [void](Read-Host "Presiona Enter para continuar")
}
function Paso($titulo, $cmd) {
    Write-Host ""
    Write-Host "=== $titulo ===" -ForegroundColor Cyan
    Write-Host ("PS " + (Get-Location).Path + "> " + $cmd) -ForegroundColor Yellow
    Invoke-Expression $cmd
    Pausa
}
function Refrescar-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
}

$gestor = $null
if (Get-Command scoop -ErrorAction SilentlyContinue) { $gestor = 'scoop' }
elseif (Get-Command winget -ErrorAction SilentlyContinue) { $gestor = 'winget' }

if ($gestor -eq 'scoop') {
    Paso "1/8 Instalar GitHub CLI" 'scoop install gh'
    Paso "2/8 Instalar Azure CLI (tarda unos minutos)" 'scoop install azure-cli'
}
elseif ($gestor -eq 'winget') {
    Paso "1/8 Instalar GitHub CLI" 'winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements'
    Paso "2/8 Instalar Azure CLI (tarda unos minutos)" 'winget install --id Microsoft.AzureCLI -e --accept-source-agreements --accept-package-agreements'
}
else {
    Write-Host "No hay scoop ni winget. Instala a mano y vuelve a ejecutar este script:" -ForegroundColor Red
    Write-Host "  GitHub CLI: https://cli.github.com  (descargar el instalador .msi de Windows)"
    Write-Host "  Azure CLI:  https://aka.ms/installazurecliwindows"
    return
}

Refrescar-Path
Paso "3/8 Verificar herramientas" 'gh --version; az --version | Select-Object -First 1; docker --version; terraform --version | Select-Object -First 1'
Paso "4/8 Iniciar sesion en GitHub (se abre el navegador; tu escribes tu contrasena)" 'gh auth login --hostname github.com --git-protocol https --web'
Paso "5/8 Comprobar usuario de GitHub" 'gh api user --jq .login'
Paso "6/8 Iniciar sesion en Azure (se abre el navegador)" 'az login'
Paso "7/8 Ver suscripciones de Azure" 'az account list --query "[].{Nombre:name, Estado:state}" -o table'
Paso "8/8 Comprobar que Docker esta encendido" 'docker info --format "{{.ServerVersion}}"'

Write-Host ""
Write-Host "Listo." -ForegroundColor Green
