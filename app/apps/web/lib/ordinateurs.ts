'use client';

/**
 * Cosinus sur téléphone et web : il travaille à travers un ordinateur du compte (app de bureau Six).
 * app/setup_ordinateurs_supabase.sql. L'ordinateur se signale ; le téléphone le choisit, lui fait afficher un grand
 * code QR, le scanne (appairage), puis lui envoie ses tâches.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type EnvironnementOrdinateur = { id: string; nom: string };
export type Ordinateur = {
  appareil: string;
  nom: string;
  environnements: EnvironnementOrdinateur[];
  vu: string;
};
export type DemandeOrdinateur = {
  id: string;
  appareil: string;
  genre: 'qr' | 'tache';
  donnees: { environnement?: string; texte?: string; discussion?: string };
  code: string | null;
  etat: 'attente' | 'pris' | 'fini' | 'refuse';
  expire: string;
};

/** En ligne : signalé il y a moins de 2 minutes (l'ordinateur se signale chaque minute). */
export function enLigne(o: Pick<Ordinateur, 'vu'>, maintenant = Date.now()): boolean {
  return maintenant - new Date(o.vu).getTime() < 120_000;
}

const CLE_APPAIRE = 'six-ordinateur-appaire';

/** Ordinateur appairé sur cet appareil (téléphone, web), ou ''. */
export function ordinateurAppaire(): string {
  try {
    return localStorage.getItem(CLE_APPAIRE) ?? '';
  } catch {
    return '';
  }
}
export function memoriserAppairage(appareil: string): void {
  try {
    if (appareil) localStorage.setItem(CLE_APPAIRE, appareil);
    else localStorage.removeItem(CLE_APPAIRE);
  } catch {
    /* stockage indisponible : il faudra rescanner */
  }
  window.dispatchEvent(new Event('six-ordinateur-appaire'));
}

/** L'app de bureau se signale : nom et environnements (sans chemins : seulement leur nom). */
export async function signalerOrdinateur(
  sb: SupabaseClient,
  appareil: string,
  nom: string,
  environnements: EnvironnementOrdinateur[],
): Promise<void> {
  const { error } = await sb.from('six_ordinateurs').upsert(
    {
      appareil,
      nom: nom.slice(0, 120),
      environnements: environnements
        .slice(0, 100)
        .map((e) => ({ id: e.id, nom: e.nom.slice(0, 120) })),
      vu: new Date().toISOString(),
    },
    { onConflict: 'proprietaire,appareil' },
  );
  // Une erreur (table absente, droits) ne doit plus passer inaperçue : l'ordinateur ne serait jamais proposé.
  if (error) throw new Error(`Signalement de l'ordinateur refusé : ${error.message}`);
}

export async function listerOrdinateurs(sb: SupabaseClient): Promise<Ordinateur[]> {
  const { data } = await sb
    .from('six_ordinateurs')
    .select('appareil,nom,environnements,vu')
    .order('vu', { ascending: false });
  return (data ?? []) as Ordinateur[];
}

/** Le téléphone demande à l'ordinateur d'afficher son code QR. Renvoie l'identifiant de la demande. */
export async function demanderQr(sb: SupabaseClient, appareil: string): Promise<string> {
  const { data, error } = await sb
    .from('six_ordinateur_demandes')
    .insert({ appareil, genre: 'qr' })
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('Demande impossible.');
  return (data as { id: string }).id;
}

/** Le téléphone présente le code (scanné ou tapé). Renvoie l'ordinateur appairé, ou '' si le code ne va pas. */
export async function appairer(sb: SupabaseClient, demande: string, code: string): Promise<string> {
  const { data } = await sb.rpc('six_ordinateur_appairer', {
    p_id: demande,
    p_code: code.replace(/\D/g, ''),
  });
  return typeof data === 'string' ? data : Array.isArray(data) ? String(data[0] ?? '') : '';
}

/** Une tâche pour l'ordinateur appairé : il ouvre une discussion Cosinus dans cet environnement et y travaille. */
export async function envoyerTache(
  sb: SupabaseClient,
  appareil: string,
  tache: { environnement: string; texte: string; discussion: string },
): Promise<void> {
  const { error } = await sb
    .from('six_ordinateur_demandes')
    .insert({ appareil, genre: 'tache', donnees: tache });
  if (error) throw error;
}

/** Contenu du QR : un lien vers Six, qui s'ouvre dans l'app du téléphone et termine l'appairage. */
export function lienAppairage(origine: string, demande: string, code: string): string {
  return `${origine.replace(/\/$/, '')}/cosinus?appairer=${encodeURIComponent(demande)}&code=${code}`;
}

/** Écoute en direct les demandes adressées à cet ordinateur (côté app de bureau). */
export function ecouterDemandes(
  sb: SupabaseClient,
  appareil: string,
  surDemande: (d: DemandeOrdinateur) => void,
): () => void {
  const canal = sb
    .channel('six-ordinateur-' + Math.random().toString(36).slice(2))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'six_ordinateur_demandes',
        filter: `appareil=eq.${appareil}`,
      },
      (p) => {
        if (p.new && 'id' in p.new) surDemande(p.new as DemandeOrdinateur);
      },
    )
    .subscribe();
  return () => void sb.removeChannel(canal);
}

/** Écoute en direct les ordinateurs du compte (côté téléphone et web). */
export function ecouterOrdinateurs(sb: SupabaseClient, surChangement: () => void): () => void {
  const canal = sb
    .channel('six-ordinateurs-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'six_ordinateurs' }, () =>
      surChangement(),
    )
    .subscribe();
  return () => void sb.removeChannel(canal);
}
