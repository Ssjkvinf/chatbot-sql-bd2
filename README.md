# Chatbot SQL · Base de Datos II

Chatbot web que recibe preguntas **en español**, las convierte en **SQL (T-SQL)** con un modelo de lenguaje, **muestra el SQL antes de ejecutarlo** y consulta o modifica una base de datos **Azure SQL**. Las consultas (`SELECT`) se ejecutan al instante; las modificaciones (`INSERT`, `UPDATE`, `DELETE`) piden **confirmación** del usuario.

- **App publicada:** https://app-chatbot-sql-99m46.azurewebsites.net
- **Repositorio:** https://github.com/Ssjkvinf/chatbot-sql-bd2
- **Curso:** Base de Datos II · Universidad Privada de Tacna · Docente: Ing. Patrick Cuadros
- **Autores:** Kevin Elvis Hinojosa Calloapaza y Gerald Deybi Zevallos Pinto

## Arquitectura

```mermaid
flowchart LR
    U[Usuario] -->|pregunta en español| W[Frontend web]
    W -->|POST /api/generar| A[API Node.js / Express<br/>Azure App Service F1]
    A -->|esquema + pregunta| L[Gemini API]
    L -->|SQL propuesto| A
    A --> G{Guardia de SQL}
    G -->|bloqueado| W
    G -->|valido + token firmado| W
    W -->|POST /api/ejecutar + token<br/>confirmación si modifica datos| A
    A -->|usuario chatbot_app<br/>permisos mínimos| D[(Azure SQL Database<br/>esquema tienda)]
    GH[GitHub Actions] -->|despliega| A
    GH -->|carga scripts SQL| D
    TF[Terraform] -->|crea| A
    TF -->|crea| D
```

## Cómo funciona

1. El usuario escribe una pregunta. `POST /api/generar` lee el esquema real de la base (tablas, columnas, claves y restricciones) y se lo entrega al LLM junto con las reglas del dialecto T-SQL.
2. El LLM responde con JSON: `{ sql, explicacion }`.
3. La **guardia de SQL** (`src/sqlGuard.js`) analiza la sentencia con un parser de T-SQL. Si pasa todas las reglas, el servidor la firma en un **token de un solo uso** y la devuelve al navegador, que muestra el SQL.
4. Si es `SELECT`, el navegador llama a `POST /api/ejecutar` con el token y se muestra la tabla. Si modifica datos, aparece **Confirmar y ejecutar / Cancelar**.
5. El cliente **nunca envía SQL para ejecutar**: solo devuelve el token que emitió el servidor.

## Protecciones

| Protección | Dónde |
|---|---|
| Bloquea `DROP`, `TRUNCATE`, `ALTER`, `GRANT` (y `CREATE`, `EXEC`, `MERGE`, `REVOKE`, `DENY`…) | `src/sqlGuard.js` |
| Una sola sentencia por vez, sin comentarios | `src/sqlGuard.js` |
| Solo `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `src/sqlGuard.js` (tipo del AST) |
| Solo tablas del esquema `tienda` (rechaza `sys.*`, `master`, `INFORMATION_SCHEMA`) | `src/sqlGuard.js` + esquema leído de la BD |
| `UPDATE` y `DELETE` siempre con `WHERE` (y no `1=1`) | `src/sqlGuard.js` |
| Máximo de filas en un `SELECT` (100) | `src/ejecutor.js` (lectura en streaming, corta al llegar al límite) |
| Si una modificación toca más de 25 filas, se **revierte** | `src/ejecutor.js` (transacción) |
| Confirmación obligatoria para modificar datos | `src/server.js` + `public/app.js` |
| Tokens firmados (HMAC), de un solo uso y con vencimiento | `src/tokens.js` |
| Usuario de BD con permisos mínimos (solo datos del esquema `tienda`) | `db/03_usuario_app.sql` |
| Límite de peticiones por IP (20/min) y cabeceras de seguridad | `src/server.js` |

## Estructura

```
src/            API (Express), guardia de SQL, cliente de Gemini, ejecución
public/         Frontend (HTML, CSS y JS sin frameworks)
db/             Scripts SQL: esquema, datos de ejemplo y usuario con permisos mínimos
scripts/        cargar-bd.js (lo usa el workflow) y scripts de PowerShell de apoyo
infra/          Terraform: App Service F1 + Azure SQL (oferta gratuita)
test/           Pruebas (node:test): guardia de SQL, tokens y API completa
.github/workflows/   despliegue.yml y base-de-datos.yml
docs/problemas.md    Problemas reales y cómo se resolvieron
```

## Dominio de ejemplo

Una tienda con 4 tablas relacionadas en el esquema `tienda`: `categorias`, `productos`, `clientes` y `pedidos` (con datos de ejemplo).

## Ejecutar en local

Requisitos: Node.js 20 o superior, una base Azure SQL con los scripts de `db/` cargados y una clave de la API de Gemini.

```bash
npm ci
cp .env.example .env     # completa los valores (el archivo .env NO se sube a Git)
# Cargar las variables y arrancar (PowerShell):
#   Get-Content .env | ForEach-Object { if ($_ -match '^\s*([^#=]+)=(.*)$') { Set-Item "Env:$($matches[1].Trim())" $matches[2] } }
npm start                # http://localhost:3000
npm test                 # pruebas sin red ni secretos
```

Con Docker (opcional): `docker build -t chatbot-sql . && docker run -p 3000:3000 --env-file .env chatbot-sql`

Para conectar desde tu PC a Azure SQL hay que agregar tu IP al firewall del servidor.

## Despliegue automatizado

1. **Infraestructura (una vez):** `infra/` con Terraform crea el grupo de recursos, el plan **F1** y la web app (Node 22, Linux, región **Brazil South**), el servidor y la base **Azure SQL** (oferta gratuita con *AutoPause* al agotar el límite, región **West US 3**). La clave de Gemini entra como variable sensible de Terraform y queda como configuración de la app, nunca en el repositorio. La web app y la base están en regiones distintas porque la suscripción de estudiante solo permite Azure SQL en algunas regiones y el plan F1 en otras.
2. **Secrets y variables de GitHub** (se guardan con `gh`, nunca en el código):

| Tipo | Nombre | Uso |
|---|---|---|
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | Desplegar en App Service |
| Secret | `DB_ADMIN_PASSWORD` | Cargar la base de datos |
| Secret | `APP_DB_PASSWORD` | Contraseña del usuario de la app |
| Secret | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | Inicio de sesión OIDC en Azure (sin contraseñas) |
| Variable | `AZURE_WEBAPP_NAME`, `APP_URL` | Despliegue y comprobación |
| Variable | `DB_SERVER`, `DB_NAME`, `DB_ADMIN_USER` | Carga de la base de datos |
| Variable | `AZURE_RG`, `SQL_SERVER_NAME` | Abrir y cerrar el firewall de SQL durante la carga |

3. **Cada `push` a `main`** ejecuta `despliegue.yml`: instala, corre las pruebas, empaqueta solo dependencias de producción, despliega en Azure (con un reintento si el sitio de despliegue tarda en despertar) y verifica que `/api/salud` devuelva el commit recién publicado.
4. **`base-de-datos.yml`** ejecuta los scripts de `db/` (idempotentes) cuando cambian o a mano desde la pestaña *Actions* (opción *reiniciar* para empezar de cero). El servidor SQL **no está abierto a internet**: el workflow inicia sesión en Azure con OIDC, abre el firewall solo para la IP del runner, carga la base, comprueba los permisos del usuario `chatbot_app` y cierra la regla al terminar (`if: always()`).

## Licencia

MIT
