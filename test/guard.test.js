'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarSQL, ErrorSeguridad } = require('../src/sqlGuard');
const tokens = require('../src/tokens');

const TABLAS = new Set(['categorias', 'productos', 'clientes', 'pedidos']);
const ok = (sql) => validarSQL(sql, TABLAS, 'tienda');
const bloqueada = (sql, patron) =>
  assert.throws(() => ok(sql), (e) => e instanceof ErrorSeguridad && (!patron || patron.test(e.message)), sql);

test('permite consultas SELECT habituales', () => {
  assert.equal(ok('SELECT TOP 3 nombre, precio FROM tienda.productos ORDER BY precio DESC').tipo, 'select');
  assert.equal(ok('SELECT * FROM productos WHERE nombre LIKE N\'%mouse%\'').tipo, 'select');
  assert.equal(
    ok(`SELECT c.nombre AS categoria, COUNT(p.id) AS total FROM tienda.categorias c
        LEFT JOIN tienda.productos p ON p.categoria_id = c.id GROUP BY c.nombre`).tipo,
    'select'
  );
  assert.equal(ok('SELECT nombre FROM tienda.productos WHERE precio > (SELECT AVG(precio) FROM tienda.productos)').tipo, 'select');
  assert.equal(ok('SELECT * FROM tienda.pedidos WHERE fecha >= DATEADD(day, -30, GETDATE());').tipo, 'select');
});

test('permite INSERT, UPDATE y DELETE con WHERE', () => {
  assert.equal(ok("INSERT INTO tienda.clientes (nombre, email, ciudad) VALUES (N'Ana', N'ana@example.com', N'Lima')").tipo, 'insert');
  assert.equal(ok('UPDATE tienda.productos SET precio = precio * 1.1 WHERE categoria_id = 2').tipo, 'update');
  assert.equal(ok('DELETE FROM tienda.pedidos WHERE id = 3').tipo, 'delete');
});

test('bloquea DROP, TRUNCATE, ALTER, GRANT y similares', () => {
  bloqueada('DROP TABLE tienda.productos', /DROP/);
  bloqueada('TRUNCATE TABLE tienda.pedidos', /TRUNCATE/);
  bloqueada('ALTER TABLE tienda.productos ADD x INT', /ALTER/);
  bloqueada('GRANT SELECT ON tienda.productos TO public', /GRANT/);
  bloqueada('CREATE TABLE tienda.x (id INT)', /CREATE/);
  bloqueada("EXEC xp_cmdshell 'dir'");
  bloqueada('SELECT * FROM tienda.productos WHERE 1=1 AND 1 IN (SELECT 1) ; EXEC sp_who');
});

test('solo una sentencia por vez', () => {
  bloqueada('SELECT 1 FROM tienda.productos; SELECT 2 FROM tienda.clientes', /una sentencia/);
  bloqueada('SELECT * FROM tienda.productos; DROP TABLE tienda.productos');
});

test('bloquea comentarios', () => {
  bloqueada('SELECT * FROM tienda.productos -- hola', /comentarios/);
  bloqueada('SELECT * FROM tienda.productos /* x */', /comentarios/);
});

test('un texto que contiene una palabra prohibida no se bloquea', () => {
  assert.equal(ok("SELECT * FROM tienda.productos WHERE nombre LIKE N'%drop%'").tipo, 'select');
  assert.equal(ok("INSERT INTO tienda.categorias (nombre) VALUES (N'Create & Alter')").tipo, 'insert');
});

test('solo tablas del esquema de la app', () => {
  bloqueada('SELECT * FROM sys.tables', /no pertenece/);
  bloqueada('SELECT * FROM master.dbo.sysdatabases', /no pertenece/);
  bloqueada('SELECT * FROM tienda.usuarios', /no pertenece/);
  bloqueada('SELECT * FROM otro.productos', /no pertenece/);
  bloqueada('SELECT * FROM INFORMATION_SCHEMA.TABLES', /no pertenece/);
});

test('UPDATE con alias de T-SQL (UPDATE p ... FROM tabla p) se permite, pero no ocultan tablas ajenas', () => {
  const r = ok("UPDATE p SET p.precio = p.precio * 1.10 FROM tienda.productos p INNER JOIN tienda.categorias c ON p.categoria_id = c.id WHERE c.nombre = N'Tecnologia'");
  assert.equal(r.tipo, 'update');
  assert.deepEqual(r.tablas.sort(), ['categorias', 'productos']);
  // un alias que no esta en el FROM sigue siendo una tabla desconocida
  bloqueada("UPDATE x SET precio = 1 FROM tienda.productos p WHERE p.id = 1", /no pertenece/);
  // el alias no sirve para colar una tabla de otro esquema
  bloqueada("UPDATE p SET p.precio = 1 FROM sys.objects p WHERE p.object_id = 1", /no pertenece/);
  bloqueada("UPDATE p SET p.precio = 1 FROM tienda.productos p", /sin WHERE/);
});

test('UPDATE y DELETE siempre con WHERE', () => {
  bloqueada('UPDATE tienda.productos SET precio = 1', /sin WHERE/);
  bloqueada('DELETE FROM tienda.pedidos', /sin WHERE/);
});

test('un WHERE que siempre se cumple tambien se bloquea', () => {
  bloqueada('DELETE FROM tienda.pedidos WHERE 1=1', /siempre se cumple/);
  bloqueada('UPDATE tienda.productos SET precio = 1 WHERE id = 5 OR 1 = 1', /siempre se cumple/);
  bloqueada("DELETE FROM tienda.pedidos WHERE '1'='1'", /siempre se cumple/);
});

test('bloquea SELECT INTO y tipos no permitidos', () => {
  bloqueada('SELECT * INTO tienda.copia FROM tienda.productos');
  bloqueada('DECLARE @x INT');
  bloqueada('');
  bloqueada('esto no es sql');
});

test('los tokens firmados son de un solo uso y no se pueden alterar', () => {
  const secreto = 'prueba';
  const t = tokens.crear('SELECT 1', secreto);
  assert.equal(tokens.consumir(t, secreto), 'SELECT 1');
  assert.throws(() => tokens.consumir(t, secreto), /ya fue ejecutada/);
  const t2 = tokens.crear('SELECT 2', secreto);
  const [carga, firma] = t2.split('.');
  const falso = Buffer.from(JSON.stringify({ sql: 'DELETE FROM x WHERE 1=1', exp: Date.now() + 1000, jti: 'a' })).toString('base64url');
  assert.throws(() => tokens.consumir(`${falso}.${firma}`, secreto), /invalido/);
  assert.throws(() => tokens.consumir(t2, 'otro-secreto'), /invalido/);
  assert.throws(() => tokens.consumir('basura', secreto), /invalido/);
  const vencido = tokens.crear('SELECT 3', secreto, -1000);
  assert.throws(() => tokens.consumir(vencido, secreto), /vencio/);
  assert.ok(carga);
});
