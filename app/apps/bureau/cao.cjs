'use strict';
/**
 * SolidWorks depuis Six en ligne (04/12, demandé : « que ça marche en ligne, dans toutes les applications, sans
 * mettre ma clé d'API sur l'ordinateur »). Le serveur de Six écrit le programme de la pièce (Claude) ; l'app de
 * bureau le construit ici, dans SolidWorks, avec executer-cao.ps1 (copie de ia/outils/cao/executer-cao.ps1), et
 * renvoie les mesures. Aucune clé ni aucun modèle sur l'ordinateur.
 *
 * Accord : la première pièce demande l'accord de la personne (une fois, ou toujours) ; refus = rien n'est lancé.
 * Seul un programme SixCAO (JSON d'opérations) est accepté : jamais de commande libre par ce chemin.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const OPERATIONS = new Set(['esquisse', 'extrusion', 'enlevement', 'revolution']);

/** Le programme reçu est bien un programme SixCAO (et rien d'autre). */
function programmeValide(p) {
  return (
    p &&
    typeof p === 'object' &&
    Array.isArray(p.operations) &&
    p.operations.length > 0 &&
    p.operations.length <= 200 &&
    p.operations.every((o) => o && typeof o === 'object' && OPERATIONS.has(o.op))
  );
}

/** Dossier d'enregistrement : Documents\Six\pieces, ou le sous-dossier « pieces » de l'environnement choisi. */
function dossierPieces(dossier) {
  const base =
    typeof dossier === 'string' && path.isAbsolute(dossier)
      ? dossier
      : path.join(os.homedir(), 'Documents', 'Six');
  const d = path.join(base, 'pieces');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function creerCao({ demander, stockage = '' }) {
  let toujours = false;
  let uneFois = false;
  try {
    toujours = Boolean(stockage && JSON.parse(fs.readFileSync(stockage, 'utf8')).toujours);
  } catch {
    /* pas encore d'accord permanent */
  }

  async function exigerAccord() {
    if (toujours || uneFois) return;
    const r = await demander({
      titre: 'Autoriser Six à construire des pièces dans SolidWorks ?',
      texte:
        'Six ouvre SolidWorks et construit la pièce par code, puis l’enregistre dans vos documents.',
      element: { nom: 'SolidWorks', detail: 'Construction de pièces par code', badge: 'Pièce' },
    });
    if (r === 'toujours') {
      toujours = true;
      try {
        if (stockage) fs.writeFileSync(stockage, JSON.stringify({ toujours: true }));
      } catch {
        /* valable jusqu'à la fermeture */
      }
    } else if (r === 'une-fois') uneFois = true;
    else throw new Error('La personne a refusé que Six construise la pièce dans SolidWorks.');
  }

  /** Construit le programme et renvoie les mesures (ou une erreur lisible). */
  async function construire(c) {
    if (process.platform !== 'win32')
      throw new Error('SolidWorks n’est disponible que sous Windows.');
    if (!programmeValide(c.programme)) throw new Error('Programme de pièce invalide.');
    await exigerAccord();
    // Hors de l'archive : PowerShell ne lit pas un fichier rangé dans app.asar (13/12 : « SolidWorks n'a pas
    // répondu » à chaque pièce, le script n'était jamais lancé).
    const executeur = path
      .join(__dirname, 'executer-cao.ps1')
      .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    const enregistrer = dossierPieces(c.dossier);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'six-cao-'));
    const fichier = path.join(tmp, 'piece.json');
    fs.writeFileSync(
      fichier,
      JSON.stringify({ id: `piece-${Date.now()}`, ...c.programme }),
      'utf8',
    );
    try {
      const sortie = await new Promise((resoudre) => {
        const p = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            executeur,
            '-Entree',
            fichier,
            '-Enregistrer',
            enregistrer,
          ],
          { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
        );
        let texte = '';
        // Le premier lancement de SolidWorks peut prendre plus d'une minute.
        const minuterie = setTimeout(() => {
          p.kill();
          resoudre(null);
        }, 180_000);
        p.stdout.on('data', (d) => (texte += d.toString()));
        p.on('error', () => {
          clearTimeout(minuterie);
          resoudre(null);
        });
        p.on('close', () => {
          clearTimeout(minuterie);
          resoudre(texte);
        });
      });
      const ligne = sortie
        ?.split(/\r?\n/)
        .reverse()
        .find((l) => l.trim().startsWith('{'));
      if (!ligne)
        throw new Error('SolidWorks n’a pas répondu (est-il installé sur cet ordinateur ?).');
      return { ...JSON.parse(ligne), dossier: enregistrer };
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  return {
    construire,
    oublier: () => {
      toujours = false;
      uneFois = false;
      try {
        if (stockage) fs.rmSync(stockage, { force: true });
      } catch {
        /* rien à oublier */
      }
    },
  };
}

module.exports = { creerCao, programmeValide };
