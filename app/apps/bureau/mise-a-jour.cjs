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
 * Deux sortes de mises à jour :
 * - « code » (la plupart du temps, quelques Mo) : seulement le code de Six (resources/app.asar et
 *   app.asar.unpacked), publié sur GitHub par .github/workflows/bureau-code.yml (version « bureau-code » :
 *   derniere.json et six-code-<version>.zip). Le socle installé ne bouge pas : Electron et le programme du SDK de
 *   Claude (resources/claude/claude.exe, plus de 350 Mo) ne passent jamais par GitHub. Possible seulement si le
 *   socle de la mise à jour est celui qui est installé (même Electron, même SDK) et si le dossier de Six est modifiable
 *   (installé « pour moi seulement ») ;
 * - « installateur » (quand le socle change, ou si le code ne peut pas être remplacé) : l'installateur complet, lu
 *   dans un dossier de l'ordinateur pour le moment (dist/ du projet, où construire-exe.mjs dépose l'installateur et
 *   latest.yml), plus tard une adresse en ligne (https://…/latest.yml) ; derniere.json peut la donner
 *   (« installateur »). Elle se choisit aussi par SIX_MAJ_SOURCE ou six-mise-a-jour.json ({ "source": "…" }).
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

/**
 * Lit derniere.json (mise à jour du code) : version, fichier .zip, empreinte, taille, socle (versions d'Electron et
 * du SDK qu'il suppose), et l'adresse facultative des installateurs complets.
 */
function lireManifesteCode(texte) {
  let j;
  try {
    j = JSON.parse(texte);
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object') return null;
  const { version, fichier, sha512, taille, socle, installateur } = j;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null;
  if (typeof fichier !== 'string' || fichier !== path.basename(fichier) || !/\.zip$/i.test(fichier))
    return null;
  if (typeof sha512 !== 'string' || !sha512) return null;
  if (!socle || typeof socle.electron !== 'string' || typeof socle.sdk !== 'string') return null;
  return {
    version,
    fichier,
    sha512,
    taille: Number.isFinite(taille) ? taille : null,
    socle: { electron: socle.electron, sdk: socle.sdk },
    installateur:
      typeof installateur === 'string' && /^https:\/\//i.test(installateur) ? installateur : null,
  };
}

const estUrl = (source) => /^https?:\/\//i.test(source);

function joindre(source, nom) {
  return estUrl(source)
    ? new URL(nom, source.endsWith('/') ? source : `${source}/`).href
    : path.join(source, nom);
}

/**
 * @param {{ versionActuelle: string, dossierDonnees: string, source: () => string | null,
 *           sourceCode?: () => string | null, socle?: { electron: string, sdk: string } | null,
 *           codePossible?: () => boolean, surEtat: (etat: object) => void }} options
 */
const DELAI_AUTOMATIQUE = 3 * 24 * 3600_000; // 3 jours sans téléchargement à la main

function creerMiseAJour({
  versionActuelle,
  dossierDonnees,
  source,
  sourceCode = () => null,
  socle = null,
  codePossible = () => true,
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
      if (/\.(exe|zip)(\.partiel)?$/i.test(f)) rmSync(path.join(dossier, f), { force: true });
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

  async function lireTexte(src, nom) {
    const lien = joindre(src, nom);
    if (estUrl(src)) {
      const r = await fetch(lien, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`${nom} : ${r.status}`);
      return r.text();
    }
    return fsp.readFile(lien, 'utf8');
  }

  const plusRecente = (m) => m && comparerVersions(m.version, versionActuelle) > 0;

  /** Mise à jour du code seul (GitHub), si elle est plus récente ; null sinon (ou hors ligne). */
  async function chercherCode() {
    const src = sourceCode();
    if (!src) return null;
    try {
      const m = lireManifesteCode(await lireTexte(src, 'derniere.json'));
      return plusRecente(m) ? { ...m, src } : null;
    } catch {
      return null;
    }
  }

  /** Installateur complet plus récent dans l'une des sources, ou null. */
  async function chercherInstallateur(sources) {
    for (const src of sources) {
      try {
        const m = lireManifeste(await lireTexte(src, 'latest.yml'));
        if (plusRecente(m)) return { ...m, src };
      } catch {
        // Source absente (dossier vide, hors ligne) : la suivante.
      }
    }
    return null;
  }

  /** Regarde s'il existe une version plus récente ; ne télécharge rien. */
  async function verifier() {
    if (etat.etat === 'telechargement' || etat.etat === 'prete') return etat;
    const code = await chercherCode();
    let choix = null;
    // Le code seul quand le socle installé lui convient (même Electron, même SDK) et qu'il peut être remplacé.
    if (
      code &&
      socle &&
      code.socle.electron === socle.electron &&
      code.socle.sdk === socle.sdk &&
      codePossible()
    )
      choix = { ...code, type: 'code', lien: joindre(code.src, code.fichier) };
    if (!choix) {
      const sources = [code?.installateur, source()].filter(Boolean);
      const m = await chercherInstallateur(sources);
      if (m) choix = { ...m, type: 'installateur', lien: joindre(m.src, m.fichier) };
    }
    if (choix) {
      manifeste = choix;
      publier({
        etat: 'disponible',
        version: choix.version,
        taille: choix.taille,
        type: choix.type,
      });
      if (maintenant() - proposeeDepuis(choix.version) >= DELAI_AUTOMATIQUE) await telecharger();
    } else if (etat.etat !== 'aucune') {
      manifeste = null;
      publier({ etat: 'aucune' });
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
      publier({ etat: 'telechargement', version: m.version, progres: 0, type: m.type });
      try {
        const lien = m.lien;
        let entree;
        let total = m.taille || 0;
        if (estUrl(lien)) {
          const r = await fetch(lien, { cache: 'no-store' });
          if (!r.ok || !r.body) throw new Error(`${m.type} : ${r.status}`);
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
              publier({ etat: 'telechargement', version: m.version, progres: p, type: m.type });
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
        fichierPret = { fichier: cible, type: m.type, version: m.version };
        publier({ etat: 'prete', version: m.version, type: m.type });
      } catch {
        await fsp.rm(temporaire, { force: true }).catch(() => {});
        publier({ etat: 'erreur', version: m.version, type: m.type });
      } finally {
        enCours = null;
      }
      return etat;
    })();
    return enCours;
  }

  /** Mise à jour prête (vérifiée) : { fichier, type: 'code' | 'installateur', version }, ou null. */
  function pret() {
    return etat.etat === 'prete' && fichierPret && existsSync(fichierPret.fichier)
      ? fichierPret
      : null;
  }

  return { verifier, telecharger, pret, etat: () => etat };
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

/** Adresse des mises à jour du code (GitHub) : SIX_MAJ_CODE si défini (vide : désactivé), sinon la version
 * « bureau-code » du dépôt de Six. */
const SOURCE_CODE =
  'https://github.com/percykipala60-hub/Six-by-Seven-AI/releases/download/bureau-code/';
function sourceCodeMiseAJour() {
  if (process.env.SIX_MAJ_CODE !== undefined) return process.env.SIX_MAJ_CODE.trim() || null;
  return SOURCE_CODE;
}

module.exports = {
  creerMiseAJour,
  lireManifeste,
  lireManifesteCode,
  comparerVersions,
  sourceMiseAJour,
  sourceCodeMiseAJour,
};
