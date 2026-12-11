# Problemas encontrados y cómo se resolvieron

Registro de trabajo para los artículos. Se agrega una entrada cada vez que algo falla de verdad.

| # | Problema | Causa | Solución |
|---|----------|-------|----------|
| 1 | `winget` no se reconoce al instalar GitHub CLI y Azure CLI | El PC no tiene winget; sí tiene scoop | Se cambió el script para usar `scoop install gh` y `scoop install azure-cli` |
| 2 | `az login` abría el selector de cuentas de Windows y no dejaba elegir el correo universitario | Azure CLI usa el broker de Windows (WAM) por defecto | `az config set core.enable_broker_on_windows=false` y volver a ejecutar `az login` (abre el navegador) |
| 3 | Docker Desktop apagado (`dockerDesktopLinuxEngine` no encontrado) | Docker Desktop no estaba en ejecución | No bloquea el proyecto: la app se despliega como código, no como contenedor |
| 4 | Plan gratuito F1 de App Service sin cuota en varias regiones | Azure for Students limita las regiones (centralus, canadacentral, brazilsouth, westus3, southcentralus) y no todas tienen cuota F1 | Script de prueba que crea y borra un plan F1 en cada región permitida: solo **brazilsouth** y **westus3** tenían cuota. Se eligió Brazil South |
| 5 | `node --test test/` falla en Node 22 ("Cannot find module .../test") | Node 22 trata la carpeta como un módulo, no como directorio de pruebas | El script `npm test` usa `node --test` sin argumentos (descubre `test/*.test.js` solo) |
| 6 | `terraform plan -out=plan.tfplan` falla con "Too many command line arguments" | PowerShell 5.1 parte el argumento `-out=plan.tfplan` en dos por el punto | Poner el argumento entre comillas: `"-out=plan.tfplan"` |
| 7 | `terraform validate` rechaza `use_free_limit` y `free_limit_exhaustion_behavior` | El proveedor azurerm 4.81 todavía no tiene los argumentos de la oferta gratuita de Azure SQL | La base se crea con el proveedor `azapi` (API de Azure: `useFreeLimit` y `freeLimitExhaustionBehavior = AutoPause`) |
| 8 | `terraform apply` falla al crear el servidor SQL en brazilsouth: `ProvisioningDisabled` ("Subscriptions are restricted from provisioning in this region") | La suscripción Azure for Students permite crear App Service F1 en brazilsouth, pero Azure SQL está restringido en esa región | Script que crea y borra un servidor SQL de prueba en cada región permitida: solo **westus3** y **centralus** lo aceptan (canadacentral, southcentralus y brazilsouth responden `RegionDoesNotAllowProvisioning`). Como el plan F1 tiene cuota en westus3 pero no en centralus, se movió todo a **westus3** |
| 9 | `az webapp deployment list-publishing-profiles` devolvió `ResourceNotFound` justo después de crear la web app y el secret quedó vacío | Azure Resource Manager tarda unos segundos en propagar un recurso recién creado | Script con reintentos que solo guarda el secret si el perfil contiene `publishProfile` |
