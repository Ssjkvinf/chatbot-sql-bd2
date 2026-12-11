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

module.exports = { sql, obtenerPool };
