'use strict';
// Guardia de seguridad: valida la sentencia que propone el LLM ANTES de ejecutarla.
// Es la primera de varias capas (despues vienen el usuario de BD con permisos minimos,
// el limite de filas y la transaccion que se revierte si toca demasiadas filas).
const { Parser } = require('node-sql-parser');

const parser = new Parser();
const OPCIONES = { database: 'TransactSQL' };
const TIPOS_PERMITIDOS = ['select', 'insert', 'update', 'delete'];
const LARGO_MAXIMO = 2000;

const PROHIBIDAS = [
  'DROP', 'TRUNCATE', 'ALTER', 'GRANT', 'REVOKE', 'DENY', 'CREATE',
  'EXEC', 'EXECUTE', 'MERGE', 'BACKUP', 'RESTORE', 'SHUTDOWN', 'WAITFOR',
  'OPENROWSET', 'OPENQUERY', 'OPENDATASOURCE', 'BULK', 'DBCC', 'KILL', 'RECONFIGURE',
];
const REGEX_PROHIBIDAS = new RegExp(`\\b(${PROHIBIDAS.join('|')})\\b|\\b(?:xp|sp)_\\w+`, 'i');

class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorSeguridad';
  }
}

// Reemplaza literales de texto y identificadores entre corchetes/comillas por marcadores vacios,
// para que las palabras que estan dentro de un texto ('drop') no se confundan con comandos.
function sinLiterales(sql) {
  return sql
    .replace(/N?'(?:[^']|'')*'/gi, "''")
    .replace(/\[[^\]]*\]/g, '[]')
    .replace(/"[^"]*"/g, '""');
}

function validarSQL(sqlOriginal, tablasPermitidas, esquema = 'tienda') {
  if (typeof sqlOriginal !== 'string' || !sqlOriginal.trim()) {
    throw new ErrorSeguridad('No hay ninguna sentencia SQL para validar.');
  }
  let sql = sqlOriginal.trim();
  if (sql.length > LARGO_MAXIMO) throw new ErrorSeguridad('La sentencia es demasiado larga.');
  sql = sql.replace(/;\s*$/, '').trim(); // se tolera un unico ; final

  const limpio = sinLiterales(sql);

  if (/--|\/\*|\*\//.test(limpio)) {
    throw new ErrorSeguridad('Las sentencias con comentarios no estan permitidas.');
  }
  if (limpio.includes(';')) {
    throw new ErrorSeguridad('Solo se permite una sentencia por vez.');
  }
  const prohibida = limpio.match(REGEX_PROHIBIDAS);
  if (prohibida) {
    throw new ErrorSeguridad(`Sentencia bloqueada: ${prohibida[0].toUpperCase()} no esta permitido.`);
  }

  let resultado;
  try {
    resultado = parser.parse(sql, OPCIONES);
  } catch (_) {
    throw new ErrorSeguridad('No pude interpretar la sentencia como T-SQL valido.');
  }
  let ast = resultado.ast;
  if (Array.isArray(ast)) {
    if (ast.length !== 1) throw new ErrorSeguridad('Solo se permite una sentencia por vez.');
    ast = ast[0];
  }
  const tipo = String(ast && ast.type).toLowerCase();
  if (!TIPOS_PERMITIDOS.includes(tipo)) {
    throw new ErrorSeguridad('Solo se permiten SELECT, INSERT, UPDATE y DELETE.');
  }
  if (tipo === 'select' && /\binto\b/i.test(limpio)) {
    throw new ErrorSeguridad('SELECT ... INTO no esta permitido.');
  }

  // Solo tablas del esquema de la app
  // En T-SQL se puede escribir UPDATE p SET ... FROM tienda.productos p: ahi "p" es un alias
  // de una tabla del FROM (que se valida igual), no una tabla. Se ignoran solo esos alias.
  const aliasesDelFrom = new Set(
    (Array.isArray(ast.from) ? ast.from : [])
      .map((f) => f && f.as && String(f.as).toLowerCase())
      .filter(Boolean)
  );
  const tablas = [];
  for (const entrada of resultado.tableList || []) {
    const [operacion, esq, tabla] = String(entrada).split('::');
    const sinEsquema = !esq || esq === 'null';
    if (
      (operacion === 'update' || operacion === 'delete') &&
      sinEsquema && tabla && aliasesDelFrom.has(tabla.toLowerCase())
    ) {
      continue;
    }
    const esquemaOk = !esq || esq === 'null' || esq.toLowerCase() === esquema;
    if (!esquemaOk || !tabla || !tablasPermitidas.has(tabla.toLowerCase())) {
      throw new ErrorSeguridad(
        `La tabla "${esq && esq !== 'null' ? esq + '.' : ''}${tabla}" no pertenece al esquema de la aplicacion.`
      );
    }
    tablas.push(tabla.toLowerCase());
  }
  if (tablas.length === 0) throw new ErrorSeguridad('La sentencia no usa ninguna tabla de la aplicacion.');

  // UPDATE y DELETE siempre con WHERE (y que no sea una condicion que siempre se cumple)
  if (tipo === 'update' || tipo === 'delete') {
    if (!ast.where) {
      throw new ErrorSeguridad(`${tipo.toUpperCase()} sin WHERE esta bloqueado: afectaria todas las filas.`);
    }
    if (/\b(?:where|or|and)\s*\(*\s*(\d+)\s*=\s*\1\b/i.test(limpio) || /(?:''\s*=\s*'')/.test(limpio)) {
      throw new ErrorSeguridad('El WHERE es una condicion que siempre se cumple; se bloquea por seguridad.');
    }
  }

  return { sql, tipo, tablas: [...new Set(tablas)] };
}

module.exports = { validarSQL, ErrorSeguridad };
