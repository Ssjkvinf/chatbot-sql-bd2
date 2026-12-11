'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conReintento, esTransitorio } = require('../src/db');

test('reconoce los errores de una base serverless que se esta despertando', () => {
  assert.equal(esTransitorio({ number: 40613 }), true);
  assert.equal(esTransitorio({ originalError: { number: 40197 } }), true);
  assert.equal(esTransitorio({ code: 'ELOGIN' }), true);
  assert.equal(esTransitorio({ number: 547 }), false); // violacion de clave foranea: no se reintenta
  assert.equal(esTransitorio({ code: 'ETIMEOUT' }), false);
  assert.equal(esTransitorio({ code: 'ETIMEOUT' }, true), true);
});

test('reintenta los errores transitorios y no los demas', async () => {
  let llamadas = 0;
  const r = await conReintento(
    async () => {
      llamadas++;
      if (llamadas < 3) throw Object.assign(new Error('no disponible'), { number: 40613 });
      return 'ok';
    },
    { esperaMs: 1 }
  );
  assert.equal(r, 'ok');
  assert.equal(llamadas, 3);

  let otras = 0;
  await assert.rejects(
    conReintento(async () => { otras++; throw Object.assign(new Error('fk'), { number: 547 }); }, { esperaMs: 1 }),
    /fk/
  );
  assert.equal(otras, 1);
});
