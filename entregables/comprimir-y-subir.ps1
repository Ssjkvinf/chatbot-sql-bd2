# Ejecutar desde la carpeta del proyecto:
#   PS C:\Users\MSI\source\chatbot-sql-bd2> .\entregables\comprimir-y-subir.ps1
# Antes: reemplaza los [ENLACE_...] de entregables\enlaces.txt por los enlaces reales
# (articulos y video publicados) y guarda el archivo.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$pendientes = Select-String -Path 'entregables\enlaces.txt' -Pattern '\[ENLACE_' -SimpleMatch:$false
if ($pendientes) {
    Write-Host "Faltan enlaces por completar en entregables\enlaces.txt:" -ForegroundColor Yellow
    $pendientes | ForEach-Object { Write-Host "  " $_.Line }
    Read-Host "Completa el archivo, guardalo y vuelve a ejecutar. Enter para salir"
    return
}

$zip = Join-Path (Get-Location) 'entregables\Entrega-Actividad-01-U3-Hinojosa-Zevallos.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Write-Host "PS $((Get-Location).Path)> Compress-Archive -Path entregables\enlaces.txt -DestinationPath $zip" -ForegroundColor Yellow
Compress-Archive -Path 'entregables\enlaces.txt' -DestinationPath $zip
Write-Host "Archivo creado: $zip" -ForegroundColor Green
Start-Process explorer.exe "/select,`"$zip`""
Write-Host ""
Write-Host "Siguiente paso (manual): entra a la plataforma del curso, abre la tarea y sube ese .zip." -ForegroundColor Cyan
Write-Host "Luego copia entregables\mensaje-telegram.txt y pegalo en el grupo de Telegram." -ForegroundColor Cyan
Read-Host "Enter para salir"
