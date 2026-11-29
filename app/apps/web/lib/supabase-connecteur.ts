'use client';

import { entetesCompte } from './premium-client';

type EtatSupabase = {
  relie: boolean;
  projets: { ref: string; nom: string }[];
  environnements: { id: string; nom: string; projet: string }[];
};

export async function appelerSupabase(
  methode: string,
  corps?: unknown,
): Promise<EtatSupabase | { erreur: string }> {
  try {
    const res = await fetch('/api/supabase-lien', {
      method: methode,
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      cache: 'no-store',
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    const d = (await res.json()) as EtatSupabase & { error?: string };
    return res.ok ? d : { erreur: d.error ?? 'Supabase indisponible.' };
  } catch {
    return { erreur: 'Impossible de joindre Supabase pour le moment.' };
  }
}

export const lireEtatSupabase = () => appelerSupabase('GET');
