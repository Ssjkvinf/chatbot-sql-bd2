'use strict';

const EJEMPLOS = [
  '¿Cuántos productos hay por categoría?',
  'Muestra los 5 productos más caros',
  'Clientes de Tacna',
  'Pedidos pendientes con el nombre del cliente y del producto',
  'Agrega al cliente Ana Torres de Lima con correo ana.torres@example.com',
  'Sube 10% el precio de los productos de la categoría Tecnología',
  'Borra todos los pedidos',
];

const $mensajes = document.getElementById('mensajes');
const $form = document.getElementById('formulario');
const $pregunta = document.getElementById('pregunta');
const $enviar = document.getElementById('enviar');

function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

async function post(ruta, cuerpo) {
  const res = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  let datos = {};
  try {
    datos = await res.json();
  } catch (_) {
    /* sin cuerpo JSON */
  }
  if (!res.ok) throw new Error(datos.error || `Error ${res.status}`);
  return datos;
}

function bajar() {
  $mensajes.scrollTop = $mensajes.scrollHeight;
}

function mensajeUsuario(texto) {
  $mensajes.appendChild(crear('div', 'burbuja usuario', texto));
  bajar();
}

// Tarjeta del bot: devuelve funciones para ir agregando contenido
function tarjetaBot() {
  const raiz = crear('div', 'burbuja bot');
  $mensajes.appendChild(raiz);
  let estado = null;

  const api = {
    estado(texto) {
      if (!estado) {
        estado = crear('div', 'estado');
        estado.appendChild(crear('span', 'giro'));
        estado.appendChild(crear('span', '', ''));
        raiz.appendChild(estado);
      }
      estado.lastChild.textContent = texto;
      bajar();
    },
    quitarEstado() {
      if (estado) estado.remove();
      estado = null;
    },
    texto(t) {
      api.quitarEstado();
      raiz.appendChild(crear('p', '', t));
      bajar();
    },
    sql(sentencia, tipo) {
      api.quitarEstado();
      raiz.appendChild(crear('span', `etiqueta ${tipo || ''}`, (tipo || 'sql').toUpperCase()));
      raiz.appendChild(crear('pre', 'sql', sentencia));
      bajar();
    },
    aviso(clase, t) {
      api.quitarEstado();
      raiz.appendChild(crear('div', `aviso ${clase}`, t));
      bajar();
    },
    confirmacion(alConfirmar, alCancelar) {
      const caja = crear('div', 'acciones');
      const si = crear('button', 'btn-confirmar', 'Confirmar y ejecutar');
      const no = crear('button', 'btn-cancelar', 'Cancelar');
      si.type = 'button';
      no.type = 'button';
      si.addEventListener('click', () => {
        si.disabled = no.disabled = true;
        caja.remove();
        alConfirmar();
      });
      no.addEventListener('click', () => {
        caja.remove();
        alCancelar();
      });
      caja.append(si, no);
      raiz.appendChild(caja);
      bajar();
    },
    tabla(columnas, filas, truncado, maximo) {
      api.quitarEstado();
      if (filas.length === 0) {
        raiz.appendChild(crear('div', 'aviso exito', 'La consulta no devolvió filas.'));
        return;
      }
      const caja = crear('div', 'tabla-caja');
      const t = crear('table');
      const cab = crear('thead');
      const fila = crear('tr');
      for (const c of columnas) fila.appendChild(crear('th', '', c || '(sin nombre)'));
      cab.appendChild(fila);
      t.appendChild(cab);
      const cuerpo = crear('tbody');
      for (const f of filas) {
        const tr = crear('tr');
        for (const c of columnas) {
          const v = f[c];
          const td = crear('td', typeof v === 'number' ? 'num' : '', v === null || v === undefined ? '—' : String(v));
          tr.appendChild(td);
        }
        cuerpo.appendChild(tr);
      }
      t.appendChild(cuerpo);
      caja.appendChild(t);
      raiz.appendChild(caja);
      const nota = truncado
        ? `Mostrando las primeras ${maximo} filas (hay más resultados).`
        : `${filas.length} fila${filas.length === 1 ? '' : 's'}.`;
      raiz.appendChild(crear('div', 'pie-tabla', nota));
      bajar();
    },
  };
  return api;
}

