'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  creerMiseAJour,
  lireManifeste,
  lireManifesteCode,
  comparerVersions,
} = require('./mise-a-jour.cjs');

function manifeste(version, fichier, contenu) {
  const sha512 = createHash('sha512').update(contenu).digest('base64');
  return `version: ${version}\nfiles:\n  - url: ${fichier}\n    sha512: ${sha512}\n    size: ${contenu.length}\npath: ${fichier}\nsha512: ${sha512}\nreleaseDate: '2026-12-09T18:00:00.000Z'\n`;
}

function preparer(version = '0.1.2', contenu = Buffer.from('installateur de test')) {
  const source = mkdtempSync(path.join(os.tmpdir(), 'six-maj-src-'));
  const donnees = mkdtempSync(path.join(os.tmpdir(), 'six-maj-donnees-'));
  test.after(() => {
    rmSync(source, { recursive: true, force: true });
    rmSync(donnees, { recursive: true, force: true });
  });
  writeFileSync(path.join(source, `Six-Setup-${version}.exe`), contenu);
  writeFileSync(
    path.join(source, 'latest.yml'),
    manifeste(version, `Six-Setup-${version}.exe`, contenu),
  );
  return { source, donnees };
}

test('lireManifeste : lit version, fichier, empreinte et taille ; refuse un chemin', () => {
  const m = lireManifeste(manifeste('1.2.3', 'Six-Setup-1.2.3.exe', Buffer.from('x')));
  assert.equal(m.version, '1.2.3');
  assert.equal(m.fichier, 'Six-Setup-1.2.3.exe');
  assert.equal(m.taille, 1);
  assert.equal(lireManifeste(manifeste('1.2.3', '../autre.exe', Buffer.from('x'))), null);
  assert.equal(lireManifeste('version: 1.2.3\n'), null);
});

test('comparerVersions', () => {
  assert.ok(comparerVersions('0.1.10', '0.1.9') > 0);
  assert.ok(comparerVersions('0.1.0', '0.2.0') < 0);
  assert.equal(comparerVersions('1.0.0', '1.0.0'), 0);
});

test('version plus récente : proposée sans être téléchargée', async () => {
  const { source, donnees } = preparer();
  const etats = [];
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: (e) => etats.push(e),
  });
  const e = await maj.verifier();
  assert.equal(e.etat, 'disponible');
  assert.equal(e.version, '0.1.2');
  assert.equal(existsSync(path.join(donnees, 'mises-a-jour', 'Six-Setup-0.1.2.exe')), false);
  assert.equal(maj.pret(), null);
});

test('même version : rien à proposer', async () => {
  const { source, donnees } = preparer('0.1.1');
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: () => {},
  });
  assert.equal((await maj.verifier()).etat, 'aucune');
});

test('clic : téléchargement vérifié, puis prête à installer', async () => {
  const { source, donnees } = preparer();
  const etats = [];
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: (e) => etats.push(e.etat),
  });
  await maj.verifier();
  const e = await maj.telecharger();
  assert.equal(e.etat, 'prete');
  assert.ok(etats.includes('telechargement'));
  assert.equal(maj.pret().type, 'installateur');
  assert.equal(readFileSync(maj.pret().fichier, 'utf8'), 'installateur de test');
});

test('empreinte différente : erreur, rien de prêt', async () => {
  const { source, donnees } = preparer();
  writeFileSync(path.join(source, 'Six-Setup-0.1.2.exe'), 'fichier modifié');
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: () => {},
  });
  await maj.verifier();
  assert.equal((await maj.telecharger()).etat, 'erreur');
  assert.equal(maj.pret(), null);
});

test('3 jours sans clic : téléchargement automatique', async () => {
  const { source, donnees } = preparer();
  let horloge = Date.UTC(2026, 11, 9);
  const options = {
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: () => {},
    maintenant: () => horloge,
  };
  assert.equal((await creerMiseAJour(options).verifier()).etat, 'disponible');
  horloge += 2 * 24 * 3600_000; // 2 jours : toujours proposée seulement (nouveau démarrage)
  assert.equal((await creerMiseAJour(options).verifier()).etat, 'disponible');
  horloge += 24 * 3600_000; // 3 jours
  const maj = creerMiseAJour(options);
  assert.equal((await maj.verifier()).etat, 'prete');
  assert.ok(maj.pret());
});

test('démarrage : les installateurs laissés par un démarrage précédent sont retirés', () => {
  const { source, donnees } = preparer();
  const dossier = path.join(donnees, 'mises-a-jour');
  require('node:fs').mkdirSync(dossier, { recursive: true });
  writeFileSync(path.join(dossier, 'Six-Setup-0.1.1.exe'), 'ancien');
  writeFileSync(path.join(dossier, 'proposee.json'), '{}');
  creerMiseAJour({
    versionActuelle: '0.1.2',
    dossierDonnees: donnees,
    source: () => source,
    surEtat: () => {},
  });
  assert.equal(existsSync(path.join(dossier, 'Six-Setup-0.1.1.exe')), false);
  assert.equal(existsSync(path.join(dossier, 'proposee.json')), true);
});

