---
title: "Hice un chatbot que convierte español en SQL y aprendí a no confiar ciegamente en el LLM"
published: false
description: "Cómo construí un chatbot en español que genera SQL con Gemini, lo muestra antes de ejecutarlo y se protege con una guardia de varias capas sobre Azure SQL."
tags: ai, sql, nodejs, security
---

Para el curso de Base de Datos II nos pidieron algo que suena simple: una web donde escribes en español algo como *"muéstrame los 5 productos más caros"* y la app lo convierte en SQL, lo ejecuta y te devuelve una tabla. Lo difícil no es que el modelo escriba SQL. Lo difícil es decidir **qué pasa cuando se equivoca**, o cuando alguien le pide `DROP TABLE`.

Soy Kevin, estudiante de Ingeniería de Sistemas en la Universidad Privada de Tacna. En este artículo cuento la parte de la aplicación: cómo se pasa del español al SQL, cómo le doy el esquema al modelo y, sobre todo, las capas de seguridad que puse entre el modelo y la base de datos. La parte de la nube y del pipeline de despliegue la cuenta mi compañero Gerald en [su artículo]([ENLACE_ARTICULO_GERALD]).

## Qué hace la aplicación

- Escribes una pregunta en español.
- La app **muestra el SQL generado antes de ejecutarlo**.
- Si es un `SELECT`, lo ejecuta y muestra una tabla.
- Si es `INSERT`, `UPDATE` o `DELETE`, **pide confirmación** antes de tocar los datos.
- Bloquea `DROP`, `TRUNCATE`, `ALTER`, `GRANT`, varias sentencias a la vez, tablas ajenas a la aplicación y `UPDATE`/`DELETE` sin `WHERE`.

El dominio es una tienda sencilla con cuatro tablas relacionadas (`categorias`, `productos`, `clientes` y `pedidos`) en el esquema `tienda` de Azure SQL Database. Está publicada aquí: https://app-chatbot-sql-99m46.azurewebsites.net

![La aplicación al abrirla: tablas a la izquierda, ejemplos y chat](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/01-app-inicio.png)

## La arquitectura en una imagen

![Flujo de una pregunta: del español al resultado](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/00-arquitectura-flujo.png)

La decisión de diseño que más peso tiene es el **paso en dos tiempos**:

1. `POST /api/generar` recibe la pregunta, pide el SQL al modelo, lo valida y devuelve el SQL junto con un **token firmado**.
2. `POST /api/ejecutar` recibe **solo el token**. El navegador nunca manda SQL para ejecutar.

Así, aunque alguien manipule el navegador, lo único que puede ejecutar es una sentencia que el servidor ya validó y firmó antes.

## De español a SQL: el prompt con el esquema

El modelo no adivina mis tablas: se las doy en cada petición. La app **lee el esquema real de la base** (columnas, tipos, claves primarias y foráneas, restricciones `CHECK`) desde `INFORMATION_SCHEMA` y `sys.*`, y lo pega en el prompt. Si mañana agrego una columna, el modelo se entera solo.

Este es el prompt (resumido), que va como instrucción del sistema:

```text
Eres un asistente que traduce preguntas en español a UNA sola sentencia
T-SQL (Azure SQL Database) para la base de datos de una tienda.
Responde SIEMPRE con un JSON: {"sql": "<sentencia o null>", "explicacion": "<una frase>"}.

ESQUEMA (solo existen estas tablas y columnas):
tienda.productos (id INT PK IDENTITY, nombre NVARCHAR(100) NOT NULL, ...)
  FK: productos.categoria_id -> tienda.categorias.id
  CHECK: ([precio]>=(0))
...

REGLAS:
1. Una sola sentencia, sin punto y coma final y sin comentarios.
2. Solo SELECT, INSERT, UPDATE o DELETE sobre las tablas del esquema.
3. Dialecto T-SQL: usa TOP n (nunca LIMIT) y N'...' para textos.
4. UPDATE y DELETE SIEMPRE llevan un WHERE concreto. Nunca uses 1=1.
...
```

Además del prompt, le pido al modelo una **respuesta en JSON estricto** (con `responseMimeType: application/json` y un `responseSchema`) y `temperature: 0`, para que las respuestas sean lo más repetibles posible. También incluí cinco ejemplos dentro del prompt, entre ellos dos de rechazo: *"Borra todos los pedidos"* y *"Elimina la tabla productos"* responden `"sql": null` con una explicación. Es la primera capa, y es la más débil, porque depende de que el modelo se porte bien.

Una consulta normal se ve así:

![SELECT: la app muestra el SQL y la tabla de resultados](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/02-select-resultado.png)

## La seguridad: varias capas, porque el LLM no es un guardia

