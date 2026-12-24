'use strict';
/**
 * Hôte du moteur d'agent de Six pour Windows (windows/Six.Windows/AgentLocal.cs).
 *
 * Fait tourner le même agent.cjs que l'app Electron (le corps sur l'ordinateur, le cerveau en ligne par le serveur de
 * Six). Ce que l'app Electron lui donnait (jeton du compte, accords, contrôle de l'ordinateur) vient ici de l'app
 * Windows, par des lignes JSON sur l'entrée et la sortie standard :
 *   app → hôte : { t: 'disponible', n } | { t: 'lancer', demande } | { t: 'arreter', id } | { t: 'reponse', n, valeur }
 *   hôte → app : { t: 'appel', n, quoi: 'jeton' | 'accord' | 'ordinateur', donnees } | { t: 'reponse', n, valeur }
 *                | { t: 'evenement', id, evenement } | { t: 'terminal', e }
 * La sortie standard ne porte que ces lignes (les journaux vont sur la sortie d'erreur).
 */
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

console.log = console.error;
console.info = console.error;

const { creerAgent, lireReglageScripts } = require(
  process.env.SIX_AGENT_CJS || path.join(__dirname, 'agent.cjs'),
);

const ecrire = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
let suivant = 0;
const attentes = new Map();
const appeler = (quoi, donnees) =>
  new Promise((resoudre) => {
    const n = ++suivant;
    attentes.set(n, resoudre);
    ecrire({ t: 'appel', n, quoi, donnees });
  });

/** Choix « Scripts de Six » (HKCU\Software\Six), lu comme dans main.cjs. */
function reglageScripts() {
  const parDefaut = {
    garder: true,
    dossier: path.join(
      process.env.SIX_DOCUMENTS || path.join(os.homedir(), 'Documents'),
      'Six',
      'Scripts de Six',
    ),
  };
  try {
    const sortie = require('node:child_process').execFileSync(
      'cmd.exe',
      ['/d', '/s', '/c', 'chcp 65001 >nul & reg query HKCU\\Software\\Six'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000 },
    );
    return lireReglageScripts(sortie, parDefaut);
  } catch {
    return parDefaut;
  }
}

const agent = creerAgent({
  origine: process.env.SIX_ORIGINE || 'https://six.local',
  relais: process.env.SIX_RELAIS || '',
  reglageScripts,
  jeton: () => appeler('jeton').then((j) => (typeof j === 'string' ? j : '')),
  demanderAccord: (d) =>
    appeler('accord', d).then((c) => (c === 'toujours' || c === 'une-fois' ? c : 'non')),
  envoyer: (id, evenement) => ecrire({ t: 'evenement', id, evenement }),
  dossierConfig: process.env.SIX_CONFIG_AGENT || path.join(os.tmpdir(), 'six-moteur-agent'),
  // Refus ou erreur de l'app : levée comme une erreur (l'outil la rend lisible à l'agent), comme dans Electron.
  ordinateur: (args, id) =>
    appeler('ordinateur', { args, id }).then((r) => {
      if (r && typeof r === 'object' && typeof r.__erreur === 'string') throw new Error(r.__erreur);
      return r;
    }),
  terminal: (e) => ecrire({ t: 'terminal', e }),
});

readline.createInterface({ input: process.stdin }).on('line', async (ligne) => {
  let m;
  try {
    m = JSON.parse(ligne);
  } catch {
    return;
  }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'reponse') {
    const r = attentes.get(m.n);
    attentes.delete(m.n);
    r?.(m.valeur);
  } else if (m.t === 'disponible') {
    ecrire({ t: 'reponse', n: m.n, valeur: await agent.disponible().catch(() => false) });
  } else if (m.t === 'lancer' && m.demande && typeof m.demande === 'object') {
    const id = String(m.demande.id ?? '');
    agent.lancer(m.demande).catch((e) =>
      ecrire({
        t: 'evenement',
        id,
        evenement: { type: 'erreur', error: e instanceof Error ? e.message : String(e) },
      }),
    );
  } else if (m.t === 'arreter') {
    agent.arreter(String(m.id));
  }
});

// L'app s'arrête (ou plante) : l'entrée se ferme, tout s'arrête.
process.stdin.on('end', () => {
  agent.fermer();
  process.exit(0);
});
