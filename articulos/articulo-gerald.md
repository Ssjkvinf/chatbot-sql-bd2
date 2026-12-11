---
title: "De git push a la nube sin tarjeta: Terraform, GitHub Actions y ocho tropiezos con Azure for Students"
published: false
description: "Cómo desplegamos un chatbot SQL en Azure con Terraform y GitHub Actions usando solo planes gratuitos, y los ocho problemas reales que nos tocó resolver."
tags: azure, githubactions, devops, terraform
---

Mi parte del proyecto fue la que nadie ve cuando la demo sale bien: la nube. Mi compañero Kevin escribió el chatbot que convierte español en SQL (si quieres esa parte, está en [su artículo]([ENLACE_ARTICULO_KEVIN])). A mí me tocó que ese chatbot **viva en internet**, que se actualice solo cuando hacemos `git push` y que su base de datos se cree sola. Y con una condición del curso que lo complicó todo: **todo gratis y sin tarjeta de crédito**.

Spoiler: se puede. Pero Azure for Students tiene letra pequeña, y casi cada paso tuvo su sorpresa. Aquí va la bitácora.

## Qué desplegamos

| Pieza | Servicio | Nota |
|---|---|---|
| Aplicación | Azure App Service **F1** (Linux, Node 22) | Plan gratuito, sin "siempre encendido" |
| Base de datos | **Azure SQL Database**, oferta gratuita (serverless) | 100 000 vCore-segundos al mes; al agotarse se **pausa**, no cobra |
| Modelo de lenguaje | Gemini API, nivel gratuito | Sin tarjeta |
| Infraestructura | Terraform | Se corre una vez desde mi PC |
| CI/CD | GitHub Actions | Repositorio público |

![Del git push a la app funcionando](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/00-arquitectura-pipeline.png)

El repositorio es público: https://github.com/Ssjkvinf/chatbot-sql-bd2

![El repositorio en GitHub](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/10-repo-github.png)

## Terraform: la infraestructura como código

Todo lo de Azure está en la carpeta `infra/`. Una sola ejecución de `terraform apply` crea el grupo de recursos, el plan F1, la web app, el servidor SQL, la base de datos y la regla de firewall. Dos decisiones que me gustan:

**Nada de contraseñas en el código.** Las contraseñas del administrador de SQL y del usuario de la aplicación las genera Terraform con `random_password` (28 caracteres) y las guarda como configuración de la app y como outputs marcados `sensitive`. La clave de Gemini entra como variable sensible, escrita en una línea oculta, y nunca pasa por un archivo del repositorio.

**La base gratuita con `azapi`.** El proveedor oficial `azurerm` (4.81) todavía no tiene los argumentos de la oferta gratuita de Azure SQL, así que esa base se declara con `azapi`, que habla directo con la API de Azure:

```hcl
resource "azapi_resource" "bd" {
  type      = "Microsoft.Sql/servers/databases@2024-05-01-preview"
  name      = var.nombre_bd
  parent_id = azurerm_mssql_server.sql.id
  location  = azurerm_resource_group.rg.location

  body = {
    sku = { name = "GP_S_Gen5", tier = "GeneralPurpose", family = "Gen5", capacity = 1 }
    properties = {
      autoPauseDelay              = 60
      minCapacity                 = 0.5
      useFreeLimit                = true
      freeLimitExhaustionBehavior = "AutoPause"  # si se acaba lo gratis, se pausa
    }
  }
}
```

Después de crearla verifiqué que Azure realmente la tomó como gratuita:

```text
Gratis  AlAgotar    Sku          Estado
True    AutoPause   GP_S_Gen5_1  Online
```

## Secrets y variables: nada sensible en el repositorio

Después del `apply`, un script lee los outputs de Terraform y los guarda en GitHub con `gh secret set` y `gh variable set`. Lo importante es que los valores **nunca se imprimen**: se leen de los outputs de Terraform a una variable, se pasan directo a `gh` y en pantalla solo aparece "Set Actions secret ...".

| Tipo | Nombre | Para qué |
|---|---|---|
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | Desplegar en App Service |
| Secret | `DB_ADMIN_PASSWORD` | Cargar la base de datos |
| Secret | `APP_DB_PASSWORD` | Contraseña del usuario de la aplicación |
| Secret | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | Inicio de sesión OIDC en Azure |
| Variable | `AZURE_WEBAPP_NAME`, `APP_URL` | Despliegue y comprobación |
| Variable | `DB_SERVER`, `DB_NAME`, `DB_ADMIN_USER` | Carga de la base |
| Variable | `AZURE_RG`, `SQL_SERVER_NAME` | Abrir y cerrar el firewall |