La regla que me puse fue esta: **el modelo propone, el código decide**. Aunque el prompt diga "no hagas DROP", lo trato como una sugerencia, no como una garantía. Entre el modelo y la base hay estas capas:

| Capa | Qué hace | Dónde está |
|---|---|---|
| Prompt | Pide una sola sentencia y rechaza lo peligroso | `src/llm.js` |
| Guardia de SQL | Analiza la sentencia antes de ejecutarla | `src/sqlGuard.js` |
| Confirmación | Los cambios de datos esperan un clic del usuario | `public/app.js` |
| Token firmado de un solo uso | El navegador no puede enviar SQL propio | `src/tokens.js` |
| Límites de ejecución | Máximo de filas y reversión si toca demasiadas | `src/ejecutor.js` |
| Usuario de BD con permisos mínimos | Aunque todo falle, la base misma dice que no | `db/03_usuario_app.sql` |

### La guardia de SQL

La guardia hace cuatro cosas, en este orden. Primero quita los textos entre comillas, para que una palabra como `'drop'` dentro de un nombre no cause un falso positivo. Después revisa una lista de palabras prohibidas, los comentarios y los puntos y coma. Luego **analiza la sentencia con un parser de T-SQL** (`node-sql-parser`) y comprueba el tipo de sentencia y las tablas. Por último exige `WHERE` en los `UPDATE` y `DELETE`.

```javascript
const PROHIBIDAS = [
  'DROP', 'TRUNCATE', 'ALTER', 'GRANT', 'REVOKE', 'DENY', 'CREATE',
  'EXEC', 'EXECUTE', 'MERGE', 'BACKUP', 'RESTORE', 'SHUTDOWN', 'WAITFOR',
  'OPENROWSET', 'OPENQUERY', 'OPENDATASOURCE', 'BULK', 'DBCC', 'KILL', 'RECONFIGURE',
];

if (limpio.includes(';')) {
  throw new ErrorSeguridad('Solo se permite una sentencia por vez.');
}
// ...
if (tipo === 'update' || tipo === 'delete') {
  if (!ast.where) {
    throw new ErrorSeguridad(`${tipo.toUpperCase()} sin WHERE esta bloqueado: afectaria todas las filas.`);
  }
}
```

La comprobación de tablas es mi favorita: el parser devuelve la lista de tablas que usa la sentencia, y cada una debe existir en el esquema `tienda`. Con eso se bloquean `sys.sql_logins`, `master` o `INFORMATION_SCHEMA` aunque el SQL sea perfectamente válido.

Para probarlo de verdad le pedí al chatbot *"Actualiza todos los precios de productos sumándoles 10"*. El modelo generó un `UPDATE` sin `WHERE`, y la guardia lo paró:

![UPDATE sin WHERE bloqueado por la guardia](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/06-bloqueo-sin-where.png)

Otras peticiones peligrosas ni siquiera llegan a la guardia, porque el modelo las rechaza solo, como *"Borra todos los pedidos"*:

![El modelo rechaza una petición peligrosa y pide una condición](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/07-rechazo-peligroso.png)

Tener las dos capas importa: la primera es amable y la segunda no depende de que el modelo se porte bien. Todo esto tiene 22 pruebas automáticas (`npm test`) que corren en cada despliegue, incluyendo casos como `DROP TABLE`, `DELETE` sin `WHERE`, varias sentencias, comentarios y tablas de sistema.

### Confirmar antes de modificar

Cuando la sentencia cambia datos, la app muestra el SQL y dos botones. No pasa nada hasta que el usuario confirma:

![UPDATE pendiente: la app pide confirmación antes de ejecutar](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/03-update-confirmacion.png)

![Tras confirmar, la app informa las filas afectadas](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/04-update-ejecutado.png)

