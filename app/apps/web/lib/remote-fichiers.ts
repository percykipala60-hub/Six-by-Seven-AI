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
