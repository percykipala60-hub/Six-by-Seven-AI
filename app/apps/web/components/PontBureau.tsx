'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { forfait as infosForfait } from '@/lib/forfaits';
import { lireEtatPremium } from '@/lib/premium-client';

/**
 * App de bureau (apps/bureau) : la barre du haut demande d'aller dans un espace (Chat, Cosinus, Responsive,
 * Réglages). On y va sans recharger la page. Seules ces adresses sont acceptées.
 */
const ESPACES = new Set(['/chat', '/cosinus', '/responsive', '/reglages', '/avis']);

/** Un espace, éventuellement avec la discussion à ouvrir (?c=…, clic sur une notification) ; rien d'autre. */
export function cheminPermis(chemin: string): boolean {
  try {
    const u = new URL(chemin, 'https://six.local');
    if (u.origin !== 'https://six.local' || !ESPACES.has(u.pathname) || u.hash) return false;
    return [...u.searchParams.keys()].every((k) => k === 'c');
  } catch {
    return false;
  }
}

export function PontBureau() {
  const router = useRouter();
  useEffect(() => {
    const aller = (e: Event) => {
      const d = (e as CustomEvent<{ type?: string; chemin?: string }>).detail;
      if (d?.type === 'aller' && typeof d.chemin === 'string' && cheminPermis(d.chemin))
        router.push(d.chemin);
    };
    window.addEventListener('six-bureau', aller);
    // Espaces de la barre préchargés dès que la page est au repos : le premier clic (Réglages, Chat…) ne
    // télécharge plus la page à ce moment-là (sinon plusieurs secondes après une mise à jour).
    let attente: number | undefined;
    if (typeof (window as { sixBureau?: unknown }).sixBureau === 'object') {
      const prechargement = () =>
        ESPACES.forEach((chemin) => chemin !== '/avis' && router.prefetch(chemin));
      attente =
        typeof window.requestIdleCallback === 'function'
          ? window.requestIdleCallback(prechargement, { timeout: 4000 })
          : window.setTimeout(prechargement, 2000);
    }
    return () => {
      window.removeEventListener('six-bureau', aller);
      if (attente !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(attente);
        else window.clearTimeout(attente);
      }
    };
  }, [router]);
  // App de bureau récente : sa barre du haut porte Session, VS Code et les volets ; la page n'affiche plus leurs doubles.
  useEffect(() => {
    const v = (window as unknown as { sixBureau?: { version?: number } }).sixBureau?.version ?? 0;
    if (v >= 2) document.documentElement.dataset.barreOutils = '';
  }, []);
  // Menu de l'icône près de l'horloge (app de bureau, comme Claude) : forfait et limites lus ici, à la demande.
  useEffect(() => {
    const w = window as unknown as { sixBureau?: unknown; sixEtatForfait?: () => Promise<unknown> };
    if (!w.sixBureau) return;
    w.sixEtatForfait = async () => {
      if (lireCompte().statut !== 'connecte') return { connecte: false };
      const e = await lireEtatPremium();
      if (!e) return null;
      return {
        connecte: true,
        forfait: infosForfait(e.premium ? (e.forfait ?? 'plus') : 'gratuit').nom,
        sansLimite: e.usage?.sansLimite ?? e.veille,
        session: e.usage?.session ?? null,
        semaine: e.usage?.semaine ?? null,
      };
    };
    return () => {
      delete w.sixEtatForfait;
    };
  }, []);
  // La barre du haut de l'app de bureau cache ses boutons tant que la personne n'est pas connectée.
  useEffect(() => {
    const pont = (window as unknown as { sixBureau?: { signaler?: (e: object) => void } })
      .sixBureau;
    if (!pont?.signaler) return;
    const signaler = () => pont.signaler?.({ connecte: lireCompte().statut === 'connecte' });
    signaler();
    return ecouterCompte(signaler);
  }, []);
  return null;
}
