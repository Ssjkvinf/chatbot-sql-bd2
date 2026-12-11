# Funciones comunes de los scripts (no se ejecuta solo)
$sinBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $sinBom
$OutputEncoding = $sinBom
$ErrorActionPreference = 'Continue'

function Pausa {
    Write-Host ""
    if ($env:PAUSA_SILENCIOSA -eq '1') { [void](Read-Host) }
    else { [void](Read-Host "Presiona Enter para continuar") }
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