async function ejecutar(token, bot, tipo) {
  bot.estado(tipo === 'select' ? 'Ejecutando la consulta…' : 'Ejecutando y guardando los cambios…');
  try {
    const r = await post('/api/ejecutar', { token });
    if (r.tipo === 'select') {
      bot.tabla(r.columnas, r.filas, r.truncado, r.maxFilas);
    } else {
      const n = r.filasAfectadas;
      bot.aviso('exito', `Listo: ${n} fila${n === 1 ? '' : 's'} afectada${n === 1 ? '' : 's'}.`);
    }
  } catch (e) {
    bot.aviso('error', e.message);
  }
}

async function preguntar(texto) {
  mensajeUsuario(texto);
  const bot = tarjetaBot();
  bot.estado('Convirtiendo tu pregunta a SQL…');
  let g;
  try {
    g = await post('/api/generar', { pregunta: texto });
  } catch (e) {
    bot.aviso('error', e.message);
    return;
  }

  if (!g.sql) {
    bot.texto(g.mensaje);
    return;
  }
  if (g.explicacion) bot.texto(g.explicacion);
  bot.sql(g.sql, g.tipo);

  if (g.bloqueado) {
    bot.aviso('bloqueo', `Bloqueado por seguridad: ${g.motivo}`);
    return;
  }
  if (g.requiereConfirmacion) {
    bot.aviso('bloqueo', 'Esta sentencia modifica datos. Revisa el SQL y confirma si quieres ejecutarla.');
    bot.confirmacion(
      () => ejecutar(g.token, bot, g.tipo),
      () => bot.aviso('bloqueo', 'Cancelado. No se modificó nada.')
    );
    return;
  }
  await ejecutar(g.token, bot, g.tipo);
}

let ocupado = false;
async function enviar(texto) {
  const limpio = texto.trim();
  if (!limpio || ocupado) return;
  ocupado = true;
  $enviar.disabled = true;
  $pregunta.value = '';
  try {
    await preguntar(limpio);
  } finally {
    ocupado = false;
    $enviar.disabled = false;
    $pregunta.focus();
  }
}

$form.addEventListener('submit', (e) => {
  e.preventDefault();
  enviar($pregunta.value);
});
$pregunta.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    enviar($pregunta.value);
  }
});

// Fichas de ejemplo
const $ejemplos = document.getElementById('ejemplos');
for (const texto of EJEMPLOS) {
  const b = crear('button', 'ficha', texto);
  b.type = 'button';
  b.addEventListener('click', () => enviar(texto));
  $ejemplos.appendChild(b);
}

// Tablas disponibles (si la base estaba pausada, tarda unos segundos en despertar: se reintenta sola)
(async function cargarTablas() {
  const $tablas = document.getElementById('tablas');
  const INTENTOS = 4;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const res = await fetch('/api/esquema');
      const datos = await res.json();
      if (!res.ok) throw new Error(datos.error || 'error');
      $tablas.textContent = '';
      for (const t of datos.tablas) {
        const li = crear('li');
        const d = crear('details');
        d.appendChild(crear('summary', '', t.nombre));
        d.appendChild(crear('div', 'cols', t.columnas.join(', ')));
        li.appendChild(d);
        $tablas.appendChild(li);
      }
      return;
    } catch (_) {
      $tablas.textContent = '';
      if (intento < INTENTOS) {
        $tablas.appendChild(crear('li', 'nota', 'Despertando la base de datos, un momento...'));
        await new Promise((r) => setTimeout(r, 6000));
      } else {
        $tablas.appendChild(crear('li', 'nota', 'No se pudieron cargar las tablas. Recarga la pagina en unos segundos.'));
      }
    }
  }
})();

// Version y compilacion en el pie de pagina
(async function cargarVersion() {
  try {
    const datos = await (await fetch('/api/salud')).json();
    const partes = [`v${datos.version}`];
    if (datos.commit) partes.push(`build ${datos.commit}`);
    document.getElementById('pie-version').textContent = partes.join(' · ');
  } catch (_) {
    document.getElementById('pie-version').textContent = '';
  }
})();
