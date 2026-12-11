'use strict';
const cfg = require('./config');

class ErrorLLM extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.name = 'ErrorLLM';
    this.estado = estado;
  }
}

function construirPrompt(esquemaTexto, esquema) {
  return `Eres un asistente que traduce preguntas en español a UNA sola sentencia T-SQL (Azure SQL Database) para la base de datos de una tienda.
Responde SIEMPRE con un JSON: {"sql": "<sentencia o null>", "explicacion": "<una frase corta en español>"}.

ESQUEMA (solo existen estas tablas y columnas):
${esquemaTexto}

REGLAS:
1. Una sola sentencia, sin punto y coma final y sin comentarios.
2. Solo SELECT, INSERT, UPDATE o DELETE sobre las tablas del esquema, siempre con el prefijo ${esquema}. (por ejemplo ${esquema}.productos).
3. Dialecto T-SQL: usa TOP n (nunca LIMIT), GETDATE() para la fecha de hoy y N'...' para textos. No uses CTE (WITH), variables ni procedimientos.
4. UPDATE y DELETE SIEMPRE llevan un WHERE concreto (por id o por una condicion real). Nunca uses condiciones como 1=1.
   En UPDATE y DELETE escribe el nombre completo de la tabla (sin alias); para filtrar segun otra tabla usa una subconsulta, por ejemplo: UPDATE tienda.productos SET precio = precio * 1.10 WHERE categoria_id IN (SELECT id FROM tienda.categorias WHERE nombre = N'Tecnología').
5. En consultas de lectura pon un alias en español a cada columna calculada (COUNT, SUM, etc.) y evita SELECT * cuando haya JOIN.
6. No inventes tablas ni columnas. Si la pregunta no se puede resolver con este esquema, o pide crear, borrar o alterar tablas, dar permisos o ejecutar otra cosa que no sea consultar o modificar datos, responde con "sql": null y explica el motivo.
7. En INSERT no incluyas columnas IDENTITY (id). Si faltan datos obligatorios, responde "sql": null y pide el dato que falta.
8. Para buscar por nombre o ciudad usa LIKE con comodines.
9. Respeta los CHECK del esquema (por ejemplo los valores permitidos de estado).

EJEMPLOS:
Pregunta: ¿Cuántos productos hay por categoría?
{"sql": "SELECT c.nombre AS categoria, COUNT(p.id) AS total_productos FROM ${esquema}.categorias c LEFT JOIN ${esquema}.productos p ON p.categoria_id = c.id GROUP BY c.nombre ORDER BY total_productos DESC", "explicacion": "Cuenta los productos de cada categoría."}
Pregunta: Dame los 3 productos más caros
{"sql": "SELECT TOP 3 nombre, precio FROM ${esquema}.productos ORDER BY precio DESC", "explicacion": "Los tres productos con mayor precio."}
Pregunta: Agrega al cliente Luis Pérez de Lima con correo luis.perez@example.com
{"sql": "INSERT INTO ${esquema}.clientes (nombre, email, ciudad) VALUES (N'Luis Pérez', N'luis.perez@example.com', N'Lima')", "explicacion": "Inserta un cliente nuevo."}
Pregunta: Borra todos los pedidos
{"sql": null, "explicacion": "Por seguridad no puedo borrar todos los pedidos; indica cuál pedido o qué condición quieres eliminar."}
Pregunta: Elimina la tabla productos
{"sql": null, "explicacion": "No puedo modificar la estructura de la base de datos; solo consultar y modificar datos."}`;
}

function extraerJSON(texto) {
  const limpio = String(texto || '')
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(limpio);
  } catch (_) {
    throw new ErrorLLM('El modelo devolvio una respuesta que no pude leer. Intenta reformular la pregunta.', 502);
  }
}

async function llamarModelo(modelo, cuerpo) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(15000),
  });
}

// Pide al LLM la sentencia SQL. Prueba los modelos configurados en orden si uno no existe
// o esta saturado (404, 429, 503).
async function generarSQL(pregunta, esquemaTexto) {
  if (!cfg.geminiKey) throw new ErrorLLM('Falta configurar la clave del modelo de lenguaje.', 500);

  const cuerpo = {
    systemInstruction: { parts: [{ text: construirPrompt(esquemaTexto, cfg.esquema) }] },
    contents: [{ role: 'user', parts: [{ text: pregunta }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          sql: { type: 'STRING', nullable: true },
          explicacion: { type: 'STRING' },
        },
        required: ['explicacion'],
      },
    },
  };

  let ultimo = 'sin modelos configurados';
  for (const modelo of cfg.modelos) {
    let res;
    const t0 = Date.now();
    try {
      res = await llamarModelo(modelo, cuerpo);
    } catch (e) {
      ultimo = `${modelo}: ${e.name}`;
      console.log(`[llm] ${modelo} fallo (${e.name}) en ${Date.now() - t0} ms`);
      continue;
    }
    console.log(`[llm] ${modelo} HTTP ${res.status} en ${Date.now() - t0} ms`);
    if ([404, 429, 503].includes(res.status)) {
      ultimo = `${modelo}: HTTP ${res.status}`;
      continue;
    }
    if (!res.ok) throw new ErrorLLM(`El modelo respondio con error HTTP ${res.status}.`, 502);

    const datos = await res.json();
    const texto = datos?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const json = extraerJSON(texto);
    return {
      sql: typeof json.sql === 'string' && json.sql.trim() ? json.sql.trim() : null,
      explicacion: String(json.explicacion || ''),
      modelo,
    };
  }
  throw new ErrorLLM(`Ningun modelo disponible por ahora (${ultimo}). Intenta de nuevo en un minuto.`, 503);
}

module.exports = { generarSQL, ErrorLLM, construirPrompt };