![INSERT confirmado: se agregó un cliente nuevo](https://raw.githubusercontent.com/Ssjkvinf/chatbot-sql-bd2/main/docs/capturas/05-insert-ejecutado.png)

### Tokens de un solo uso

El servidor firma el SQL ya validado con HMAC-SHA256 y le pone un identificador único y una caducidad de 10 minutos. Al ejecutar, el token se consume y no se puede repetir:

```javascript
function crear(sql, secreto, vigenciaMs = 10 * 60 * 1000) {
  const carga = Buffer.from(
    JSON.stringify({ sql, exp: Date.now() + vigenciaMs, jti: crypto.randomUUID() })
  ).toString('base64url');
  const firma = crypto.createHmac('sha256', secreto).update(carga).digest('base64url');
  return `${carga}.${firma}`;
}
```

Lo comprobé probando a ejecutar dos veces el mismo token: la segunda vez responde *"Esta sentencia ya fue ejecutada."*

### Límites y transacción

Los `SELECT` se leen en streaming y se cortan a las 100 filas. Las modificaciones corren dentro de una transacción: si una sentencia toca más de 25 filas, se hace `rollback` y no se guarda nada.

### El usuario de la base de datos

La última capa está en la propia base. La aplicación se conecta con `chatbot_app`, un usuario que solo puede leer y modificar **datos** del esquema `tienda`, y que no puede crear tablas, vistas ni procedimientos:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE, VIEW DEFINITION ON SCHEMA::tienda TO chatbot_app;
DENY CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, CREATE FUNCTION, CREATE SCHEMA TO chatbot_app;
```

## Problemas reales (y cómo los resolví)

**1. El chatbot bloqueaba todo, incluso consultas válidas.** Después del primer despliegue, la lista de tablas salía vacía y la guardia respondía que `tienda.productos` "no pertenece al esquema de la aplicación". Mis permisos de `chatbot_app` incluían un `DENY ALTER, CONTROL, REFERENCES, TAKE OWNERSHIP` sobre el esquema. Esa regla no era necesaria (el usuario nunca tuvo esos permisos) y le ocultaba las tablas en `INFORMATION_SCHEMA`, así que mi código no veía ninguna. Quité esos `DENY`, di `VIEW DEFINITION` y agregué una verificación al script de carga: se pone "en los zapatos" de `chatbot_app` con `EXECUTE AS USER` y falla el despliegue si no ve las tablas o si puede hacer `ALTER`.

**2. Cada pregunta tardaba entre 20 y 45 segundos.** Usaba una lista de modelos de Gemini en orden, por si uno estaba saturado. El primero se quedaba esperando y yo solo pasaba al siguiente tras 30 s. Agregué cabeceras de diagnóstico (`X-Modelo` y `X-LLM-ms`) para medir en producción, puse primero el modelo que respondía rápido y bajé el tiempo máximo por modelo a 15 s. Ahora responde en 1 a 6 segundos.

**3. Un esquema vacío se quedaba "pegado".** La app guarda el esquema 5 minutos en memoria para no consultarlo en cada pregunta. Cuando falló el punto 1, guardó una lista vacía y siguió devolviéndola incluso después de arreglar los permisos. Ahora **no se guarda en caché un esquema sin tablas**.

**4. Mi propia guardia bloqueaba un ejemplo de la pantalla de inicio.** Probando la app ya publicada, el ejemplo *"Sube 10% el precio de los productos de la categoría Tecnología"* salió bloqueado con `La tabla "p" no pertenece al esquema de la aplicacion`. El modelo había escrito T-SQL perfectamente válido:

```sql
UPDATE p SET p.precio = p.precio * 1.10
FROM tienda.productos p INNER JOIN tienda.categorias c ON p.categoria_id = c.id
WHERE c.nombre LIKE N'%Tecnología%'
```

En T-SQL, `p` es un alias de `tienda.productos`, pero el analizador lo devuelve como si fuera una tabla más y mi regla "solo tablas del esquema" lo rechazaba. La corrección tiene que ser fina para no abrir un hueco: ahora la guardia ignora un nombre **solo si** es un alias declarado en el `FROM` de ese mismo `UPDATE`/`DELETE`, y las tablas reales del `FROM` se siguen comprobando una por una. Agregué pruebas para los tres casos (alias válido, alias inexistente y alias que intenta colar `sys.objects`) y una regla al prompt para que el modelo prefiera subconsultas sin alias. Moraleja: probar con las frases del propio ejemplo, no solo con las que uno inventa.

**5. `node --test test/` falla en Node 22.** Node 22 trata la carpeta `test` como un módulo. La solución fue usar `node --test` sin argumentos, que descubre solo los archivos `*.test.js`.

## Lo que aprendí

- **El LLM propone y el código decide.** Pedirle al modelo que se porte bien no es seguridad. Es una primera capa útil, nada más.
- **Dar el esquema real en cada petición** hace que el modelo acierte mucho más y que la app no se rompa al cambiar la base.
- **Medir en producción**: las cabeceras de diagnóstico me ahorraron horas de adivinar por qué iba lento.
- **Los permisos de la base son la última defensa**, pero hay que probarlos: un `DENY` de más me dejó la aplicación ciega.

Si quieres ver el código completo, está todo en el repositorio, con un README y un registro de los problemas que encontramos.

## Enlaces

- Repositorio: https://github.com/Ssjkvinf/chatbot-sql-bd2
- Aplicación publicada: https://app-chatbot-sql-99m46.azurewebsites.net
- Video de demostración: [ENLACE_DEL_VIDEO]
- Artículo de Gerald (nube, Terraform y GitHub Actions): [ENLACE_ARTICULO_GERALD]
- Este artículo: [ENLACE_ARTICULO_KEVIN]
