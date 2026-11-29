/**
 * Recherche de fichiers sur l'ordinateur de la personne, UNIQUEMENT quand elle le demande et là où elle le dit
 * (règle du 29/11 : le chercheur ne fouille jamais ses fichiers de lui-même ; « va dans le dossier X, cherche-moi
 * le fichier Y » est une permission pour ce dossier-là). Seulement sur Six local, dans le dossier personnel.
 * La réponse est écrite par Six à partir de ce qui a vraiment été trouvé (aucun modèle de langage).
 */
import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const VERBE =
  /(?<![\wÀ-ÿ])(cherche[rz]?|trouve[rz]?|retrouve[rz]?|regarde[rz]?|liste[rz]?|montre[rz]?)(?![\wÀ-ÿ])/i;
const OBJET =
  /(?<![\wÀ-ÿ])(fichiers?|dossiers?|documents?|pi[eè]ces?|assemblages?|plans?|photos?|images?)(?![\wÀ-ÿ])/i;
const IGNORES = /^(appdata|node_modules|\.git|\.next|\$recycle\.bin|windows|program files)/i;

const sansAccents = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Dossiers connus nommés en français ou en anglais. */
function dossierConnu(q: string): string[] {
  const h = homedir();
  const s = sansAccents(q);
  const d: string[] = [];
  if (/telechargements?|downloads?/.test(s)) d.push(path.join(h, 'Downloads'));
  if (/(mes |les |dans )documents|dossier documents/.test(s))
    d.push(path.join(h, 'Documents'), path.join(h, 'OneDrive', 'Documents'));
  if (/bureau|desktop/.test(s))
    d.push(path.join(h, 'Desktop'), path.join(h, 'OneDrive', 'Desktop'));
  if (/onedrive/.test(s)) d.push(path.join(h, 'OneDrive'));
  return d;
}

export type DemandeFichiers = { dossiers: string[]; nomDossier?: string; nom: string };

/** La personne demande-t-elle de chercher un fichier dans un dossier qu'elle nomme ? */
export function demandeRechercheFichiers(q: string): DemandeFichiers | null {
  if (!VERBE.test(q) || !OBJET.test(q)) return null;
  // Le chemin peut contenir des espaces (« drone S500 ») : il s'arrête avant « le fichier », « et », « puis »…
  const chemin =
    /[A-Za-z]:\\[^"«»\n?]+?(?=\s+(?:le|les|un|une|et|puis|pour|cherche|trouve|regarde)\s|[,;?]|\.\s|\.?$)/i
      .exec(q)?.[0]
      ?.trim()
      .replace(/[.,;]+$/, '');
  const nomDossier =
    /dossier\s+(?:nomm[ée]\s+|appel[ée]\s+)?[«"“]\s*([^»"”]+?)\s*[»"”]/i.exec(q)?.[1] ??
    /dossier\s+(?!de\b|du\b|des\b|qui\b|o[uù]\b)([\wÀ-ÿ][\wÀ-ÿ .()-]{1,60}?)(?=\s*(?:,|\.|$|et\s|puis\s|cherche|trouve|regarde))/i.exec(
      q,
    )?.[1];
  const dossiers = chemin ? [chemin] : dossierConnu(q);
  if (!dossiers.length && !nomDossier) return null; // aucun dossier nommé : pas de fouille
  const nom =
    /fichiers?\s+(?:nomm[ée]s?\s+|appel[ée]s?\s+|de nom\s+)?[«"“]\s*([^»"”]+?)\s*[»"”]/i.exec(
      q,
    )?.[1] ??
    /[«"“]\s*([^»"”]+?)\s*[»"”]/.exec(q.replace(/dossier\s+[«"“][^»"”]+[»"”]/i, ''))?.[1] ??
    /(?:fichiers?|pi[eè]ces?|assemblages?|documents?)\s+(?:nomm[ée]s?\s+|appel[ée]s?\s+|de nom\s+)?([\wÀ-ÿ][\wÀ-ÿ .-]{1,60}?)(?=\s*(?:,|\.|$|dans\s|ici|sur\s))/i.exec(
      q,
    )?.[1] ??
    '';
  return { dossiers, nomDossier: nomDossier?.trim(), nom: nom.trim() };
}

