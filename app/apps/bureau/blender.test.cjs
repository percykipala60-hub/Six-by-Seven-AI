const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { creerBlender, fichierBlend } = require('./blender.cjs');

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'six-blender-test-'));
const blend = path.join(dossier, 'scene.blend');
fs.writeFileSync(blend, 'x');

test('fichier .blend : chemin absolu, extension et existence exigés', () => {
  assert.equal(fichierBlend(blend), blend);
  assert.throws(() => fichierBlend('scene.blend'), /absolu/);
  assert.throws(() => fichierBlend(path.join(dossier, 'autre.exe')), /\.blend/);
  assert.throws(() => fichierBlend(path.join(dossier, 'absent.blend')), /introuvable/);
});

test('sans Blender installé : disponible() faux et erreur claire', async () => {
  const b = creerBlender({ blender: null, demander: async () => 'oui' });
  assert.equal(b.disponible(), false);
  await assert.rejects(b.ouvrir(blend), /pas installé/);
});

test('ouvrir un .blend lance Blender sur ce fichier', async () => {
  const lances = [];
  const b = creerBlender({
    blender: 'blender.exe',
    lancer: (exe, args) => lances.push([exe, args]),
  });
  await b.ouvrir(blend);
  assert.deepEqual(lances, [['blender.exe', [blend]]]);
});

test('script Python : accord exigé, sinon rien n’est exécuté', async () => {
  let execute = false;
  const b = creerBlender({
    blender: 'blender.exe',
    demander: async () => 'non',
    executer: async () => {
      execute = true;
      return '';
    },
  });
  await assert.rejects(b.executerScript({ script: 'print(1)' }), /refusée/);
  assert.equal(execute, false);
});

test('script Python : lancé en mode sans fenêtre, sortie renvoyée, dossier temporaire effacé', async () => {
  let args = null;
  const b = creerBlender({
    blender: 'blender.exe',
    demander: async () => 'oui',
    executer: async (exe, a) => {
      args = a;
      return 'Scène créée\n';
    },
  });
  const r = await b.executerScript({ script: 'import bpy\nprint("Scène créée")', fichier: blend });
  assert.equal(r.sortie, 'Scène créée\n');
  assert.equal(args[0], '-b');
  assert.equal(args[1], blend);
  assert.equal(args[2], '--python');
  assert.equal(fs.existsSync(path.dirname(args[3])), false);
});

test('script trop long refusé', async () => {
  const b = creerBlender({
    blender: 'blender.exe',
    demander: async () => 'oui',
    executer: async () => '',
  });
  await assert.rejects(b.executerScript({ script: 'a'.repeat(30_000) }), /trop long/);
});
