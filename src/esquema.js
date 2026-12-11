'use strict';
const cfg = require('./config');
const { obtenerPool, conReintento } = require('./db');

let cache = null;
const VIGENCIA_MS = 5 * 60 * 1000;

function formatoTipo(c) {
  const t = String(c.tipo).toUpperCase();
  if (['NVARCHAR', 'VARCHAR', 'NCHAR', 'CHAR'].includes(t)) {
    return `${t}(${c.largo === -1 ? 'MAX' : c.largo})`;
  }
  if (t === 'DECIMAL' || t === 'NUMERIC') return `${t}(${c.precision},${c.escala})`;
  return t;
}

// Lee de la propia base de datos las tablas, columnas, claves y restricciones del esquema "tienda".
// El usuario de la app solo ve lo que tiene permitido, asi que el LLM solo conoce esas tablas.
async function obtenerEsquema() {
  if (cache && Date.now() - cache.hora < VIGENCIA_MS) return cache.datos;
  // Leer el esquema es de solo lectura: si la base se esta despertando, se reintenta
  return conReintento(leerEsquema, { incluirTimeout: true });
}

async function leerEsquema() {
  const pool = await obtenerPool();
  const esquema = cfg.esquema;

  const columnas = await pool
    .request()
    .input('esq', esquema)
    .query(`
      SELECT c.TABLE_NAME AS tabla, c.COLUMN_NAME AS columna, c.DATA_TYPE AS tipo,
             c.CHARACTER_MAXIMUM_LENGTH AS largo, c.NUMERIC_PRECISION AS [precision], c.NUMERIC_SCALE AS escala,
             c.IS_NULLABLE AS nulo,
             COLUMNPROPERTY(OBJECT_ID(c.TABLE_SCHEMA + '.' + c.TABLE_NAME), c.COLUMN_NAME, 'IsIdentity') AS identidad
      FROM INFORMATION_SCHEMA.COLUMNS c
      JOIN INFORMATION_SCHEMA.TABLES t
        ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
      WHERE c.TABLE_SCHEMA = @esq
      ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`);

  const claves = await pool
    .request()
    .input('esq', esquema)
    .query(`
      SELECT k.TABLE_NAME AS tabla, k.COLUMN_NAME AS columna
      FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
      JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
        ON k.CONSTRAINT_NAME = tc.CONSTRAINT_NAME AND k.TABLE_SCHEMA = tc.TABLE_SCHEMA
      WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY' AND tc.TABLE_SCHEMA = @esq`);

  const foraneas = await pool
    .request()
    .input('esq', esquema)
    .query(`
      SELECT tp.name AS tabla, cp.name AS columna, tr.name AS tabla_ref, cr.name AS columna_ref
      FROM sys.foreign_key_columns fkc
      JOIN sys.tables tp ON tp.object_id = fkc.parent_object_id
      JOIN sys.schemas s ON s.schema_id = tp.schema_id
      JOIN sys.columns cp ON cp.object_id = fkc.parent_object_id AND cp.column_id = fkc.parent_column_id
      JOIN sys.tables tr ON tr.object_id = fkc.referenced_object_id
      JOIN sys.columns cr ON cr.object_id = fkc.referenced_object_id AND cr.column_id = fkc.referenced_column_id
      WHERE s.name = @esq`);

  const checks = await pool
    .request()
    .input('esq', esquema)
    .query(`
      SELECT t.name AS tabla, cc.definition AS definicion
      FROM sys.check_constraints cc
      JOIN sys.tables t ON t.object_id = cc.parent_object_id
      JOIN sys.schemas s ON s.schema_id = t.schema_id
      WHERE s.name = @esq`);

  const tablas = new Map();
  for (const c of columnas.recordset) {
    if (!tablas.has(c.tabla)) tablas.set(c.tabla, { columnas: [], pk: [], fks: [], checks: [] });
    tablas.get(c.tabla).columnas.push(c);
  }
  for (const k of claves.recordset) tablas.get(k.tabla)?.pk.push(k.columna);
  for (const f of foraneas.recordset) tablas.get(f.tabla)?.fks.push(f);
  for (const c of checks.recordset) tablas.get(c.tabla)?.checks.push(c.definicion);

  const lineas = [];
  for (const [nombre, t] of tablas) {
    const cols = t.columnas
      .map((c) => {
        const partes = [c.columna, formatoTipo(c)];
        if (t.pk.includes(c.columna)) partes.push('PK');
        if (c.identidad === 1) partes.push('IDENTITY');
        if (c.nulo === 'NO' && !t.pk.includes(c.columna)) partes.push('NOT NULL');
        return partes.join(' ');
      })
      .join(', ');
    lineas.push(`${esquema}.${nombre} (${cols})`);
    for (const f of t.fks) lineas.push(`  FK: ${nombre}.${f.columna} -> ${esquema}.${f.tabla_ref}.${f.columna_ref}`);
    for (const ch of t.checks) lineas.push(`  CHECK: ${ch}`);
  }

  const datos = {
    texto: lineas.join('\n'),
    tablasPermitidas: new Set([...tablas.keys()].map((n) => n.toLowerCase())),
    tablas: [...tablas.entries()].map(([nombre, t]) => ({
      nombre,
      columnas: t.columnas.map((c) => c.columna),
    })),
  };
  // No se guarda en cache un esquema vacio (por ejemplo, si la base aun se estaba cargando)
  if (tablas.size > 0) cache = { hora: Date.now(), datos };
  return datos;
}

function invalidarCache() {
  cache = null;
}

module.exports = { obtenerEsquema, invalidarCache };
