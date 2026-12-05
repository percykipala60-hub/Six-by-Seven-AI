'use strict';
/**
 * Espace de travail local servi par l'app de bureau (adresse six-espace://local/api/sixtouch/espace?…).
 * Le site en ligne ne voit pas le disque de l'ordinateur : c'est l'app de bureau qui lit et écrit, mêmes
 * questions et mêmes réponses que la route /api/sixtouch/espace du serveur local.
 *
 * Sécurité : seuls les dossiers choisis par la personne (sélecteur de dossier) ou autorisés par elle (fenêtre
 * de confirmation, une fois par dossier) sont accessibles ; jamais en dehors (chemins relatifs vérifiés, liens
 * symboliques ignorés, fichiers cachés exclus).
 */
const fs = require('node:fs/promises');
const fss = require('node:fs');
const path = require('node:path');

const FICHIERS_MAX = 500;
const PROFONDEUR_MAX = 4;
const NIVEAU_MAX = 1000;
const LECTURE_MAX = 25 * 1024 * 1024;
const ECRITURE_MAX = 2 * 1024 * 1024;
const RESULTATS = 'resultats';

const TYPES = {
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.mp4': 'video/mp4',
};
const typeDe = (f) => TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream';

/** @param {{ fichierAutorises: string, defaut: string, demander: (dossier: string) => Promise<boolean>, origine: string }} o */
function creerEspaceLocal(o) {
  /** @type {Set<string>} */
  let autorises = new Set();
  try {
    autorises = new Set(JSON.parse(fss.readFileSync(o.fichierAutorises, 'utf8')));
  } catch {
    /* premier lancement */
  }
  const garder = () => {
    try {
      fss.writeFileSync(o.fichierAutorises, JSON.stringify([...autorises]));
    } catch {
      /* sans effet durable */
    }
  };
  const cle = (d) => path.resolve(d).toLowerCase();

  /** Dossier choisi par la personne dans le sélecteur : autorisé d'office. */
  function autoriser(dossier) {
    if (typeof dossier !== 'string' || !path.isAbsolute(dossier)) return;
    autorises.add(cle(dossier));
    garder();
  }

  async function racineDe(d) {
    if (!d) {
      await fs.mkdir(o.defaut, { recursive: true }).catch(() => {});
      return o.defaut;
    }
    if (typeof d !== 'string' || !path.isAbsolute(d)) return null;
    const st = await fs.stat(d).catch(() => null);
    if (!st?.isDirectory()) return null;
    if (!autorises.has(cle(d))) {
      if (!(await o.demander(d))) return null;
      autoriser(d);
    }
    return path.resolve(d);
  }

  function cheminSur(racine, relatif) {
    if (typeof relatif !== 'string' || relatif.length > 1000 || relatif.includes('\0')) return null;
    const abs = path.resolve(racine, relatif);
    const rel = path.relative(racine, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    if (rel.split(path.sep).some((p) => p.startsWith('.'))) return null;
    return abs;
  }

  async function lister(racine) {
    const sortie = [];
    async function parcourir(abs, profondeur) {
      if (sortie.length >= FICHIERS_MAX || profondeur > PROFONDEUR_MAX) return;
      const entrees = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
      for (const e of entrees) {
        if (sortie.length >= FICHIERS_MAX) return;
        if (e.name.startsWith('.') || e.isSymbolicLink() || e.name === 'node_modules') continue;
        const p = path.join(abs, e.name);
        if (e.isDirectory()) await parcourir(p, profondeur + 1);
        else if (e.isFile()) {
          const s = await fs.stat(p).catch(() => null);
          if (s)
            sortie.push({
              chemin: path.relative(racine, p).split(path.sep).join('/'),
              taille: s.size,
              maj: s.mtimeMs,
            });
        }
      }
    }
    await parcourir(racine, 0);
    return sortie;
  }

  async function niveau(racine, relatif) {
    const abs = relatif ? cheminSur(racine, relatif) : racine;
    if (!abs) return null;
    const entrees = await fs.readdir(abs, { withFileTypes: true }).catch(() => null);
    if (!entrees) return null;
    const sortie = [];
    for (const e of entrees) {
      if (sortie.length >= NIVEAU_MAX) break;
      if (e.name.startsWith('.') || e.isSymbolicLink() || (!e.isDirectory() && !e.isFile()))
        continue;
      const p = path.join(abs, e.name);
      const s = await fs.stat(p).catch(() => null);
      if (!s) continue;
      sortie.push({
        nom: e.name,
        chemin: path.relative(racine, p).split(path.sep).join('/'),
        type: e.isDirectory() ? 'dossier' : 'fichier',
        taille: e.isDirectory() ? 0 : s.size,
        maj: s.mtimeMs,
      });
    }
    return sortie.sort((a, b) =>
      a.type !== b.type ? (a.type === 'dossier' ? -1 : 1) : a.nom.localeCompare(b.nom, 'fr'),
    );
  }

  const entetes = () => ({
    'access-control-allow-origin': o.origine,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'cache-control': 'no-store',
  });
  const json = (corps, statut = 200) =>
    new Response(JSON.stringify(corps), {
      status: statut,
      headers: { ...entetes(), 'content-type': 'application/json; charset=utf-8' },
    });
  const erreur = (statut, message) => json({ error: message }, statut);

  /** Répond à une requête six-espace://local/api/sixtouch/espace?… (GET : lire ; POST : enregistrer). */
  async function repondre(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes() });
    const url = new URL(req.url);
    const p = url.searchParams;
    try {
      if (req.method === 'GET') {
        if (p.has('etat')) return json({ local: true, defaut: o.defaut });
        const racine = await racineDe(p.get('d') ?? '');
        if (!racine) return erreur(404, 'Dossier non autorisé ou introuvable sur cet ordinateur.');
        const f = p.get('f');
        if (f) {
          const abs = cheminSur(racine, f);
          const s = abs ? await fs.stat(abs).catch(() => null) : null;
          if (!abs || !s?.isFile() || s.size > LECTURE_MAX)
            return erreur(404, 'Fichier introuvable.');
          return new Response(await fs.readFile(abs), {
            headers: {
              ...entetes(),
              'content-type': typeDe(f),
              'x-content-type-options': 'nosniff',
              'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(path.basename(f))}`,
            },
          });
        }
        if (p.has('niveau')) {
          const entrees = await niveau(racine, p.get('niveau') ?? '');
          return entrees ? json({ dossier: racine, entrees }) : erreur(404, 'Dossier introuvable.');
        }
        if (p.has('versions')) return json({ versions: [] });
        return json({ dossier: racine, fichiers: await lister(racine), versions: {} });
      }
      if (req.method === 'POST') {
        const texte = await req.text();
        if (texte.length > 36_000_000) return erreur(413, 'Fichier trop gros.');
        const b = JSON.parse(texte || '{}');
        const racine = await racineDe(b.dossier ?? '');
        if (!racine) return erreur(404, 'Dossier non autorisé ou introuvable sur cet ordinateur.');
        // Fichier produit par Six en ligne (Word, PDF, texte…) : enregistré à son chemin dans le dossier.
        if (b.action === 'ecrire-fichier') {
          const abs = typeof b.base64 === 'string' ? cheminSur(racine, b.chemin) : null;
          if (!abs) return erreur(400, 'Chemin refusé.');
          await fs.mkdir(path.dirname(abs), { recursive: true });
          await fs.writeFile(abs, Buffer.from(b.base64, 'base64'));
          return json({ chemin: b.chemin });
        }
        if (texte.length > ECRITURE_MAX + 2000) return erreur(413, 'Fichier trop gros.');
        if (typeof b.contenu !== 'string' || !b.contenu.trim())
          return erreur(400, 'Rien à enregistrer.');
        const nom =
          String(b.nom ?? 'resultat.md')
            .replace(/[\\/:*?"<>|\0]/g, '_')
            .replace(/^\.+/, '')
            .slice(0, 120) || 'resultat.md';
        const dossier = path.join(racine, RESULTATS);
        await fs.mkdir(dossier, { recursive: true });
        await fs.writeFile(path.join(dossier, nom), b.contenu, 'utf8');
        return json({ chemin: `${RESULTATS}/${nom}` });
      }
      return erreur(405, 'Méthode non prise en charge.');
    } catch {
      return erreur(500, 'Lecture de l’espace de travail impossible.');
    }
  }

  return { repondre, autoriser, racine: racineDe };
}

module.exports = { creerEspaceLocal };
