'use strict';
/**
 * Connexion de Six à Blender (app de bureau) : Six ouvre un fichier .blend, et peut exécuter un script Python dans
 * Blender en mode sans fenêtre (blender -b), pour créer ou modifier une scène et la rendre.
 *
 * Sécurité : un script Python est du code qui tourne sur l'ordinateur ; chaque exécution demande l'accord de la
 * personne (ctx.demander), comme pour les commandes du terminal. Seuls les fichiers .blend existants sont ouverts,
 * et jamais d'autre programme que Blender.
 */
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT_MAX = 20_000;
const TEMPS_SCRIPT = 180_000;
const SORTIE_MAX = 4000;

/** Dossiers où Blender s'installe d'habitude (le plus récent d'abord). */
function candidats(env = process.env) {
  const out = [];
  if (env.SIX_BLENDER) out.push(env.SIX_BLENDER);
  if (process.platform === 'win32') {
    for (const base of [env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean)) {
      const racine = path.join(base, 'Blender Foundation');
      if (fs.existsSync(racine)) {
        const versions = fs
          .readdirSync(racine)
          .filter((d) => /^Blender/i.test(d))
          .sort()
          .reverse();
        for (const v of versions) out.push(path.join(racine, v, 'blender.exe'));
      }
    }
  } else if (process.platform === 'darwin') {
    out.push('/Applications/Blender.app/Contents/MacOS/Blender');
  } else {
    out.push('/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender');
  }
  return out;
}

/** Chemin de l'exécutable Blender, ou null s'il n'est pas installé. */
function trouverBlender(env = process.env) {
  return candidats(env).find((p) => p && fs.existsSync(p)) || null;
}

/** Adresse de fichier .blend existante, ou une erreur lisible. */
function fichierBlend(chemin) {
  const p = String(chemin ?? '');
  if (!path.isAbsolute(p)) throw new Error('Chemin absolu du fichier .blend requis.');
  if (path.extname(p).toLowerCase() !== '.blend')
    throw new Error('Seuls les fichiers .blend sont ouverts.');
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) throw new Error('Fichier .blend introuvable.');
  return p;
}

/**
 * @param {{
 *   blender?: string | null,
 *   demander?: (d: { titre: string, texte: string, garanties?: boolean }) => Promise<boolean | string>,
 *   lancer?: (exe: string, args: string[]) => void,
 *   executer?: (exe: string, args: string[], opts: object) => Promise<string>,
 *   dossierTemp?: string,
 * }} [options]
 */
function creerBlender(options = {}) {
  const blender = options.blender === undefined ? trouverBlender() : options.blender;
  const dossierTemp = options.dossierTemp || os.tmpdir();
  const lancer =
    options.lancer ||
    ((exe, args) => spawn(exe, args, { detached: true, stdio: 'ignore' }).unref());
  const executer =
    options.executer ||
    ((exe, args, opts) =>
      new Promise((resoudre, rejeter) => {
        execFile(
          exe,
          args,
          { ...opts, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
          (erreur, sortie, stderr) => {
            if (erreur)
              rejeter(
                new Error(
                  String(stderr || erreur.message)
                    .trim()
                    .slice(-SORTIE_MAX),
                ),
              );
            else resoudre(String(sortie || '') + String(stderr || ''));
          },
        );
      }));

  function exigerBlender() {
    if (!blender) throw new Error("Blender n'est pas installé sur cet ordinateur (blender.org).");
  }

  return {
    disponible: () => Boolean(blender),

    /** Ouvre un fichier .blend dans l'interface de Blender (la personne voit la scène). */
    async ouvrir(chemin) {
      exigerBlender();
      const fichier = fichierBlend(chemin);
      lancer(blender, [fichier]);
      return { ouvert: fichier };
    },

    /**
     * Exécute un script Python dans Blender sans fenêtre ; renvoie la sortie (print) et les erreurs.
     * Le fichier .blend, s'il est donné, est ouvert avant le script ; les modifications ne sont pas enregistrées
     * sauf si le script appelle bpy.ops.wm.save_mainfile() lui-même.
     */
    async executerScript({ script, fichier }) {
      exigerBlender();
      const code = String(script ?? '');
      if (!code.trim()) throw new Error('Script vide.');
      if (code.length > SCRIPT_MAX)
        throw new Error(`Script trop long (${SCRIPT_MAX} caractères au plus).`);
      const accord = options.demander
        ? await options.demander({
            titre: 'Six veut exécuter un script dans Blender',
            texte:
              "Le script Python tourne sur votre ordinateur, dans Blender, sans fenêtre. Vérifiez-le avant d'accepter.",
            garanties: true,
          })
        : false;
      if (accord !== true && accord !== 'oui')
        throw new Error('Exécution du script refusée par la personne.');

      const dossier = fs.mkdtempSync(path.join(dossierTemp, 'six-blender-'));
      const fichierScript = path.join(dossier, 'script.py');
      fs.writeFileSync(fichierScript, code, 'utf8');
      try {
        const args = ['-b'];
        if (fichier) args.push(fichierBlend(fichier));
        args.push('--python', fichierScript);
        const sortie = await executer(blender, args, { timeout: TEMPS_SCRIPT, cwd: dossier });
        return { sortie: sortie.slice(-SORTIE_MAX) };
      } finally {
        fs.rmSync(dossier, { recursive: true, force: true });
      }
    },
  };
}

module.exports = { creerBlender, trouverBlender, fichierBlend, SCRIPT_MAX };
