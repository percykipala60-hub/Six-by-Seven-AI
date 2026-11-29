/**
 * Fichiers créés par Six sur l'ordinateur, rendus téléchargeables sur les téléphones du compte (Remote) :
 * copiés dans le stockage privé du compte (Supabase Storage, compartiment « six-remote », dossier = id du compte ;
 * app/setup_remote_fichiers_supabase.sql). Le téléphone obtient un lien de téléchargement temporaire.
 */
import { supabase } from './supabase';
import type { FichierDistant } from './types';

const COMPARTIMENT = 'six-remote';
const TAILLE_MAX = 50 * 1024 * 1024;

function nomPropre(chemin: string): string {
  return (chemin.split(/[\\/]/).pop() || 'fichier').slice(0, 120);
}

/** Clé de stockage : lettres sans accents, chiffres, « . », « - », « _ » seulement (exigé par le stockage). */
function cle(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.-]/g, '_');
}

/** Copie les fichiers (lus à `adresse(chemin)`) dans le stockage du compte. Ceux qui échouent sont ignorés. */
export async function televerserFichiers(
  discussion: string,
  chemins: string[],
  adresse: (chemin: string) => string,
): Promise<FichierDistant[]> {
  const sb = await supabase();
  if (!sb || !discussion) return [];
  const { data } = await sb.auth.getSession();
  const compte = data.session?.user.id;
  if (!compte) return [];
  const faits: FichierDistant[] = [];
  for (const chemin of chemins.slice(0, 20)) {
    try {
      const r = await fetch(adresse(chemin));
      if (!r.ok) continue;
      const blob = await r.blob();
      if (!blob.size || blob.size > TAILLE_MAX) continue;
      const nom = nomPropre(chemin);
      const stockage = `${compte}/${discussion.replace(/[^\w-]/g, '_').slice(0, 80)}/${cle(nom)}`;
      const { error } = await sb.storage.from(COMPARTIMENT).upload(stockage, blob, {
        upsert: true,
        contentType: blob.type || 'application/octet-stream',
      });
      if (!error) faits.push({ nom, stockage });
    } catch {
      /* Fichier illisible ou hors ligne : il reste sur l'ordinateur. */
    }
  }
  return faits;
}

/** Lien de téléchargement temporaire (10 min) d'un fichier copié pour le téléphone. */
export async function lienTelechargement(f: FichierDistant): Promise<string | null> {
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.storage
    .from(COMPARTIMENT)
    .createSignedUrl(f.stockage, 600, { download: f.nom });
  return data?.signedUrl ?? null;
}

// ---------- Images du Remote (photos jointes), par le même stockage privé ----------
/** Une image passée par le stockage est notée « stockage:<chemin> » dans le fil au lieu de son contenu. */
export const PREFIXE_STOCKAGE = 'stockage:';
const dejaEnvoyees = new Map<string, string>();

async function empreinte(texte: string): Promise<string> {
  const octets = new TextEncoder().encode(texte);
  const h = await crypto.subtle.digest('SHA-256', octets);
  return Array.from(new Uint8Array(h).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
}

/** Copie une image (data URL) dans le stockage du compte ; renvoie « stockage:<chemin> », ou null. */
export async function televerserImage(discussion: string, image: string): Promise<string | null> {
  if (!image.startsWith('data:')) return image.startsWith(PREFIXE_STOCKAGE) ? image : null;
  const cache = dejaEnvoyees.get(image);
  if (cache) return cache;
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const compte = data.session?.user.id;
  if (!compte) return null;
  try {
    const blob = await (await fetch(image)).blob();
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    const chemin = `${compte}/${discussion.replace(/[^\w-]/g, '_').slice(0, 80)}/img-${await empreinte(image)}.${ext}`;
    const { error } = await sb.storage
      .from(COMPARTIMENT)
      .upload(chemin, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
    if (error) return null;
    const ref = PREFIXE_STOCKAGE + chemin;
    dejaEnvoyees.set(image, ref);
    return ref;
  } catch {
    return null;
  }
}

/** Liens temporaires (1 h) pour afficher des images du stockage. */
export async function liensImages(refs: string[]): Promise<Record<string, string>> {
  const chemins = [...new Set(refs.filter((r) => r.startsWith(PREFIXE_STOCKAGE)))].map((r) =>
    r.slice(PREFIXE_STOCKAGE.length),
  );
  if (!chemins.length) return {};
  const sb = await supabase();
  if (!sb) return {};
  const { data } = await sb.storage.from(COMPARTIMENT).createSignedUrls(chemins, 3600);
  const sortie: Record<string, string> = {};
  for (const l of data ?? [])
    if (l.path && l.signedUrl) sortie[PREFIXE_STOCKAGE + l.path] = l.signedUrl;
  return sortie;
}

/** Image du stockage → data URL (pour l'envoyer à Six sur l'ordinateur). */
export async function imageEnDataUrl(ref: string): Promise<string | null> {
  if (ref.startsWith('data:')) return ref;
  if (!ref.startsWith(PREFIXE_STOCKAGE)) return null;
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.storage.from(COMPARTIMENT).download(ref.slice(PREFIXE_STOCKAGE.length));
  if (!data) return null;
  return new Promise((ok) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(typeof lecteur.result === 'string' ? lecteur.result : null);
    lecteur.onerror = () => ok(null);
    lecteur.readAsDataURL(data);
  });
}

/** Fichier joint (tout type) : copié dans le stockage du compte pour s'ouvrir ou se télécharger sur les autres
 *  appareils. Renvoie son chemin, ou null (hors connexion, trop gros). */
export async function televerserPiece(fichier: Blob, nom: string): Promise<string | null> {
  if (!fichier.size || fichier.size > TAILLE_MAX) return null;
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const compte = data.session?.user.id;
  if (!compte) return null;
  try {
    const h = await crypto.subtle.digest('SHA-256', await fichier.arrayBuffer());
    const id = Array.from(new Uint8Array(h).slice(0, 10), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const chemin = `${compte}/pieces/${id}-${cle(nom.split(/[\\/]/).pop() || 'fichier').slice(0, 100)}`;
    const { error } = await sb.storage.from(COMPARTIMENT).upload(chemin, fichier, {
      upsert: true,
      contentType: fichier.type || 'application/octet-stream',
    });
    return error ? null : chemin;
  } catch {
    return null;
  }
}

/** Ouvre un fichier du stockage : affiché par le navigateur s'il sait (PDF, images…), sinon téléchargé. */
export async function ouvrirPiece(
  stockage: string,
  nom: string,
  telecharger = false,
): Promise<boolean> {
  const sb = await supabase();
  if (!sb) return false;
  const { data } = await sb.storage
    .from(COMPARTIMENT)
    .createSignedUrl(stockage, 600, telecharger ? { download: nom } : undefined);
  if (!data?.signedUrl) return false;
  // App de bureau : nouvelle fenêtre (le navigateur de l'ordinateur) ; téléphone : la page du fichier directement
  // (une fenêtre ouverte après une attente serait bloquée).
  if ((window as unknown as { sixBureau?: unknown }).sixBureau)
    window.open(data.signedUrl, '_blank', 'noopener');
  else window.location.href = data.signedUrl;
  return true;
}

/** Contenu d'un fichier du stockage (pour l'afficher dans Six, centré, au lieu d'une page du navigateur). */
export async function lirePiece(stockage: string): Promise<Blob | null> {
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.storage.from(COMPARTIMENT).download(stockage);
  return data ?? null;
}
