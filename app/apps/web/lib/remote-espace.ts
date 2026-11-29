/**
 * Remote : l'espace de travail de l'ordinateur visible depuis le téléphone (app/setup_remote_espace_supabase.sql).
 * Le PC publie la liste des fichiers de l'environnement de la discussion ; le téléphone demande un fichier, le PC
 * le dépose dans le stockage privé du compte (six-remote) et le téléphone l'ouvre ou le télécharge.
 */
import { supabase } from './supabase';
import { televerserPiece } from './remote-fichiers';
import type { FichierEspace } from './espace-travail';

/** Environnements locaux de l'ordinateur (nom, dossier, fichiers), publiés pour les téléphones du compte. */
export type EspaceDistant = {
  envs: { nom: string; dossier: string; fichiers: FichierEspace[] }[];
  maj: number;
};
/** Fichier demandé : « <dossier de l'environnement>|<chemin dans le dossier> ». */
export const SEPARATEUR = '|';

/** PC : liste des fichiers de l'environnement, pour les téléphones du compte. */
export async function publierEspace(discussion: string, espace: EspaceDistant): Promise<void> {
  const sb = await supabase();
  if (!sb || !discussion) return;
  await sb
    .from('six_direct_discussions')
    .update({
      espace: {
        ...espace,
        envs: espace.envs.slice(0, 12).map((e) => ({ ...e, fichiers: e.fichiers.slice(0, 800) })),
      },
    })
    .eq('discussion', discussion);
}

/** PC : répond aux fichiers demandés par le téléphone pour cette discussion. */
export async function servirDemandes(
  discussion: string,
  lire: (chemin: string) => Promise<Blob | null>,
): Promise<void> {
  const sb = await supabase();
  if (!sb) return;
  // Sans discussion : toutes les demandes du compte (l'app de bureau répond même si la discussion n'est pas ouverte).
  let requete = sb.from('six_espace_demandes').select('id,chemin').eq('etat', 'attente');
  if (discussion) requete = requete.eq('discussion', discussion);
  const { data } = await requete.order('cree').limit(5);
  for (const d of (data ?? []) as { id: string; chemin: string }[]) {
    const blob = await lire(d.chemin).catch(() => null);
    const stockage = blob ? await televerserPiece(blob, d.chemin) : null;
    await sb
      .from('six_espace_demandes')
      .update(stockage ? { etat: 'pret', stockage } : { etat: 'echec' })
      .eq('id', d.id);
  }
}

/** Téléphone : demande un fichier au PC et attend qu'il soit prêt (1 min au plus). Renvoie son chemin de stockage. */
export async function demanderFichier(discussion: string, chemin: string): Promise<string | null> {
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb
    .from('six_espace_demandes')
    .insert({ discussion, chemin })
    .select('id')
    .single();
  const id = (data as { id?: string } | null)?.id;
  if (!id) return null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const { data: d } = await sb
      .from('six_espace_demandes')
      .select('etat,stockage')
      .eq('id', id)
      .maybeSingle();
    const ligne = d as { etat?: string; stockage?: string | null } | null;
    if (ligne?.etat === 'pret' && ligne.stockage) return ligne.stockage;
    if (ligne?.etat === 'echec') return null;
  }
  return null;
}