## Los dos workflows

### `despliegue.yml`: de push a producción

Cada `push` a `main` que cambie la aplicación hace esto: instala dependencias, **corre las 22 pruebas**, deja solo las dependencias de producción, escribe un `build-info.json` con el commit y despliega. Al final no se conforma con "terminó": **pregunta a la app qué commit está corriendo** y falla si no es el esperado.

```yaml
- name: Comprobar que la version publicada es la de este commit
  run: |
    esperado="${GITHUB_SHA:0:7}"
    for intento in $(seq 1 20); do
      respuesta=$(curl -fsS --max-time 30 "$APP_URL/api/salud" || true)
      if echo "$respuesta" | grep -q "\"commit\":\"$esperado\""; then
        echo "La app publicada ya corre el commit $esperado"; exit 0
      fi
      sleep 15
    done
    exit 1
```

### `base-de-datos.yml`: la base se crea sola

Este workflow ejecuta los scripts de la carpeta `db/` (esquema, datos de ejemplo y el usuario con permisos mínimos). Son **idempotentes**: se pueden correr cien veces sin duplicar nada. El servidor SQL **no está abierto a internet**, así que el workflow hace esto:

1. Inicia sesión en Azure con **OIDC**, sin guardar ninguna contraseña de Azure en GitHub.
2. Averigua la IP del runner y **abre el firewall solo para esa IP**.
3. Ejecuta `node scripts/cargar-bd.js`.
4. **Cierra el firewall**, pase lo que pase (`if: always()`).

```yaml
- name: Abrir el firewall de SQL solo para este runner
  run: |
    ip=$(curl -fsS --max-time 20 https://api.ipify.org)
    az sql server firewall-rule create \
      --resource-group "$AZURE_RG" --server "$SQL_SERVER_NAME" \
      --name "gh-runner-$GITHUB_RUN_ID" \
      --start-ip-address "$ip" --end-ip-address "$ip" --output none

# ... carga de la base ...

- name: Cerrar el firewall
  if: always()
  run: |
    az sql server firewall-rule delete \
      --resource-group "$AZURE_RG" --server "$SQL_SERVER_NAME" \
      --name "gh-runner-$GITHUB_RUN_ID" --yes || true
```

Al terminar, el script de carga se pone en el lugar del usuario de la aplicación y comprueba que **ve las tablas y puede leer y modificar datos, pero no hacer `ALTER`**. Si no, el workflow falla. Esa comprobación nos salvó de un problema de permisos del que habla Kevin en su artículo.

![Historial de Actions: los intentos fallidos y los que salieron bien](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/11-actions-historial.png)

![Workflow de despliegue: compilar y probar, luego desplegar en Azure](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/12-despliegue-detalle.png)

![Workflow que carga la base de datos: un solo trabajo que ejecuta los scripts SQL](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/13-base-de-datos-detalle.png)

## Los ocho tropiezos

### 1. El plan F1 no estaba en todas las regiones

Azure for Students solo permite cinco regiones, y no en todas hay cuota para el plan gratuito F1. Escribí un script que **crea y borra un plan F1 de prueba en cada región permitida**. Solo `brazilsouth` y `westus3` tenían cuota.

### 2. Azure SQL tampoco estaba en todas

Elegí Brazil South para todo y `terraform apply` falló al crear el servidor SQL con `ProvisioningDisabled` ("Subscriptions are restricted from provisioning in this region"). La suscripción deja crear App Service ahí, pero no Azure SQL. Hice otro script de prueba, ahora con servidores SQL: solo `westus3` y `centralus` los aceptaban. Moví todo a **West US 3**.

### 3. Terraform no conocía la oferta gratuita de SQL

`terraform validate` rechazó `use_free_limit`: el proveedor todavía no lo tiene. La solución fue declarar esa base con `azapi`, como mostré arriba.

### 4. PowerShell parte los argumentos por el punto

`terraform plan -out=plan.tfplan` falló con "Too many command line arguments". PowerShell 5.1 corta el argumento en el punto. Con comillas funciona: `terraform plan "-out=plan.tfplan"`.

### 5. El perfil de publicación "no existía" (y guardé un secret vacío)

Justo después del `apply`, pedí el perfil de publicación y Azure respondió `ResourceNotFound`, aunque la app acababa de crearse. El Resource Manager tarda unos segundos en propagar los recursos nuevos. Mi script igualmente ejecutó `gh secret set` y **guardó un secret vacío**. Lo arreglé con un script con reintentos que solo guarda el secret si el XML realmente contiene un `publishProfile`.

