'use strict';
// Crea el esquema, carga los datos de ejemplo y crea el usuario de la app con permisos minimos.
// Lo ejecuta el workflow "Cargar base de datos" con el usuario administrador (secrets de GitHub).
const fs = require('fs');
const path = require('path');
const sql = require('mssql');

const {
  DB_SERVER,
  DB_NAME = 'chatbotdb',
  DB_ADMIN_USER = 'adminbd2',
  DB_ADMIN_PASSWORD,
  APP_DB_PASSWORD,
  REINICIAR_BD,
} = process.env;

function exigir(nombre, valor) {
  if (!valor) {
    console.error(`Falta la variable de entorno ${nombre}.`);
    process.exit(1);
  }
}
exigir('DB_SERVER', DB_SERVER);
exigir('DB_ADMIN_PASSWORD', DB_ADMIN_PASSWORD);
exigir('APP_DB_PASSWORD', APP_DB_PASSWORD);
if (!/^[A-Za-z0-9]{12,}$/.test(APP_DB_PASSWORD)) {
  console.error('APP_DB_PASSWORD debe tener al menos 12 caracteres alfanumericos.');
  process.exit(1);
}

const carpeta = path.join(__dirname, '..', 'db');
const archivos = [];
if (REINICIAR_BD === 'true') archivos.push('00_reiniciar.sql');
archivos.push('01_esquema.sql', '02_datos.sql', '03_usuario_app.sql');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function conectar() {
  let ultimo;
  for (let intento = 1; intento <= 5; intento++) {
    try {
      const pool = new sql.ConnectionPool({
        server: DB_SERVER,
        database: DB_NAME,
        user: DB_ADMIN_USER,
        password: DB_ADMIN_PASSWORD,
        options: { encrypt: true },
        connectionTimeout: 90000,
        requestTimeout: 60000,
      });
      await pool.connect();
      return pool;
    } catch (e) {
      ultimo = e;
      console.log(`Intento ${intento}/5: la base aun no responde (${e.code || e.message}). Esperando...`);
      await esperar(15000);
    }
  }
  throw ultimo;
}

(async () => {
  const pool = await conectar();
  console.log('Conectado a la base de datos.');
  for (const archivo of archivos) {
    const texto = fs
      .readFileSync(path.join(carpeta, archivo), 'utf8')
      .replace(/\$\(APP_DB_PASSWORD\)/g, APP_DB_PASSWORD);
    const lotes = texto.split(/^\s*GO\s*$/im).map((l) => l.trim()).filter(Boolean);
    for (const lote of lotes) await pool.request().batch(lote);
    console.log(`OK  ${archivo} (${lotes.length} lotes)`);
  }
  // Comprueba con los ojos del usuario de la app: debe ver las tablas y poder leer, pero no alterar.
  const v = await pool.request().query(`
    EXECUTE AS USER = 'chatbot_app';
    SELECT (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'tienda') AS tablas_visibles,
           HAS_PERMS_BY_NAME('tienda.productos', 'OBJECT', 'SELECT') AS puede_select,
           HAS_PERMS_BY_NAME('tienda.productos', 'OBJECT', 'UPDATE') AS puede_update,
           HAS_PERMS_BY_NAME('tienda.productos', 'OBJECT', 'ALTER') AS puede_alter;
    REVERT;`);
  const vis = v.recordset[0];
  console.log('Vista del usuario chatbot_app:', JSON.stringify(vis));
  if (!vis || vis.tablas_visibles < 4 || vis.puede_select !== 1 || vis.puede_update !== 1 || vis.puede_alter === 1) {
    throw new Error('Los permisos de chatbot_app no son los esperados (ver linea anterior)');
  }

  const r = await pool.request().query(`
    SELECT 'categorias' AS tabla, COUNT(*) AS filas FROM tienda.categorias UNION ALL
    SELECT 'productos', COUNT(*) FROM tienda.productos UNION ALL
    SELECT 'clientes', COUNT(*) FROM tienda.clientes UNION ALL
    SELECT 'pedidos', COUNT(*) FROM tienda.pedidos`);
  console.table(r.recordset);
  await pool.close();
})().catch((e) => {
  console.error('Fallo la carga de la base de datos:', e.code || '', e.message);
  process.exit(1);
});
