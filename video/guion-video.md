# Guion del video: Chatbot SQL (Actividad grupal 01-U3)

**Duración objetivo:** 4:30 (máximo 5:00) · **Quién habla:** Kevin (aplicación y seguridad) y Gerald (nube y despliegue) · **Formato recomendado:** un solo video para los dos.

> **Recomendación: un video para los dos.** El trabajo es una sola aplicación y el profesor ve la demostración completa de una vez. Cada uno habla su parte, con su cámara o su voz sobre la pantalla compartida. Si el curso exige un video por persona, grabar solo las escenas de cada uno (ver la columna "Quién") y añadir una introducción de 15 segundos propia.

## Antes de grabar (5 minutos)

1. Reiniciar los datos de ejemplo para que todo salga limpio:
   `gh workflow run base-de-datos.yml --repo Ssjkvinf/chatbot-sql-bd2 -f reiniciar=true` y esperar a que termine en verde.
2. Abrir la app una vez para despertar la base de datos (si estuvo inactiva más de una hora, la primera carga tarda unos 10 segundos; la página reintenta sola): https://app-chatbot-sql-99m46.azurewebsites.net
3. Dejar abiertas estas pestañas, en este orden, con sesión iniciada en GitHub:
   1. https://app-chatbot-sql-99m46.azurewebsites.net
   2. https://github.com/Ssjkvinf/chatbot-sql-bd2
   3. https://github.com/Ssjkvinf/chatbot-sql-bd2/actions
   4. https://github.com/Ssjkvinf/chatbot-sql-bd2/edit/main/public/index.html
4. **No mostrar** el portal de Azure con el identificador de suscripción, la página de secrets con valores, ni terminales con claves. En GitHub, la página de secrets solo muestra nombres, pero no hace falta abrirla en el video.
5. Resolución 1920x1080, zoom del navegador al 110 %, notificaciones apagadas.

## Escenas

| # | Tiempo | Quién | Qué decir | Qué hacer en pantalla | Enlace exacto |
|---|---|---|---|---|---|
| 1 | 0:00 - 0:25 | Kevin | "Hola, somos Kevin Hinojosa y Gerald Zevallos, de Base de Datos II en la Universidad Privada de Tacna. Hicimos un chatbot que convierte preguntas en español a SQL, las ejecuta sobre una base en Azure y se despliega solo con GitHub Actions. Todo gratis y sin tarjeta." | Mostrar la app en la página de inicio. | https://app-chatbot-sql-99m46.azurewebsites.net |
| 2 | 0:25 - 1:10 | Kevin | "Es una tienda con cuatro tablas relacionadas: categorías, productos, clientes y pedidos. Escribo una pregunta normal y la app **primero muestra el SQL** y luego el resultado." | Abrir el menú `productos` del panel izquierdo para ver las columnas. Pulsar el ejemplo **"¿Cuántos productos hay por categoría?"**. Señalar la etiqueta SELECT, el SQL oscuro y la tabla. | https://app-chatbot-sql-99m46.azurewebsites.net |
| 3 | 1:10 - 1:25 | Kevin | "También entiende consultas con varias tablas." | Escribir: **Pedidos pendientes con el nombre del cliente y del producto** (o pulsar el ejemplo). Mostrar el JOIN y el resultado. | (misma app) |
| 4 | 1:25 - 2:05 | Kevin | "Cuando la sentencia modifica datos, la app no la ejecuta sola: muestra el SQL y pide confirmación. Voy a cambiar un precio." | Escribir: **Cambia el precio del Teclado mecánico a 199**. Señalar el UPDATE con WHERE, los botones Confirmar y Cancelar. Pulsar **Confirmar** y señalar "1 fila afectada". Después pulsar **Cancelar** en otra petición para mostrar que no pasa nada (por ejemplo, el ejemplo **Agrega al cliente Ana Torres de Lima…** y luego Cancelar). | (misma app) |
| 5 | 2:05 - 2:50 | Kevin | "La seguridad no depende del modelo. Hay una guardia que revisa el SQL antes de ejecutarlo: bloquea DROP, TRUNCATE, ALTER y GRANT, solo permite una sentencia, solo tablas del esquema de la tienda, y obliga a que UPDATE y DELETE tengan WHERE. Por ejemplo…" | Escribir: **Actualiza todos los precios de productos sumándoles 10** → mostrar el aviso naranja "UPDATE sin WHERE esta bloqueado". Luego pulsar el ejemplo **Borra todos los pedidos** → mostrar que el modelo se niega. Cerrar con: "y aunque todo eso fallara, el usuario de la base solo puede leer y modificar datos, no crear ni borrar tablas". | (misma app) |
| 6 | 2:50 - 3:20 | Gerald | "Yo me encargué de la nube. Todo vive en un repositorio público de GitHub, con el código, los scripts de la base, la infraestructura en Terraform y los dos workflows." | Pasar al repositorio. Mostrar la carpeta `infra/`, `db/` y `.github/workflows/`. Abrir el README y bajar hasta la sección de despliegue. | https://github.com/Ssjkvinf/chatbot-sql-bd2 |
| 7 | 3:20 - 3:50 | Gerald | "La app corre en Azure App Service gratis, la base es Azure SQL con la oferta gratuita y el modelo es Gemini. Las claves están como secrets de GitHub, nunca en el código. Un workflow despliega la aplicación y otro crea la base: ejecuta el esquema, los datos de ejemplo y el usuario con permisos mínimos." | Abrir la lista de Actions y señalar los workflows **Compilar y desplegar** y **Cargar base de datos** con su marca verde. Abrir uno y mostrar los pasos. | https://github.com/Ssjkvinf/chatbot-sql-bd2/actions |
| 8 | 3:50 - 4:30 | Gerald | "Ahora la prueba: voy a cambiar el texto del pie de página, hacer commit y ver cómo se actualiza solo." | Abrir el editor de GitHub, buscar la línea `<span id="pie-lema">` y cambiar el texto a: **Base de Datos II · Universidad Privada de Tacna · Despliegue automático**. Escribir el mensaje de commit "Demo en vivo del despliegue" y pulsar **Commit changes**. Ir a Actions y mostrar el workflow **Compilar y desplegar** en marcha. Mientras corre (unos 2 a 3 minutos), contar: "instala, corre las 22 pruebas, despliega y al final comprueba que la app publicada tenga este mismo commit". **Pausar la grabación o acelerar** si tarda; no hace falta mostrar la espera completa. | https://github.com/Ssjkvinf/chatbot-sql-bd2/edit/main/public/index.html y luego https://github.com/Ssjkvinf/chatbot-sql-bd2/actions |
| 9 | 4:30 - 4:55 | Kevin y Gerald | Gerald: "Ya está en verde." Kevin: "Recargamos la app…" "y el pie de página cambió. Del push a producción, sin tocar nada a mano. Gracias." | Con el workflow en verde, volver a la app, recargar con Ctrl+F5 y señalar el pie cambiado y el número de build junto a la versión (en la esquina inferior derecha). | https://app-chatbot-sql-99m46.azurewebsites.net |

