'use strict';
const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');

const cfg = require('./config');
const { obtenerEsquema } = require('./esquema');
const { generarSQL, ErrorLLM } = require('./llm');
const { validarSQL, ErrorSeguridad } = require('./sqlGuard');
const tokens = require('./tokens');
const { ejecutarSelect, ejecutarModificacion, traducirErrorSQL, ErrorEjecucion } = require('./ejecutor');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'",
  });
  next();
});
app.use(express.static(path.join(__dirname, '..', 'public')));

const limitador = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Espera un minuto e intenta de nuevo.' },
});

// Estado de la app (no toca la base de datos para no despertarla innecesariamente)
app.get('/api/salud', (req, res) => {
  res.json({
    estado: 'ok',
    version: cfg.version,
    commit: cfg.commit,
    fechaBuild: cfg.fechaBuild,
    modelos: cfg.modelos,
  });
});

// Tablas disponibles (para mostrarlas en la interfaz)
app.get('/api/esquema', async (req, res, next) => {
  try {
    const esquema = await obtenerEsquema();
    res.json({ tablas: esquema.tablas });
  } catch (e) {
    next(e);
  }
});

// Paso 1: de lenguaje natural a SQL. Aun NO se ejecuta nada.
app.post('/api/generar', limitador, async (req, res, next) => {
  try {
    const pregunta = String(req.body?.pregunta || '').trim();
    if (!pregunta) return res.status(400).json({ error: 'Escribe una pregunta.' });
    if (pregunta.length > 500) return res.status(400).json({ error: 'La pregunta es muy larga (maximo 500 caracteres).' });

    const esquema = await obtenerEsquema();
    const inicio = Date.now();
    const propuesta = await generarSQL(pregunta, esquema.texto);
    // Cabeceras de diagnostico: que modelo respondio y cuanto tardo el LLM
    res.set('X-Modelo', propuesta.modelo || '');
    res.set('X-LLM-ms', String(Date.now() - inicio));

    if (!propuesta.sql) {
      return res.json({ sql: null, mensaje: propuesta.explicacion || 'No pude convertir eso en una consulta.' });
    }

    let valida;
    try {
      valida = validarSQL(propuesta.sql, esquema.tablasPermitidas, cfg.esquema);
    } catch (e) {
      if (e instanceof ErrorSeguridad) {
        return res.json({ sql: propuesta.sql, bloqueado: true, motivo: e.message });
      }
      throw e;
    }

    res.json({
      sql: valida.sql,
      tipo: valida.tipo,
      explicacion: propuesta.explicacion,
      requiereConfirmacion: valida.tipo !== 'select',
      token: tokens.crear(valida.sql, cfg.secretoTokens),
    });
  } catch (e) {
    next(e);
  }
});

// Paso 2: ejecutar la sentencia ya validada (el cliente solo devuelve el token firmado)
app.post('/api/ejecutar', limitador, async (req, res, next) => {
  try {
    let sentencia;
    try {
      sentencia = tokens.consumir(req.body?.token, cfg.secretoTokens);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }

    // Se valida de nuevo por si el esquema o las reglas cambiaron
    const esquema = await obtenerEsquema();
    const valida = validarSQL(sentencia, esquema.tablasPermitidas, cfg.esquema);

    if (valida.tipo === 'select') {
      const r = await ejecutarSelect(valida.sql);
      return res.json({ tipo: 'select', ...r });
    }
    const r = await ejecutarModificacion(valida.sql);
    res.json({ tipo: valida.tipo, ...r });
  } catch (e) {
    next(e);
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof ErrorSeguridad) return res.status(400).json({ error: err.message });
  if (err instanceof ErrorEjecucion) return res.status(err.estado).json({ error: err.message });
  if (err instanceof ErrorLLM) return res.status(err.estado || 502).json({ error: err.message });
  console.error('Error:', err && err.name, err && err.code, err && err.number, err && err.message);
  res.status(500).json({ error: traducirErrorSQL(err) });
});

if (require.main === module) {
  app.listen(cfg.puerto, () => console.log(`Chatbot SQL escuchando en el puerto ${cfg.puerto}`));
}

module.exports = app;
