'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { creerSiteAJour, doitRecharger } = require('./site-a-jour.cjs');

test('doitRecharger : seulement deux versions connues et différentes, rien en cours', () => {
  const base = { page: 'a', enLigne: 'b', occupe: false, calme: true };
  assert.strictEqual(doitRecharger(base), true);
  assert.strictEqual(doitRecharger({ ...base, enLigne: 'a' }), false);
  assert.strictEqual(doitRecharger({ ...base, page: null }), false);
  assert.strictEqual(doitRecharger({ ...base, enLigne: null }), false);
  assert.strictEqual(doitRecharger({ ...base, occupe: true }), false);
  assert.strictEqual(doitRecharger({ ...base, calme: false }), false);
});

test('site à jour : recharge au retour après une mise en ligne, pas pendant une tâche, pas trop souvent', async () => {
  let enLigne = 'v1';
  let t = 0;
  const chercher = async () => ({ ok: true, json: async () => ({ commit: enLigne }) });
  const s = creerSiteAJour({
    origine: 'https://x',
    chercher,
    intervalle: 1000,
    maintenant: () => t,
  });
  await s.pageChargee();
  let recharges = 0;
  const retour = (occupe = false, calme = true) =>
    s.auRetour({ occupe: () => occupe, calme: async () => calme, recharger: () => recharges++ });
  t = 5000;
  assert.strictEqual(await retour(), false); // rien de nouveau
  enLigne = 'v2';
  t = 5500;
  assert.strictEqual(await retour(), false); // trop tôt après la dernière vérification
  t = 7000;
  assert.strictEqual(await retour(true), false); // une tâche tourne
  t = 9000;
  assert.strictEqual(await retour(false, false), false); // quelque chose est écrit
  t = 11000;
  assert.strictEqual(await retour(), true);
  assert.strictEqual(recharges, 1);
});

test('site à jour : hors ligne, rien ne se recharge', async () => {
  const s = creerSiteAJour({
    origine: 'https://x',
    chercher: async () => {
      throw new Error('réseau');
    },
    intervalle: 0,
  });
  await s.pageChargee();
  assert.strictEqual(
    await s.auRetour({
      occupe: () => false,
      calme: async () => true,
      recharger: () => assert.fail(),
    }),
    false,
  );
});