// ---------- Mises à jour du code seul (GitHub) ----------
const SOCLE = { electron: '45.3.4', sdk: '0.3.336' };

function preparerCode(version = '0.1.2', socle = SOCLE, contenu = Buffer.from('code de test')) {
  const source = mkdtempSync(path.join(os.tmpdir(), 'six-maj-code-'));
  test.after(() => rmSync(source, { recursive: true, force: true }));
  const fichier = `six-code-${version}.zip`;
  writeFileSync(path.join(source, fichier), contenu);
  writeFileSync(
    path.join(source, 'derniere.json'),
    JSON.stringify({
      version,
      fichier,
      sha512: createHash('sha512').update(contenu).digest('base64'),
      taille: contenu.length,
      socle,
    }),
  );
  return source;
}

test('lireManifesteCode : refuse un chemin, une version ou un socle invalides', () => {
  const bon = { version: '1.0.0', fichier: 'six-code-1.0.0.zip', sha512: 'x', socle: SOCLE };
  assert.equal(lireManifesteCode(JSON.stringify(bon)).fichier, 'six-code-1.0.0.zip');
  assert.equal(lireManifesteCode(JSON.stringify({ ...bon, fichier: '../a.zip' })), null);
  assert.equal(lireManifesteCode(JSON.stringify({ ...bon, fichier: 'a.exe' })), null);
  assert.equal(lireManifesteCode(JSON.stringify({ ...bon, version: '1.0' })), null);
  assert.equal(lireManifesteCode(JSON.stringify({ ...bon, socle: undefined })), null);
  assert.equal(lireManifesteCode('pas du json'), null);
  assert.equal(
    lireManifesteCode(JSON.stringify({ ...bon, installateur: 'http://a/' })).installateur,
    null,
  );
});

test('code seul : même socle, il est préféré à l’installateur et se télécharge vérifié', async () => {
  const { source, donnees } = preparer('0.1.2');
  const sourceCode = preparerCode('0.1.2');
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    sourceCode: () => sourceCode,
    socle: SOCLE,
    surEtat: () => {},
  });
  const e = await maj.verifier();
  assert.equal(e.etat, 'disponible');
  assert.equal(e.type, 'code');
  assert.equal((await maj.telecharger()).etat, 'prete');
  assert.equal(maj.pret().type, 'code');
  assert.equal(readFileSync(maj.pret().fichier, 'utf8'), 'code de test');
});

test('socle différent (nouveau SDK) : l’installateur complet est proposé', async () => {
  const { source, donnees } = preparer('0.1.2');
  const sourceCode = preparerCode('0.1.2', { ...SOCLE, sdk: '0.4.0' });
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    sourceCode: () => sourceCode,
    socle: SOCLE,
    surEtat: () => {},
  });
  const e = await maj.verifier();
  assert.equal(e.etat, 'disponible');
  assert.equal(e.type, 'installateur');
});

test('socle différent sans installateur : rien à proposer', async () => {
  const donnees = mkdtempSync(path.join(os.tmpdir(), 'six-maj-donnees-'));
  test.after(() => rmSync(donnees, { recursive: true, force: true }));
  const sourceCode = preparerCode('0.1.2', { ...SOCLE, electron: '46.0.0' });
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => null,
    sourceCode: () => sourceCode,
    socle: SOCLE,
    surEtat: () => {},
  });
  assert.equal((await maj.verifier()).etat, 'aucune');
});

test('dossier de Six non modifiable (installé pour tous) : installateur complet', async () => {
  const { source, donnees } = preparer('0.1.2');
  const sourceCode = preparerCode('0.1.2');
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => source,
    sourceCode: () => sourceCode,
    socle: SOCLE,
    codePossible: () => false,
    surEtat: () => {},
  });
  assert.equal((await maj.verifier()).type, 'installateur');
});

test('code : empreinte différente, rien de prêt', async () => {
  const donnees = mkdtempSync(path.join(os.tmpdir(), 'six-maj-donnees-'));
  test.after(() => rmSync(donnees, { recursive: true, force: true }));
  const sourceCode = preparerCode('0.1.2');
  writeFileSync(path.join(sourceCode, 'six-code-0.1.2.zip'), 'modifié');
  const maj = creerMiseAJour({
    versionActuelle: '0.1.1',
    dossierDonnees: donnees,
    source: () => null,
    sourceCode: () => sourceCode,
    socle: SOCLE,
    surEtat: () => {},
  });
  await maj.verifier();
  assert.equal((await maj.telecharger()).etat, 'erreur');
  assert.equal(maj.pret(), null);
});