type Trouve = { chemin: string; taille: number; modifie: Date; dossier: boolean };

async function parcourir(
  racine: string,
  test: (nom: string, dossier: boolean) => boolean,
  sortie: Trouve[],
  profondeur = 0,
): Promise<void> {
  if (profondeur > 6 || sortie.length >= 40) return;
  const entrees = await fs.readdir(racine, { withFileTypes: true }).catch(() => []);
  for (const e of entrees) {
    if (sortie.length >= 40) return;
    if (e.isSymbolicLink() || IGNORES.test(e.name)) continue;
    const p = path.join(racine, e.name);
    if (test(e.name, e.isDirectory())) {
      const st = await fs.stat(p).catch(() => null);
      if (st)
        sortie.push({ chemin: p, taille: st.size, modifie: st.mtime, dossier: e.isDirectory() });
    }
    if (e.isDirectory()) await parcourir(p, test, sortie, profondeur + 1);
  }
}

/** Dans le dossier personnel seulement (jamais le système ni les données d'applications). */
function autorise(p: string): boolean {
  const r = path.relative(homedir(), path.resolve(p));
  return !r.startsWith('..') && !path.isAbsolute(r) && !/^appdata/i.test(r);
}

/** Cherche, dans les dossiers nommés par la personne, les fichiers dont le nom contient ce qu'elle a dit. */
export async function chercherFichiers(
  d: DemandeFichiers,
): Promise<{ ou: string[]; trouves: Trouve[] }> {
  let racines = d.dossiers.filter(autorise);
  if (d.nomDossier) {
    // Dossier désigné par son nom : on le cherche dans les dossiers habituels de la personne.
    const cible = sansAccents(d.nomDossier);
    const bases = (
      racines.length ? racines : dossierConnu('telechargements documents bureau onedrive')
    ).filter(autorise);
    const dossiers: Trouve[] = [];
    for (const b of bases)
      await parcourir(b, (n, estDossier) => estDossier && sansAccents(n).includes(cible), dossiers);
    racines = dossiers.map((x) => x.chemin);
  }
  const mots = sansAccents(d.nom)
    .split(/[\s_-]+/)
    .filter((m) => m.length > 1);
  const trouves: Trouve[] = [];
  for (const r of racines)
    await parcourir(
      r,
      (n, estDossier) =>
        !estDossier && (mots.length === 0 || mots.every((m) => sansAccents(n).includes(m))),
      trouves,
    );
  return { ou: racines, trouves };
}

/** Réponse écrite par Six : exactement ce qui a été trouvé, où. */
export function messageRecherche(
  d: DemandeFichiers,
  r: { ou: string[]; trouves: Trouve[] },
): string {
  const h = homedir();
  const court = (p: string) => p.replace(h, '~');
  if (!r.ou.length)
    return `Je n'ai pas trouvé le dossier ${d.nomDossier ? `« ${d.nomDossier} »` : 'demandé'} dans vos dossiers (Téléchargements, Documents, Bureau, OneDrive). Donnez-moi son chemin complet (par exemple C:\\Users\\…\\mon dossier).`;
  const ou = r.ou.map(court).join(', ');
  if (!r.trouves.length)
    return `J'ai cherché dans ${ou} : aucun fichier ${d.nom ? `dont le nom contient « ${d.nom} »` : ''}. Vérifiez le nom, ou donnez-moi un autre dossier.`;
  const lignes = r.trouves
    .slice(0, 30)
    .map(
      (f) =>
        `• ${court(f.chemin)} — ${Math.max(1, Math.round(f.taille / 1024))} Ko, modifié le ${f.modifie.toLocaleDateString('fr-FR')}`,
    );
  return (
    `J'ai cherché dans ${ou}${d.nom ? ` les fichiers dont le nom contient « ${d.nom} »` : ''} : ` +
    `${r.trouves.length}${r.trouves.length >= 40 ? '+' : ''} trouvé${r.trouves.length > 1 ? 's' : ''}.\n${lignes.join('\n')}`
  );
}
