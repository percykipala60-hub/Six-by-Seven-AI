/**
 * Reconnexion : une coupure ou une perturbation du réseau ne fait plus échouer l'envoi tout de suite. Six refait
 * la demande jusqu'à 10 fois (attente croissante, 1 s puis jusqu'à 5 s ; attend le retour du réseau s'il est
 * coupé) avant d'afficher une erreur. Un arrêt demandé par la personne (« Arrêter ») n'est jamais repris.
 */

export const ESSAIS_MAX = 10;

/** État de la reconnexion pour l'affichage (components/NetworkStatus.tsx) : essai en cours, ou 0 quand c'est fini. */
export type EtatReconnexion = { essai: number; max: number; echec?: boolean };
function annoncer(etat: EtatReconnexion): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<EtatReconnexion>('six-reconnexion', { detail: etat }));
}

/** Réponses du serveur qui signalent un passage difficile (serveur occupé ou injoignable un instant). */
const STATUTS_PASSAGERS = new Set([408, 425, 429, 500, 502, 503, 504]);

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resoudre, rejeter) => {
    if (signal?.aborted) return rejeter(signal.reason);
    const t = setTimeout(resoudre, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        rejeter(signal.reason);
      },
      { once: true },
    );
  });

/** Attend le retour du réseau (au plus `max` ms) quand le navigateur se sait hors ligne. */
async function attendreReseau(max: number, signal?: AbortSignal): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return;
  await Promise.race([
    new Promise<void>((r) => window.addEventListener('online', () => r(), { once: true })),
    pause(max, signal),
  ]);
}

/** Attente avant l'essai suivant : 1 s, 2 s, 3 s, 4 s puis 5 s. */
export function attenteAvant(essai: number): number {
  return Math.min(essai, 5) * 1000;
}

/**
 * fetch qui se reconnecte : erreur réseau ou réponse passagère → nouvel essai, jusqu'à ESSAIS_MAX en tout.
 * `surReprise` est appelé avant chaque nouvel essai (pour afficher « Reconnexion… 2/10 »).
 */
export async function fetchAvecReprises(
  url: string,
  init: RequestInit,
  surReprise?: (essai: number, max: number) => void,
  appeler: typeof fetch = fetch,
  attendre: (ms: number, signal?: AbortSignal) => Promise<void> = pause,
): Promise<Response> {
  const signal = init.signal ?? undefined;
  let derniereErreur: unknown;
  for (let essai = 1; essai <= ESSAIS_MAX; essai++) {
    if (essai > 1) {
      surReprise?.(essai, ESSAIS_MAX);
      annoncer({ essai, max: ESSAIS_MAX });
      await attendreReseau(30_000, signal);
      await attendre(attenteAvant(essai - 1), signal);
    }
    try {
      const res = await appeler(url, init);
      if (!STATUTS_PASSAGERS.has(res.status) || essai === ESSAIS_MAX) {
        if (essai > 1) annoncer({ essai: 0, max: ESSAIS_MAX });
        return res;
      }
      derniereErreur = new Error(`Le serveur a répondu ${res.status}.`);
    } catch (e) {
      // Arrêt demandé ou délai de la demande dépassé : on ne reprend pas.
      if (signal?.aborted) {
        if (essai > 1) annoncer({ essai: 0, max: ESSAIS_MAX });
        throw e;
      }
      derniereErreur = e;
    }
  }
  annoncer({ essai: 0, max: ESSAIS_MAX, echec: true });
  throw new Error(
    `Connexion impossible après ${ESSAIS_MAX} tentatives. Vérifiez votre connexion, puis réessayez.`,
    { cause: derniereErreur },
  );
}
