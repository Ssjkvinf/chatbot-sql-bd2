'use strict';
// Tokens firmados (HMAC) de un solo uso. El cliente NUNCA envia SQL para ejecutar:
// solo devuelve el token que el servidor emitio junto con el SQL ya validado.
const crypto = require('crypto');

const usados = new Map(); // jti -> expiracion

function limpiarUsados() {
  const ahora = Date.now();
  for (const [id, exp] of usados) if (exp < ahora) usados.delete(id);
}

function crear(sql, secreto, vigenciaMs = 10 * 60 * 1000) {
  const carga = Buffer.from(
    JSON.stringify({ sql, exp: Date.now() + vigenciaMs, jti: crypto.randomUUID() })
  ).toString('base64url');
  const firma = crypto.createHmac('sha256', secreto).update(carga).digest('base64url');
  return `${carga}.${firma}`;
}

// Devuelve el SQL si el token es valido, no vencio y no se uso antes. Si no, lanza un error.
function consumir(token, secreto) {
  if (typeof token !== 'string' || !token.includes('.')) throw new Error('Token invalido.');
  const [carga, firma] = token.split('.');
  const esperada = crypto.createHmac('sha256', secreto).update(carga).digest('base64url');
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Token invalido.');
  let datos;
  try {
    datos = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8'));
  } catch (_) {
    throw new Error('Token invalido.');
  }
  limpiarUsados();
  if (datos.exp < Date.now()) throw new Error('La confirmacion vencio. Vuelve a hacer la pregunta.');
  if (usados.has(datos.jti)) throw new Error('Esta sentencia ya fue ejecutada.');
  usados.set(datos.jti, datos.exp);
  return datos.sql;
}

module.exports = { crear, consumir };
