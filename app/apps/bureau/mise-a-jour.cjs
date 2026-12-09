'use strict';
/**
 * Mises à jour de l'app de bureau (le .exe), à la demande de la personne :
 * - Six regarde de lui-même s'il existe une version plus récente (fichier latest.yml de la source), sans rien
 *   télécharger ;
 * - si oui, un bouton apparaît dans le volet gauche de Six ; un clic télécharge l'installateur (vérifié par son
 *   empreinte sha512). Sans clic pendant 3 jours, Six la télécharge tout seul ;
 * - une fois téléchargé, le bouton devient « Redémarrer » : l'installateur se lance en silence par-dessus la version
 *   installée (comptes, réglages et discussions gardés), puis Six se rouvre.
 *
 * Source : un dossier de l'ordinateur pour le moment (dist/ du projet, où construire-exe.mjs dépose l'installateur
 * et latest.yml), plus tard une adresse en ligne (https://…/latest.yml). Elle se choisit par SIX_MAJ_SOURCE ou le
 * fichier six-mise-a-jour.json du dossier de données ({ "source": "…" }).
 */
const { createHash } = require('node:crypto');
const {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

/** Lit les champs utiles de latest.yml (format d'electron-builder) : version, fichier, empreinte, taille. */
function lireManifeste(texte) {
  const champ = (nom) => {
    const m = new RegExp(`^${nom}:\\s*['"]?([^'"\\r\\n]+?)['"]?\\s*$`, 'm').exec(texte);
    return m ? m[1] : null;
  };
  const version = champ('version');
  const fichier = champ('path');
  const sha512 = champ('sha512');
  const taille = Number(/^\s+size:\s*(\d+)\s*$/m.exec(texte)?.[1] ?? 0) || null;
  if (!version || !fichier || !sha512) return null;
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  // Un nom de fichier seul : jamais de chemin qui sortirait du dossier de la source.
  if (fichier !== path.basename(fichier) || !/\.exe$/i.test(fichier)) return null;
  return { version, fichier, sha512, taille };
}

/** Compare deux versions « a.b.c » : > 0 si a est plus récente. */
function comparerVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

const estUrl = (source) => /^https?:\/\//i.test(source);

function joindre(source, nom) {
  return estUrl(source)
    ? new URL(nom, source.endsWith('/') ? source : `${source}/`).href
    : path.join(source, nom);
}

/**
 * @param {{ versionActuelle: string, dossierDonnees: string, source: () => string | null,
 *           surEtat: (etat: object) => void }} options
 */
const DELAI_AUTOMATIQUE = 3 * 24 * 3600_000; // 3 jours sans téléchargement à la main

function creerMiseAJour({
  versionActuelle,
  dossierDonnees,
  source,
  surEtat,
  maintenant = Date.now,
}) {
  /** aucune | disponible | telechargement | prete | erreur */
  let etat = { etat: 'aucune', versionActuelle };
  let manifeste = null;
  let fichierPret = null;
  let enCours = null;

  // Installateurs d'un démarrage précédent (déjà installés ou abandonnés) : retirés, chacun pèse plus de 200 Mo.
  try {
    const dossier = path.join(dossierDonnees, 'mises-a-jour');
    for (const f of readdirSync(dossier))
      if (/\.exe(\.partiel)?$/i.test(f)) rmSync(path.join(dossier, f), { force: true });
  } catch {
    /* pas encore de dossier */
  }

  const publier = (e) => {
    etat = { versionActuelle, ...e };
    surEtat(etat);
  };

  // Depuis quand une version est proposée (gardé entre deux démarrages) : après 3 jours, téléchargement automatique.
  const fichierVue = path.join(dossierDonnees, 'mises-a-jour', 'proposee.json');
  function proposeeDepuis(version) {
    try {
      const v = JSON.parse(readFileSync(fichierVue, 'utf8'));
      if (v.version === version && Number.isFinite(v.depuis)) return v.depuis;
    } catch {
      /* première fois que cette version est proposée */
    }
    const depuis = maintenant();
    try {
      mkdirSync(path.dirname(fichierVue), { recursive: true });
      writeFileSync(fichierVue, JSON.stringify({ version, depuis }));
    } catch {
      /* sans fichier : le délai repart au prochain démarrage */
    }
    return depuis;
  }

  async function lireTexte(src) {
    const lien = joindre(src, 'latest.yml');
    if (estUrl(src)) {
      const r = await fetch(lien, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`latest.yml : ${r.status}`);
      return r.text();
    }
    return fsp.readFile(lien, 'utf8');
  }

  /** Regarde s'il existe une version plus récente ; ne télécharge rien. */
  async function verifier() {
    if (etat.etat === 'telechargement' || etat.etat === 'prete') return etat;
    const src = source();
    if (!src) return etat;
    try {
      const m = lireManifeste(await lireTexte(src));
      if (m && comparerVersions(m.version, versionActuelle) > 0) {
        manifeste = { ...m, source: src };
        publier({ etat: 'disponible', version: m.version, taille: m.taille });
        if (maintenant() - proposeeDepuis(m.version) >= DELAI_AUTOMATIQUE) await telecharger();
      } else if (etat.etat !== 'aucune') {
        manifeste = null;
        publier({ etat: 'aucune' });
      }
    } catch {
      // Source absente (dossier vide, hors ligne) : rien à proposer, sans message.
    }
    return etat;
  }

  async function empreinte(fichier) {
    const h = createHash('sha512');
    await new Promise((ok, ko) => {
      createReadStream(fichier)
        .on('data', (d) => h.update(d))
        .on('end', ok)
        .on('error', ko);
    });
    return h.digest('base64');
  }

  /** Télécharge (ou copie) l'installateur, avec la progression ; vérifie son empreinte. */
  function telecharger() {
    if (!manifeste) return Promise.resolve(etat);
    if (enCours) return enCours;
    const m = manifeste;
    enCours = (async () => {
      const dossier = path.join(dossierDonnees, 'mises-a-jour');
      mkdirSync(dossier, { recursive: true });
      const cible = path.join(dossier, m.fichier);
      const temporaire = `${cible}.partiel`;
      publier({ etat: 'telechargement', version: m.version, progres: 0 });
      try {
        const lien = joindre(m.source, m.fichier);
        let entree;
        let total = m.taille || 0;
        if (estUrl(m.source)) {
          const r = await fetch(lien, { cache: 'no-store' });
          if (!r.ok || !r.body) throw new Error(`installateur : ${r.status}`);
          total = Number(r.headers.get('content-length')) || total;
          const { Readable } = require('node:stream');
          entree = Readable.fromWeb(r.body);
        } else {
          total = statSync(lien).size;
          entree = createReadStream(lien);
        }
        let recu = 0;
        let dernier = -1;
        await new Promise((ok, ko) => {
          const sortie = createWriteStream(temporaire);
          entree.on('data', (d) => {
            recu += d.length;
            const p = total ? Math.min(99, Math.floor((recu / total) * 100)) : 0;
            if (p !== dernier) {
              dernier = p;
              publier({ etat: 'telechargement', version: m.version, progres: p });
            }
          });
          entree.on('error', ko);
          sortie.on('error', ko);
          sortie.on('finish', ok);
          entree.pipe(sortie);
        });
        if ((await empreinte(temporaire)) !== m.sha512) throw new Error('empreinte différente');
        await fsp.rm(cible, { force: true });
        await fsp.rename(temporaire, cible);
        fichierPret = cible;
        publier({ etat: 'prete', version: m.version });
      } catch {
        await fsp.rm(temporaire, { force: true }).catch(() => {});
        publier({ etat: 'erreur', version: m.version });
      } finally {
        enCours = null;
      }
      return etat;
    })();
    return enCours;
  }

  /** Chemin de l'installateur prêt (vérifié), ou null. */
  function installateur() {
    return etat.etat === 'prete' && fichierPret && existsSync(fichierPret) ? fichierPret : null;
  }

  return { verifier, telecharger, installateur, etat: () => etat };
}

/** Source des mises à jour : SIX_MAJ_SOURCE, puis six-mise-a-jour.json, puis le dossier dist/ du projet. */
function sourceMiseAJour(dossierDonnees, racine) {
  if (process.env.SIX_MAJ_SOURCE) return process.env.SIX_MAJ_SOURCE;
  try {
    const s = JSON.parse(
      readFileSync(path.join(dossierDonnees, 'six-mise-a-jour.json'), 'utf8'),
    ).source;
    if (typeof s === 'string' && s.trim()) return s.trim();
  } catch {
    /* pas de réglage : la source par défaut */
  }
  return racine ? path.join(racine, 'app', 'apps', 'bureau', 'dist') : null;
}

module.exports = { creerMiseAJour, lireManifeste, comparerVersions, sourceMiseAJour };
