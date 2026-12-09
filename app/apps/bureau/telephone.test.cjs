const { test } = require('node:test');
const assert = require('node:assert/strict');
const { creerTelephone, analyserEcran } = require('./telephone.cjs');

const XML = `<?xml version='1.0'?><hierarchy rotation="0">
<node package="com.exemple.mail" class="android.widget.FrameLayout" text="" content-desc="" clickable="false" enabled="true" bounds="[0,0][1080,2400]">
  <node class="android.widget.Button" text="Envoyer" content-desc="" resource-id="com.exemple.mail:id/send" clickable="true" enabled="true" bounds="[100,200][300,400]" />
  <node class="android.widget.EditText" text="Bonjour" content-desc="" clickable="true" enabled="true" bounds="[100,500][900,600]" />
  <node class="android.widget.EditText" text="secret" password="true" clickable="true" enabled="true" bounds="[100,700][900,800]" />
  <node class="android.widget.TextView" text="" content-desc="" clickable="false" enabled="true" bounds="[0,900][10,910]" />
</node></hierarchy>`;

function faux(reponses = {}) {
  const appels = [];
  const executer = async (adb, args) => {
    appels.push(args.join(' '));
    const cle = args.join(' ');
    for (const [motif, rep] of Object.entries(reponses)) if (cle.includes(motif)) return rep;
    if (cle.includes('devices')) return 'List of devices attached\nABC123\tdevice\n';
    if (cle.includes('uiautomator dump')) return XML;
    if (cle.includes('pm list packages com.android.adbkeyboard')) return '';
    return '';
  };
  return { executer, appels };
}

test('analyse de l’écran : éléments numérotés, mot de passe jamais lu', () => {
  const e = analyserEcran(XML);
  assert.equal(e.pkg, 'com.exemple.mail');
  assert.deepEqual(
    e.elements.map((x) => x.texte),
    ['Envoyer', 'Bonjour'],
  );
  assert.equal(e.elements[0].x, 200);
  assert.equal(e.elements[0].y, 300);
  assert.equal(e.elements[0].id, 'send');
});

test('refus sans autorisation : aucun geste envoyé au téléphone', async () => {
  const { executer, appels } = faux();
  const t = creerTelephone({ adb: 'adb', executer, demander: async () => 'non' });
  await assert.rejects(t.piloter({ action: 'lire' }), /refusé/);
  assert.equal(appels.length, 0);
});

test('lire, puis toucher un numéro de l’écran lu', async () => {
  const { executer, appels } = faux();
  const t = creerTelephone({ adb: 'adb', executer, demander: async () => 'oui' });
  const ecran = await t.piloter({ action: 'lire' });
  assert.match(ecran.texte, /1\. \[Button\] Envoyer/);
  await t.piloter({ action: 'toucher', n: 1 });
  assert.ok(appels.some((a) => a === '-s ABC123 shell input tap 200 300'));
});

test('un numéro sans écran lu est refusé ; les numéros expirent après un geste', async () => {
  const { executer } = faux();
  const t = creerTelephone({ adb: 'adb', executer, demander: async () => 'oui' });
  await assert.rejects(t.piloter({ action: 'toucher', n: 1 }), /Lis d'abord/);
  await t.piloter({ action: 'lire' });
  await t.piloter({ action: 'touche', touche: 'home' });
  await assert.rejects(t.piloter({ action: 'toucher', n: 1 }), /Lis d'abord/);
});

test('touche inconnue et adresse non web refusées', async () => {
  const { executer } = faux();
  const t = creerTelephone({ adb: 'adb', executer, demander: async () => 'oui' });
  await assert.rejects(t.piloter({ action: 'touche', touche: 'SHUTDOWN' }), /non autorisée/);
  await assert.rejects(t.piloter({ action: 'ouvrir-adresse', url: 'file:///etc/passwd' }), /http/);
});

test('texte avec accents sans ADBKeyboard : refusé avec explication', async () => {
  const { executer } = faux();
  const t = creerTelephone({ adb: 'adb', executer, demander: async () => 'oui' });
  await assert.rejects(t.piloter({ action: 'taper', texte: 'déjà' }), /ADBKeyboard/);
});

test('sans adb : erreur claire, disponible() faux', async () => {
  const t = creerTelephone({ adb: null, executer: async () => '', demander: async () => 'oui' });
  assert.equal(t.disponible(), false);
  await assert.rejects(t.piloter({ action: 'lire' }), /ADB/);
});