**Total aproximado:** 4:55. Si te pasas de tiempo, recorta la escena 3 y la parte de Cancelar de la escena 4.

## Consejos de grabación

- Grabar con OBS Studio (gratis) o con la grabadora de Windows (Win + G). Una sola toma por escena y se unen.
- Hablar despacio y señalar con el cursor lo que se menciona. Los cortes se pueden hacer entre escenas.
- Si una respuesta del modelo tarda (normalmente 1 a 6 segundos), esperar sin hablar encima; es parte de la demostración.
- Después de la demo, el pie de página queda con el texto nuevo. Puedes dejarlo o revertirlo con otro commit.
- Subir a YouTube como **No listado** y probar el enlace en una ventana de incógnito.

## Título y descripción para YouTube

**Título:**
Chatbot SQL: preguntas en español, SQL seguro y despliegue automático con Azure y GitHub Actions

**Descripción:**
```
Actividad grupal 01-U3 · Base de Datos II · Universidad Privada de Tacna.

Un chatbot web que convierte preguntas en español a SQL con un modelo de lenguaje (Gemini), muestra el SQL antes de ejecutarlo, pide confirmación para INSERT, UPDATE y DELETE y bloquea sentencias peligrosas. Base de datos en Azure SQL, aplicación en Azure App Service y despliegue automático con GitHub Actions y Terraform. Todo con planes gratuitos y sin tarjeta.

Aplicación: https://app-chatbot-sql-99m46.azurewebsites.net
Repositorio: https://github.com/Ssjkvinf/chatbot-sql-bd2
Artículo de Kevin (aplicación y seguridad): [ENLACE_ARTICULO_KEVIN]
Artículo de Gerald (nube y despliegue): [ENLACE_ARTICULO_GERALD]

Integrantes: Kevin Elvis Hinojosa Calloapaza y Gerald Deybi Zevallos Pinto.
Docente: Ing. Patrick Cuadros.

00:00 Introducción
00:25 Preguntas en español y SQL visible
01:25 Confirmación antes de modificar datos
02:05 Capas de seguridad
02:50 Repositorio, secrets y workflows
03:50 Cambio en vivo y despliegue automático
```

## Lista rápida para no olvidar

- [ ] Datos reiniciados y workflow en verde antes de grabar.
- [ ] Pestañas abiertas en el orden indicado, sin pantallas con claves ni identificadores de suscripción.
- [ ] Se muestran: SELECT, UPDATE con confirmación, INSERT/Cancelar, un bloqueo de la guardia y un rechazo del modelo.
- [ ] Se muestra el cambio en vivo: commit, workflow en verde y app actualizada.
- [ ] Video subido a YouTube como no listado y enlace puesto en los dos artículos.
