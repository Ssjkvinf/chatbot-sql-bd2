'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const numero = (valor, defecto) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : defecto;
};

// Informacion de la compilacion (la escribe el workflow de GitHub Actions antes de desplegar)
let build = {};
try {
  build = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build-info.json'), 'utf8'));
} catch (_) {
  build = {};
}

const paquete = require('../package.json');

module.exports = {
  puerto: process.env.PORT || 3000,
  esquema: 'tienda',
  db: {
    server: process.env.DB_SERVER,
    database: process.env.DB_NAME || 'chatbotdb',
    user: process.env.DB_USER || 'chatbot_app',
    password: process.env.DB_PASSWORD,
  },
  // Limite de filas que se devuelven en un SELECT
  maxFilas: numero(process.env.MAX_FILAS, 100),
  // Si un INSERT/UPDATE/DELETE toca mas filas que esto, se revierte la transaccion
  maxFilasModificadas: numero(process.env.MAX_FILAS_MODIFICADAS, 25),
  geminiKey: process.env.GEMINI_API_KEY,
  modelos: (process.env.GEMINI_MODEL || 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
  // Secreto para firmar los tokens de confirmacion; se genera al arrancar si no se define
  secretoTokens: process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex'),
  version: paquete.version,
  commit: String(build.commit || '').slice(0, 7),
  fechaBuild: build.fecha || '',
};
