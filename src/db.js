'use strict';
const sql = require('mssql');
const cfg = require('./config');

let promesaPool = null;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function conectar() {
  const pool = new sql.ConnectionPool({
    server: cfg.db.server,
    database: cfg.db.database,
    user: cfg.db.user,
    password: cfg.db.password,
    options: { encrypt: true, trustServerCertificate: false },
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
    // La base serverless puede tardar en "despertar" tras estar pausada
    connectionTimeout: 60000,
    requestTimeout: 15000,
  });
  pool.on('error', () => {
    promesaPool = null;
  });
  await pool.connect();
  return pool;
}

// Devuelve un pool reutilizable. Reintenta mientras la base serverless se reanuda.
async function obtenerPool() {
  if (!promesaPool) {
    promesaPool = (async () => {
      let ultimoError;
      for (let intento = 1; intento <= 4; intento++) {
        try {
          return await conectar();
        } catch (e) {
          ultimoError = e;
          await esperar(8000);
        }
      }
      throw ultimoError;
    })().catch((e) => {
      promesaPool = null;
      throw e;
    });
  }
  return promesaPool;
}

// Errores que aparecen mientras la base serverless se reanuda tras estar pausada
// (40613 = base no disponible, 40197/40501 = servicio ocupado, 49918-49920 = sin recursos, etc.).
const NUMEROS_TRANSITORIOS = new Set([233, 4060, 10928, 10929, 40197, 40501, 40613, 49918, 49919, 49920]);
const CODIGOS_TRANSITORIOS = new Set(['ELOGIN', 'ESOCKET', 'ECONNCLOSED', 'ECONNRESET', 'ENOTOPEN']);

function esTransitorio(e, incluirTimeout = false) {
  if (!e) return false;
  const numero = e.number || (e.originalError && e.originalError.number);
  if (numero && NUMEROS_TRANSITORIOS.has(numero)) return true;
  if (e.code && CODIGOS_TRANSITORIOS.has(e.code)) return true;
  return incluirTimeout && (e.code === 'ETIMEOUT' || e.code === 'ETIMEDOUT');
}

// Ejecuta fn y, si falla por un error transitorio de la base que se esta despertando,
// descarta el pool, espera y reintenta. Solo se usa con operaciones que se pueden repetir.
async function conReintento(fn, { intentos = 4, esperaMs = 6000, incluirTimeout = false } = {}) {
  let ultimo;
  for (let i = 1; i <= intentos; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      if (!esTransitorio(e, incluirTimeout) || i === intentos) throw e;
      console.warn(`[db] error transitorio (${e.number || e.code}), reintento ${i}/${intentos - 1}`);
      const anterior = promesaPool;
      promesaPool = null;
      if (anterior) anterior.then((p) => p.close()).catch(() => {});
      await esperar(esperaMs);
    }
  }
  throw ultimo;
}

module.exports = { sql, obtenerPool, conReintento, esTransitorio };
