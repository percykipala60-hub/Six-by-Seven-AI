'use strict';

/**
 * Terminal de Six (outil « executer_commande » de l'agent) : Six travaille par le code.
 * - PowerShell ou Python, lancés sur l'ordinateur de la personne, jamais sans son accord ;
 * - accord par programme (git, python, dir…) : refuser, une fois (jusqu'à la fermeture de l'app) ou toujours ;
 * - commandes dangereuses toujours refusées (formatage, suppression récursive d'un disque, registre, arrêt…) ;
 * - délai de 2 minutes, sortie limitée : le résultat repart vers l'agent et s'affiche dans les actions.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DELAI_MS = 120_000;
const SORTIE_MAX = 20_000;

/** Jamais exécutées, même avec accord. */
const INTERDITES = [
  /\bformat(-volume)?\b/i,
  /\bdiskpart\b/i,
  /\bbcdedit\b/i,
  /\bcipher\s+\/w/i,
  /\bshutdown\b|\bstop-computer\b|\brestart-computer\b/i,
  /\breg(\.exe)?\s+(delete|add)\b|\bremove-item\s+[^|;]*hk(lm|cu):/i,
  /\bset-executionpolicy\b/i,
  /\b(rm|del|rd|rmdir|remove-item)\b[^|;]*\s(-r\b|-recurse\b|\/s\b)[^|;]*\s[a-z]:\\?\s*($|[|;])/i,
  /\b(rm|remove-item)\s+-rf?\s+\/(\s|$)/i,
  /\b(iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod)\b[^;]*\|\s*(iex|invoke-expression)\b/i,
  /\b(iex|invoke-expression)\s*\(?\s*(\(?\s*new-object|iwr|irm|invoke-webrequest|invoke-restmethod)/i,
  /\b(net\s+user|net\s+localgroup)\b[^|;]*\s\/add\b/i,
  /\bvssadmin\b[^|;]*delete\b/i,
];

/** Programme principal d'une commande (pour l'accord) : « git status » → « git ». */
function programmeDe(commande, langage) {
  if (langage === 'python') return 'python';
  const sansAppel = String(commande).trim().replace(/^&\s*/, '');
  const premier = sansAppel.split(/[\s|;&]+/)[0] || '';
  return premier
    .replace(/\.exe$/i, '')
    .toLowerCase()
    .slice(0, 60);
}

function interdite(commande) {
  return INTERDITES.some((r) => r.test(commande));
}

function creerCommandes(ctx) {
  let numeroCommande = 0; // numéro de chaque commande diffusée vers le terminal interne
  const toujours = new Set();
  const uneFois = new Set();
  try {
    const d = JSON.parse(fs.readFileSync(ctx.stockage || '', 'utf8'));
    for (const p of Array.isArray(d.programmes) ? d.programmes : [])
      if (typeof p === 'string') toujours.add(p);
  } catch {
    /* pas encore d'accord permanent */
  }
  const garder = () => {
    if (!ctx.stockage) return;
    try {
      fs.writeFileSync(ctx.stockage, JSON.stringify({ programmes: [...toujours] }));
    } catch {
      /* valables jusqu'à la fermeture */
    }
  };

  /**
   * Façon de faire choisie dans l'app (sous la barre de saisie). Seul « Manuel » demande avant chaque commande ;
   * « Plan » n'en lance aucune ; les autres (Automatique, Accepter les modifications, Sans restrictions) lancent les
   * commandes de travail sans demander. Les commandes dangereuses sont refusées avant, quel que soit le mode.
   */
  async function exigerAccord(programme, commande, conduite) {
    if (conduite === 'plan')
      throw new Error(
        'Mode Plan : aucune commande n’est lancée. Présente ton plan ; la personne changera de mode pour l’exécuter.',
      );
    if (conduite !== 'manuel') return;
    // Manuel : l'accord vaut pour cette commande seulement.
    const r = await ctx.demander({
      titre: `Autoriser Six à lancer « ${programme} » ?`,
      texte: 'Six veut exécuter cette commande sur votre ordinateur.',
      element: { nom: programme, detail: commande.slice(0, 600), badge: 'Commande' },
    });
    if (r === 'non') throw new Error(`La personne a refusé que Six lance « ${programme} ».`);
  }

  /** Lance la commande et renvoie { code, sortie, erreurs, duree_ms } (texte coupé si trop long). */
  function lancer(commande, langage, dossier) {
    return new Promise((resoudre) => {
      let fichier = '';
      let exe;
      let args;
      if (langage === 'python') {
        fichier = path.join(os.tmpdir(), `six-${process.pid}-${Date.now()}.py`);
        fs.writeFileSync(fichier, commande, 'utf8');
        exe = process.platform === 'win32' ? 'python' : 'python3';
        args = ['-I', fichier];
      } else if (process.platform === 'win32') {
        exe = 'powershell.exe';
        args = ['-NoProfile', '-NonInteractive', '-Command', commande];
      } else {
        exe = '/bin/sh';
        args = ['-c', commande];
      }
      const debut = Date.now();
      // Onglet « Six » du terminal interne : la commande, puis sa sortie au fil de l'eau, puis son code de fin.
      const idDiffusion = ++numeroCommande;
      const diffuser = (e) => {
        try {
          ctx.diffuser?.({ id: idDiffusion, ...e });
        } catch {
          /* page fermée : la commande continue */
        }
      };
      diffuser({ type: 'debut', commande, langage, dossier: dossier || os.homedir() });
      let sortie = '';
      let erreurs = '';
      let fini = false;
      const enfant = spawn(exe, args, {
        cwd: dossier && fs.existsSync(dossier) ? dossier : os.homedir(),
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      const terminer = (code) => {
        if (fini) return;
        fini = true;
        clearTimeout(minuterie);
        if (fichier) fs.rm(fichier, { force: true }, () => {});
        diffuser({ type: 'fin', code, duree_ms: Date.now() - debut });
        const couper = (t) => (t.length > SORTIE_MAX ? t.slice(0, SORTIE_MAX) + '\n… (coupé)' : t);
        resoudre({
          code,
          sortie: couper(sortie),
          erreurs: couper(erreurs),
          duree_ms: Date.now() - debut,
        });
      };
      const minuterie = setTimeout(() => {
        erreurs += `\nArrêtée après ${DELAI_MS / 1000} s (délai dépassé).`;
        enfant.kill();
        terminer(null);
      }, DELAI_MS);
      enfant.stdout.on('data', (b) => {
        const t = b.toString('utf8');
        if (sortie.length <= SORTIE_MAX) sortie += t;
        diffuser({ type: 'sortie', texte: t });
      });
      enfant.stderr.on('data', (b) => {
        const t = b.toString('utf8');
        if (erreurs.length <= SORTIE_MAX) erreurs += t;
        diffuser({ type: 'sortie', texte: t, erreur: true });
      });
      enfant.on('error', (e) => {
        erreurs += e.message;
        terminer(null);
      });
      enfant.on('close', (code) => terminer(code));
    });
  }

  async function executer(c) {
    const commande = typeof c.commande === 'string' ? c.commande.trim() : '';
    const langage = c.langage === 'python' ? 'python' : 'powershell';
    if (!commande) throw new Error('Commande vide.');
    if (commande.length > 20_000) throw new Error('Commande trop longue.');
    if (interdite(commande))
      throw new Error(
        'Commande refusée : elle pourrait abîmer l’ordinateur (formatage, suppression de disque, registre, arrêt…). Demande à la personne de la lancer elle-même si elle y tient.',
      );
    const programme = programmeDe(commande, langage);
    await exigerAccord(programme, commande, c.conduite);
    return lancer(commande, langage, typeof c.dossier === 'string' ? c.dossier : '');
  }

  /** Rappel à l'ordre (arrêt d'urgence) : tous les accords sont retirés. */
  function oublier() {
    toujours.clear();
    uneFois.clear();
    garder();
  }

  return { executer, oublier, programmes: () => [...toujours] };
}

module.exports = { creerCommandes, programmeDe, interdite };
