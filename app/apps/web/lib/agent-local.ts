'use client';

import { entetesCompte } from './premium-client';

/**
 * Cosinus dans l'app de bureau : la tâche part au moteur d'agent de l'ordinateur (apps/bureau/agent.cjs), dont le
 * cerveau reste en ligne (serveur de Six, forfait compté). Ses événements ont le format de l'agent en ligne : on en
 * fait une réponse en flux (une ligne JSON par événement), lue par le même code que /api/chat.
 */

type Evenement = { type: string; [cle: string]: unknown };
type PontAgent = {
  disponible: () => Promise<{ ok: boolean; resultat?: boolean }>;
  lancer: (d: Record<string, unknown>) => Promise<{ ok: boolean; erreur?: string }>;
  arreter: (id: string) => Promise<unknown>;
  /** App de bureau 0.1.24 et plus : message pour la tâche en cours. */
  ajouter?: (
    id: string,
    texte: string,
    images: { type: string; data: string }[],
  ) => Promise<{ ok: boolean; resultat?: boolean }>;
  surEvenement: (rappel: (m: { id: string; evenement: Evenement }) => void) => () => void;
};

function pont(): PontAgent | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { sixBureau?: { agent?: PontAgent } }).sixBureau;
  return b?.agent ?? null;
}

/** Jeton du compte, relu par l'app de bureau à chaque appel du moteur (toujours à jour). */
function exposerJeton() {
  (window as unknown as { sixJetonCompte?: () => Promise<string> }).sixJetonCompte = async () => {
    const a = (await entetesCompte()).authorization ?? '';
    return a.startsWith('Bearer ') ? a.slice(7) : '';
  };
}

/** Le moteur de l'ordinateur peut-il prendre la tâche (app de bureau récente, relais du serveur prêt) ? */
export async function moteurLocalDisponible(): Promise<boolean> {
  const p = pont();
  if (!p) return false;
  exposerJeton();
  try {
    const r = await p.disponible();
    return Boolean(r.ok && r.resultat);
  } catch {
    return false;
  }
}

/** Tâche de la page (tacheId de SevenChat) → tâche du moteur de l'ordinateur, tant qu'elle tourne. */
const tachesLocales = new Map<string, string>();

/**
 * Message envoyé pendant le travail (13/12) : remis à la tâche du moteur de l'ordinateur, qui le lit entre deux
 * étapes. Faux si elle n'est pas ici (agent en ligne) ou si l'app de bureau est trop ancienne.
 */
export async function ajouterALaTacheLocale(
  tache: string,
  texte: string,
  images: { type: string; data: string }[] = [],
): Promise<boolean> {
  const p = pont();
  const id = tachesLocales.get(tache);
  if (!p?.ajouter || !id) return false;
  try {
    const r = await p.ajouter(id, texte, images);
    return Boolean(r.ok && r.resultat);
  } catch {
    return false;
  }
}

/** La tâche lancée sur l'ordinateur, sous forme de réponse en flux (comme /api/chat). */
export function reponseMoteurLocal(
  demande: {
    tache: string;
    dossier: string;
    modele?: string;
    effort?: string;
    conduite?: string;
    discussion?: string;
    contexte?: string;
  },
  signal: AbortSignal,
  tachePage?: string,
): Response {
  const p = pont();
  const id = crypto.randomUUID();
  const encodeur = new TextEncoder();
  const flux = new ReadableStream<Uint8Array>({
    start(c) {
      let fini = false;
      if (tachePage) tachesLocales.set(tachePage, id);
      const finir = () => {
        if (fini) return;
        fini = true;
        if (tachePage && tachesLocales.get(tachePage) === id) tachesLocales.delete(tachePage);
        desabonner?.();
        c.close();
      };
      const pousser = (e: Evenement) => {
        if (fini) return;
        c.enqueue(encodeur.encode(`${JSON.stringify(e)}\n`));
        if (e.type === 'fin' || e.type === 'erreur') finir();
      };
      const desabonner = p?.surEvenement((m) => {
        if (m?.id === id && m.evenement) pousser(m.evenement);
      });
      if (!p) return pousser({ type: 'erreur', error: 'Application de bureau introuvable.' });
      signal.addEventListener('abort', () => {
        void p.arreter(id);
        finir();
      });
      void p
        .lancer({ id, ...demande })
        .then((r) => {
          if (!r.ok) pousser({ type: 'erreur', error: r.erreur ?? 'Six n’a pas pu commencer.' });
        })
        .catch(() => pousser({ type: 'erreur', error: 'Six n’a pas pu commencer.' }));
    },
  });
  return new Response(flux, { headers: { 'content-type': 'application/x-ndjson' } });
}
