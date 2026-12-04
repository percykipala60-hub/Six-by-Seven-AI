import { AsyncLocalStorage } from 'node:async_hooks';
import type { UsageJetons } from './types';

type SurCout = (
  entree: number,
  sortie: number,
  modele: string | undefined,
  /** Taille réelle de l'entrée (sans pondération du cache). */
  brut?: number,
) => void;
type Mesure = {
  usage?: UsageJetons;
  modele?: string;
  surJetons?: (n: number) => void;
  surCout?: SurCout;
};
const mesure = new AsyncLocalStorage<Mesure>();

export function mesurerJetons<T>(
  executer: (lire: () => UsageJetons | undefined, lireModele: () => string | undefined) => T,
  surJetons?: (n: number) => void,
): T {
  const demande: Mesure = { surJetons };
  return mesure.run(demande, () =>
    executer(
      () => demande.usage,
      () => demande.modele,
    ),
  );
}

/** Coût réel de chaque appel au modèle, pour les limites de session et de semaine du forfait. */
export function surCoutDemande(fn: SurCout) {
  const demande = mesure.getStore();
  if (demande) demande.surCout = fn;
}

export function noterModele(modele: string) {
  const demande = mesure.getStore();
  if (demande && modele) demande.modele = modele;
}

/**
 * Compte les jetons d'un appel. `entreeCoutee` : l'entrée au prix réel, quand une partie vient du cache (relue à
 * 0,1 fois le prix, écrite à 2 fois au plus) ; sans elle, toute l'entrée est comptée plein tarif.
 */
export function compterJetons(
  entree?: number,
  sortie?: number,
  entreeCoutee?: number,
  /** Modèle de CET appel (relecture comprise) : pour son prix. Le modèle affiché reste celui de la réponse. */
  modeleAppel?: string,
) {
  const demande = mesure.getStore();
  if (
    !demande ||
    typeof entree !== 'number' ||
    typeof sortie !== 'number' ||
    !Number.isSafeInteger(entree) ||
    !Number.isSafeInteger(sortie) ||
    entree < 0 ||
    sortie < 0
  )
    return;
  demande.usage = {
    entree: (demande.usage?.entree ?? 0) + entree,
    sortie: (demande.usage?.sortie ?? 0) + sortie,
    // Ce que le modèle avait en mémoire au dernier appel (pas la somme des étapes d'une tâche).
    contexte: entree + sortie,
  };
  try {
    const coutee =
      typeof entreeCoutee === 'number' && Number.isFinite(entreeCoutee) && entreeCoutee >= 0
        ? Math.ceil(entreeCoutee)
        : entree;
    demande.surCout?.(coutee, sortie, modeleAppel || demande.modele, entree);
  } catch {
    /* idem pour les limites du forfait */
  }
  try {
    demande.surJetons?.(entree + sortie);
  } catch {
    /* le compteur par appareil ne doit jamais gêner la réponse */
  }
}
