const { test } = require('node:test');
const assert = require('node:assert/strict');
const { programmeValide, creerCao } = require('./cao.cjs');

test('seul un programme de pièce est accepté, jamais une commande', () => {
  assert.equal(
    programmeValide({
      operations: [
        { op: 'esquisse', plan: 'dessus', elements: [] },
        { op: 'extrusion', profondeur: 10 },
      ],
    }),
    true,
  );
  assert.equal(programmeValide({ operations: [] }), false);
  assert.equal(programmeValide({ operations: [{ op: 'commande', commande: 'del *' }] }), false);
  assert.equal(programmeValide('Remove-Item C:'), false);
});

test('refus de la personne : rien n’est construit', async () => {
  const cao = creerCao({ demander: async () => 'non' });
  if (process.platform !== 'win32') return;
  await assert.rejects(
    cao.construire({ programme: { operations: [{ op: 'esquisse', plan: 'face', elements: [] }] } }),
    /refusé/,
  );
});
