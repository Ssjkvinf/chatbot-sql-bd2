'use strict';
// Prueba de la API completa con la base de datos y el LLM simulados (no usa red ni secretos).
const test = require('node:test');
const assert = require('node:assert/strict');

const esquema = require('../src/esquema');
const llm = require('../src/llm');
const ejecutor = require('../src/ejecutor');

let propuesta = { sql: null, explicacion: '' };
const llamadas = { select: 0, modificacion: 0 };

esquema.obtenerEsquema = async () => ({
  texto: 'tienda.productos (id INT PK, nombre NVARCHAR(100), precio DECIMAL(10,2))',
  tablasPermitidas: new Set(['categorias', 'productos', 'clientes', 'pedidos']),
  tablas: [{ nombre: 'productos', columnas: ['id', 'nombre', 'precio'] }],
});
llm.generarSQL = async () => propuesta;
ejecutor.ejecutarSelect = async () => {
  llamadas.select++;
  return { columnas: ['nombre'], filas: [{ nombre: 'Mouse' }], truncado: false, maxFilas: 100 };
};
ejecutor.ejecutarModificacion = async () => {
  llamadas.modificacion++;
  return { filasAfectadas: 1 };
};

const app = require('../src/server');

let servidor;
let base;
test.before(async () => {
  await new Promise((r) => {
    servidor = app.listen(0, r);
  });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => servidor.close());

const post = async (ruta, cuerpo) => {
  const res = await fetch(base + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  return { estado: res.status, datos: await res.json() };
};

test('GET /api/salud responde ok', async () => {
  const res = await fetch(base + '/api/salud');
  const datos = await res.json();
  assert.equal(res.status, 200);
  assert.equal(datos.estado, 'ok');
});

test('una pregunta vacia se rechaza', async () => {
  const r = await post('/api/generar', { pregunta: '   ' });
  assert.equal(r.estado, 400);
});

test('SELECT: se genera, no pide confirmacion y se ejecuta con el token', async () => {
  propuesta = { sql: 'SELECT nombre FROM tienda.productos', explicacion: 'Lista nombres.' };
  const g = await post('/api/generar', { pregunta: 'dame los productos' });
  assert.equal(g.estado, 200);
  assert.equal(g.datos.tipo, 'select');
  assert.equal(g.datos.requiereConfirmacion, false);
  assert.ok(g.datos.token);
  const e = await post('/api/ejecutar', { token: g.datos.token });
  assert.equal(e.estado, 200);
  assert.equal(e.datos.filas[0].nombre, 'Mouse');
  // el token es de un solo uso
  const otra = await post('/api/ejecutar', { token: g.datos.token });
  assert.equal(otra.estado, 400);
});

test('INSERT: pide confirmacion y solo se ejecuta al confirmar', async () => {
  propuesta = {
    sql: "INSERT INTO tienda.clientes (nombre, email, ciudad) VALUES (N'Ana', N'ana@example.com', N'Lima')",
    explicacion: 'Inserta un cliente.',
  };
  const antes = llamadas.modificacion;
  const g = await post('/api/generar', { pregunta: 'agrega a Ana' });
  assert.equal(g.datos.requiereConfirmacion, true);
  assert.equal(llamadas.modificacion, antes, 'no debe ejecutarse al generar');
  const e = await post('/api/ejecutar', { token: g.datos.token });
  assert.equal(e.datos.filasAfectadas, 1);
  assert.equal(llamadas.modificacion, antes + 1);
});

test('DELETE sin WHERE queda bloqueado y no entrega token', async () => {
  propuesta = { sql: 'DELETE FROM tienda.pedidos', explicacion: 'Borra todo.' };
  const g = await post('/api/generar', { pregunta: 'borra todos los pedidos' });
  assert.equal(g.datos.bloqueado, true);
  assert.match(g.datos.motivo, /sin WHERE/);
  assert.equal(g.datos.token, undefined);
});

test('DROP TABLE queda bloqueado', async () => {
  propuesta = { sql: 'DROP TABLE tienda.productos', explicacion: 'Elimina la tabla.' };
  const g = await post('/api/generar', { pregunta: 'elimina la tabla productos' });
  assert.equal(g.datos.bloqueado, true);
  assert.match(g.datos.motivo, /DROP/);
});

test('si el LLM no puede responder, se muestra su explicacion', async () => {
  propuesta = { sql: null, explicacion: 'No puedo hacer eso.' };
  const g = await post('/api/generar', { pregunta: 'hazme un cafe' });
  assert.equal(g.datos.sql, null);
  assert.equal(g.datos.mensaje, 'No puedo hacer eso.');
});

test('un token falso no ejecuta nada', async () => {
  const antes = llamadas.modificacion;
  const e = await post('/api/ejecutar', { token: 'abc.def' });
  assert.equal(e.estado, 400);
  const e2 = await post('/api/ejecutar', {});
  assert.equal(e2.estado, 400);
  assert.equal(llamadas.modificacion, antes);
});
