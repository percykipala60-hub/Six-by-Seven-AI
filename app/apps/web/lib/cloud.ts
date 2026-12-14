import { supabase } from './supabase';
import type { ChatMessage } from './types';

/**
 * Cloud de Six (réservé à Six Premium) :
 * - synchronisation : la mémoire suit la personne sur ses appareils (lib/compte.ts, autoriserSync) ;
 * - partage : une discussion envoyée dans le Cloud devient lisible par lien, par n'importe qui (table partages,
 *   voir setup_cloud_supabase.sql). Supabase vérifie lui-même le Premium à la création ; la lecture passe par la
 *   fonction lire_partage, qui ne renvoie qu'un partage, jamais la liste.
 *
 * Seul le texte part (questions et réponses) : ni pièces jointes, ni images, ni documents.
 */

export type Partage = { id: string; titre: string; cree_le: string; expire_le: string };
export type MessagePartage = {
  role: 'user' | 'assistant';
  content: string;
  /** Photos et pièces jointes (aperçu en data URL), pour les voir aussi sur le téléphone ou par le lien. */
  pieces?: { genre: string; nom: string; apercu?: string; stockage?: string }[];
  /** Rapport rendu en Word ou PDF : le téléphone peut le télécharger aussi (fabriqué à partir du texte). */
  document?: 'docx' | 'pdf';
  /** Fichiers créés par Six, copiés dans le stockage du compte (Remote). */
  fichiersDistants?: { nom: string; stockage: string }[];
  /** Remote : mesure du dernier appel et modèle, pour le bloc Contexte du téléphone (jamais dans un lien public). */
  usage?: { entree: number; sortie: number; contexte?: number };
  modele?: string;
  /** Remote : message en file d'attente sur l'ordinateur (son identifiant dans la file), pas encore dans le fil. */
  enFile?: string;
};
export type PartageLu = {
  titre: string;
  type: string;
  contenu: { messages?: MessagePartage[] };
  cree_le: string;
  expire_le: string;
  /** Dernière mise à jour du lien (partage en direct). */
  maj_le?: string;
};

/** Les liens de partage pointent toujours vers l'app en ligne (lisible par tout le monde). */
export const SITE_PARTAGE = 'https://app.sixbysevenai.com';
const MESSAGES_MAX = 200;
const TEXTE_MAX = 20_000;

export const lienPartage = (id: string) => `${SITE_PARTAGE}/partage/${id}`;

function messageErreur(e: { message?: string; code?: string } | null): string {
  const m = (e?.message ?? '').toLowerCase();
  if (e?.code === '42501' || m.includes('row-level security'))
    return 'Le partage n’est pas encore ouvert à tous sur le serveur.';
  if (e?.code === '42P01' || e?.code === 'PGRST205' || m.includes('does not exist'))
    return 'Le partage n’est pas encore activé sur le serveur.';
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion. Réessayez.';
  return 'Le partage n’a pas pu être créé. Réessayez.';
}

/** Texte seul, borné : ce qui part dans le Cloud. */
/**
 * Fil à partager. Par lien public : le texte seulement (jamais les pièces jointes, une photo peut être une pièce
 * d'identité). Remote privé (mêmes appareils du compte, `avecPieces`) : aussi les photos, documents et fichiers.
 */
/**
 * Position, dans la discussion complète, de chaque message partagé (messagesAPartager garde les mêmes, dans le même
 * ordre). Sert au téléphone qui demande « relancer le message n » : l'ordinateur retrouve le bon.
 */
export function indicesPartages(messages: ChatMessage[], avecPieces = false): number[] {
  return messages
    .map((m, i) =>
      (m.role === 'user' || m.role === 'assistant') &&
      (m.content.trim() || (avecPieces && m.pieces?.length))
        ? i
        : -1,
    )
    .filter((i) => i >= 0)
    .slice(-MESSAGES_MAX);
}