### 6. El firewall bloqueó a GitHub, y luego el login OIDC no reconocía al repositorio

El primer intento de cargar la base falló con:

```text
Client with IP address '3.42.157.127' is not allowed to access the server.
```

Yo había abierto la regla `0.0.0.0` ("permitir servicios de Azure"), pero **eso no cubre a los runners de GitHub Actions**. Abrir el servidor a todo internet no era una opción, así que creé una identidad con **OIDC** (rol *Contributor* solo sobre el grupo de recursos) para que el workflow abra y cierre el firewall con la IP del runner.

Y ahí vino el siguiente golpe. `azure/login` falló con:

```text
AADSTS700213: No matching federated identity record found for presented assertion
subject 'repo:Ssjkvinf@181872160/chatbot-sql-bd2@1492905761:ref:refs/heads/main'
```

GitHub ahora incluye los **ID numéricos** del usuario y del repositorio en el *subject* del token. Mi credencial federada usaba el formato viejo (`repo:usuario/repo:...`). La solución fue crear una segunda credencial con el subject nuevo, consultando los ID con `gh api`.

### 7. `Site Disabled (403)` y una cuota que no mostraba nada

Este fue el más raro. El despliegue falló con:

```text
Failed to deploy web package using OneDeploy to App Service.
Site Disabled (CODE: 403)
```

Le puse un reintento automático, pero no bastó. Al revisar la web app, el estado era `QuotaExceeded`, aunque el contador de CPU marcaba **0 segundos** en las últimas 24 horas y el contador de uso de la app no mostraba ningún límite superado. Parar y arrancar la app no la recuperó. No logré demostrar la causa exacta. Mi hipótesis es que Azure marcó la app gratuita de esa región como excedida. La solución práctica fue **mover solo la web app y su plan a Brazil South** (la otra región con cuota F1), dejando la base de datos en West US 3. Con Terraform fue cambiar una variable (`ubicacion_web`) y volver a ejecutar `apply`: recreó el plan y la app, y el despliegue pasó a la primera.

Que la web app y la base estén en regiones distintas es un compromiso: suma algo de latencia entre ellas, pero en este proyecto es imperceptible y nos mantiene en lo gratuito.

### 8. La base "dormida" hacía fallar la primera pregunta

Horas después del despliegue abrí la app y la lista de tablas salió vacía, y la primera pregunta respondió *"La base de datos rechazó la sentencia"*. Unos segundos después, todo funcionaba. La oferta gratuita de Azure SQL es *serverless*: tras 60 minutos sin actividad **se pausa**, y al despertar tarda unos 10 segundos en los que responde con errores transitorios (el 40613, "base no disponible"). Nuestro código solo reintentaba el inicio de sesión, no las consultas.

La solución fue una función `conReintento` que repite, con espera, solo lo que se puede repetir sin riesgo: los `SELECT`, la lectura del esquema y el inicio de una transacción. Un `INSERT` o `UPDATE` se ejecuta **una sola vez**. La página, además, reintenta sola la carga de las tablas y muestra "Despertando la base de datos…". Es el precio de lo gratis: lo importante es que el primer visitante no vea un error.

## Lo que me llevo

- **Prueba la región antes de construir.** Dos scripts de 30 líneas que crean y borran recursos de prueba me habrían ahorrado un `apply` fallido.
- **Un recurso "creado" no significa "visible".** Si un script depende de algo recién creado, ponle reintentos y valida el resultado antes de guardarlo.
- **OIDC en vez de contraseñas.** Es más trabajo al principio, pero GitHub no guarda ninguna credencial de Azure con la que alguien pueda entrar.
- **El servidor de base de datos sigue cerrado.** El firewall solo se abre durante unos segundos y solo para la IP del runner.
- **Lo gratis se duerme.** Una base serverless que se pausa obliga a reintentar con cuidado: repetir una lectura es seguro, repetir una escritura no.
- **Documentar los fallos mientras pasan.** Cada tropiezo de este artículo está en un registro (`docs/problemas.md`) que fuimos llenando en el momento.

## Enlaces

- Repositorio: https://github.com/Ssjkvinf/chatbot-sql-bd2
- Aplicación publicada: https://app-chatbot-sql-99m46.azurewebsites.net
- Video de demostración: [ENLACE_DEL_VIDEO]
- Artículo de Kevin (la aplicación y la seguridad del SQL): [ENLACE_ARTICULO_KEVIN]
- Este artículo: [ENLACE_ARTICULO_GERALD]
