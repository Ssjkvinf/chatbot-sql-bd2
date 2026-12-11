'use strict';
const { sql: mssql, obtenerPool, conReintento, esTransitorio } = require('./db');
const cfg = require('./config');

class ErrorEjecucion extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.name = 'ErrorEjecucion';
    this.estado = estado;
  }
}

function dosDigitos(n) {
  return String(n).padStart(2, '0');
}

function formatearValor(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const f = `${v.getUTCFullYear()}-${dosDigitos(v.getUTCMonth() + 1)}-${dosDigitos(v.getUTCDate())}`;
    const sinHora = v.getUTCHours() === 0 && v.getUTCMinutes() === 0 && v.getUTCSeconds() === 0;
    return sinHora ? f : `${f} ${dosDigitos(v.getUTCHours())}:${dosDigitos(v.getUTCMinutes())}`;
  }
  if (Buffer.isBuffer(v)) return '(binario)';
  if (typeof v === 'bigint') return v.toString();
  return v;
}

// SELECT en streaming: se corta al llegar al limite de filas, sin traer todo a memoria.
async function ejecutarSelect(sentencia) {
  // Un SELECT se puede repetir sin riesgo si la base se estaba despertando
  return conReintento(() => ejecutarSelectUnaVez(sentencia));
}

async function ejecutarSelectUnaVez(sentencia) {
  const pool = await obtenerPool();
  const max = cfg.maxFilas;
  return new Promise((resolve, reject) => {
    const req = pool.request();
    req.stream = true;
    const filas = [];
    let columnas = [];
    let truncado = false;
    let terminado = false;

    const fin = (err) => {
      if (terminado) return;
      terminado = true;
      if (err) reject(err);
      else resolve({ columnas, filas, truncado, maxFilas: max });
    };

    req.on('recordset', (meta) => {
      if (columnas.length === 0) {
        columnas = Object.values(meta)
          .sort((a, b) => a.index - b.index)
          .map((c) => c.name);
      }
    });
    req.on('row', (fila) => {
      if (truncado) return;
      if (filas.length >= max) {
        truncado = true;
        req.cancel();
        return;
      }
      const limpia = {};
      for (const k of Object.keys(fila)) limpia[k] = formatearValor(fila[k]);
      filas.push(limpia);
    });
    req.on('error', (err) => {
      if (truncado && (err.code === 'ECANCEL' || /cancel/i.test(err.message))) return fin();
      fin(err);
    });
    req.on('done', () => fin());
    req.query(sentencia);
  });
}

// INSERT / UPDATE / DELETE dentro de una transaccion. Si toca mas filas que el maximo, se revierte.
async function ejecutarModificacion(sentencia) {
  // Solo se reintenta la conexion y el inicio de la transaccion; la sentencia se ejecuta una sola vez.
  const tx = await conReintento(async () => {
    const pool = await obtenerPool();
    const t = new mssql.Transaction(pool);
    await t.begin();
    return t;
  });
  try {
    const r = await new mssql.Request(tx).query(sentencia);
    const afectadas = (r.rowsAffected || []).reduce((a, b) => a + b, 0);
    if (afectadas > cfg.maxFilasModificadas) {
      await tx.rollback();
      throw new ErrorEjecucion(
        `La sentencia habria modificado ${afectadas} filas y el maximo permitido es ${cfg.maxFilasModificadas}. Se revirtio sin guardar cambios.`
      );
    }
    await tx.commit();
    return { filasAfectadas: afectadas };
  } catch (e) {
    if (!(e instanceof ErrorEjecucion)) {
      try {
        await tx.rollback();
      } catch (_) {
        /* ya estaba revertida */
      }
    }
    throw e;
  }
}

// Traduce errores frecuentes de SQL Server a mensajes entendibles
function traducirErrorSQL(e) {
  const n = e && (e.number || (e.originalError && e.originalError.number));
  if (n === 547) return 'La operacion viola una restriccion de la base (clave foranea o valor no permitido).';
  if (n === 2627 || n === 2601) return 'Ya existe un registro con ese valor unico (por ejemplo, el email).';
  if (n === 229 || n === 262 || n === 300) return 'El usuario de la aplicacion no tiene permiso para esa operacion.';
  if (n === 515) return 'Falta un dato obligatorio para guardar el registro.';
  if (n === 8152) return 'Algun texto es mas largo de lo que admite la columna.';
  if (n === 245 || n === 8114 || n === 241) return 'Algun valor no tiene el tipo de dato correcto.';
  if (e && (e.code === 'ETIMEOUT' || e.code === 'ETIMEDOUT')) return 'La consulta tardo demasiado y se cancelo.';
  if (e && (esTransitorio(e) || e.code === 'ENOTOPEN')) {
    return 'No pude conectar con la base de datos (puede estar despertando). Intenta de nuevo en unos segundos.';
  }
  return 'La base de datos rechazo la sentencia.';
}

module.exports = { ejecutarSelect, ejecutarModificacion, traducirErrorSQL, ErrorEjecucion };