export function messagesAPartager(messages: ChatMessage[], avecPieces = false): MessagePartage[] {
  const choisis = indicesPartages(messages, avecPieces).map((i) => messages[i]);
  // Les images pèsent lourd : seules les plus récentes gardent leur aperçu (budget d'environ 2,5 Mo en tout).
  let budget = 2_500_000;
  const avecImages = new Set<number>();
  for (let i = choisis.length - 1; i >= 0; i--) {
    const poids = (choisis[i].pieces ?? []).reduce((n, p) => n + (p.apercu?.length ?? 0), 0);
    if (poids && poids <= budget) {
      avecImages.add(i);
      budget -= poids;
    }
  }
  if (!avecPieces)
    return choisis.map((m) => ({ role: m.role, content: m.content.slice(0, TEXTE_MAX) }));
  return choisis.map((m, i) => ({
    role: m.role,
    content: m.content.slice(0, TEXTE_MAX),
    ...(m.pieces?.length
      ? {
          pieces: m.pieces.slice(0, 10).map((p) => ({
            genre: p.genre,
            nom: p.nom.slice(0, 200),
            ...(p.apercu && avecImages.has(i) ? { apercu: p.apercu } : {}),
            ...(p.stockage ? { stockage: p.stockage } : {}),
          })),
        }
      : {}),
    ...(m.document ? { document: m.document } : {}),
    ...(m.fichiersDistants?.length ? { fichiersDistants: m.fichiersDistants.slice(0, 20) } : {}),
    ...(m.role === 'assistant' && m.usage ? { usage: m.usage } : {}),
    ...(m.role === 'assistant' && m.modele ? { modele: m.modele.slice(0, 80) } : {}),
  }));
}

export async function partagerDiscussion(
  titre: string,
  messages: ChatMessage[],
  discussion?: string,
): Promise<{ lien: string } | { erreur: string }> {
  const sb = await supabase();
  if (!sb) return { erreur: 'Le Cloud n’est pas disponible pour le moment.' };
  const { data: session } = await sb.auth.getSession();
  const id = session.session?.user.id;
  if (!id) return { erreur: 'Connectez-vous pour partager une discussion.' };
  const contenu = { messages: messagesAPartager(messages) };
  if (!contenu.messages.length) return { erreur: 'Cette discussion est vide.' };
  // Discussion déjà partagée : même lien, mis à jour (le lien reste celui donné aux gens).
  if (discussion) {
    const existant = partageDeDiscussion(discussion);
    if (existant && (await mettreAJourPartage(existant, titre, messages)))
      return { lien: lienPartage(existant) };
  }
  const { data, error } = await sb
    .from('partages')
    .insert({ user_id: id, titre: titre.trim().slice(0, 200) || 'Discussion', contenu })
    .select('id')
    .single();
  if (error || !data) return { erreur: messageErreur(error) };
  const nouveau = (data as { id: string }).id;
  retenirPartage(discussion ?? '', nouveau);
  return { lien: lienPartage(nouveau) };
}

/**
 * Partage en direct (03/12) : le lien d'une discussion suit ses nouvelles réponses. L'appareil retient quel lien
 * appartient à quelle discussion ; le lien est mis à jour après chaque réponse.
 */
const CLE_DIRECT = 'six-partages-direct';
function liensDirects(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CLE_DIRECT) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}
export function partageDeDiscussion(discussion: string): string | null {
  return (discussion && liensDirects()[discussion]) || null;
}
export function retenirPartage(discussion: string, id: string | null): void {
  if (!discussion) return;
  const tous = Object.fromEntries(
    Object.entries(liensDirects()).filter(([cle]) => cle !== discussion),
  );
  if (id) tous[discussion] = id;
  try {
    localStorage.setItem(CLE_DIRECT, JSON.stringify(tous));
  } catch {
    /* stockage bloqué */
  }
}

/** Met à jour le lien d'une discussion déjà partagée. Faux si le lien n'existe plus (supprimé, expiré). */
export async function mettreAJourPartage(
  id: string,
  titre: string,
  messages: ChatMessage[],
): Promise<boolean> {
  const sb = await supabase();
  if (!sb) return true; // hors ligne : on réessaiera à la prochaine réponse
  const contenu = { messages: messagesAPartager(messages) };
  if (!contenu.messages.length) return true;
  const { data, error } = await sb
    .from('partages')
    .update({ titre: titre.trim().slice(0, 200) || 'Discussion', contenu })
    .eq('id', id)
    .select('id');
  if (error) return true;
  return Array.isArray(data) && data.length > 0;
}

export async function mesPartages(): Promise<Partage[] | null> {
  const sb = await supabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from('partages')
    .select('id, titre, cree_le, expire_le')
    .order('cree_le', { ascending: false })
    .limit(100);
  return error ? null : ((data ?? []) as Partage[]);
}

export async function supprimerPartage(id: string): Promise<boolean> {
  const sb = await supabase();
  if (!sb) return false;
  const { error } = await sb.from('partages').delete().eq('id', id);
  return !error;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lit un partage par son identifiant (sans compte). Null : introuvable, expiré ou supprimé. */
export async function lirePartage(id: string): Promise<PartageLu | null> {
  if (!UUID.test(id)) return null;
  const sb = await supabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc('lire_partage', { p_id: id });
  const ligne = Array.isArray(data) ? (data[0] as PartageLu | undefined) : undefined;
  return error || !ligne ? null : ligne;
}
