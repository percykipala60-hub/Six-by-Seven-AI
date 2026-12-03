import { z } from 'zod';

/**
 * Réglages du modèle choisis par la personne sous la barre de saisie (02/12, demandé : « plus d'options sur les
 * modèles et aussi sur leur façon de faire ») :
 *  - la gamme : Mercure (rapide), Vénus (équilibré, par défaut), Pluton (approfondi) ;
 *  - l'effort : de Bas à Max (plus d'effort = réponses plus fouillées, plus lentes, plus de forfait) ;
 *  - la façon de faire de Cosinus : Automatique, Manuel, Accepter les modifications, Plan, Sans restrictions.
 * Partagé page / serveur (pas d'import Node ici). Côté serveur : lib/reglages-modele-serveur.ts.
 */
export const GammeSchema = z.enum(['mercure', 'venus', 'pluton']);
export const EffortSchema = z.enum(['bas', 'moyen', 'eleve', 'extra', 'max']);
export const ConduiteSchema = z.enum([
  'auto',
  'manuel',
  'modifications',
  'plan',
  'sans-restrictions',
]);
export type Gamme = z.infer<typeof GammeSchema>;
export type Effort = z.infer<typeof EffortSchema>;
export type Conduite = z.infer<typeof ConduiteSchema>;

export const GAMMES: { id: Gamme; nom: string; description: string; avertissement?: string }[] = [
  { id: 'mercure', nom: 'Mercure', description: 'Le plus rapide, pour les demandes simples' },
  { id: 'venus', nom: 'Vénus', description: 'Équilibré : chaque demande va à son spécialiste' },
  {
    id: 'pluton',
    nom: 'Pluton',
    description: 'Notre modèle le plus puissant : réfléchit longuement avant de répondre',
    avertissement: 'Consomme vite votre forfait : un message vaut environ 7 messages Vénus',
  },
];

export const EFFORTS: { id: Effort; nom: string; note?: string }[] = [
  { id: 'bas', nom: 'Bas' },
  { id: 'moyen', nom: 'Moyen', note: 'Recommandé' },
  { id: 'eleve', nom: 'Élevé' },
  { id: 'extra', nom: 'Extra' },
  { id: 'max', nom: 'Max', note: 'Utilise vite le forfait' },
];

export const CONDUITES: { id: Conduite; nom: string; description: string }[] = [
  { id: 'auto', nom: 'Automatique', description: 'Six décide quand demander votre accord' },
  { id: 'manuel', nom: 'Manuel', description: 'Six demande toujours avant d’agir' },
  {
    id: 'modifications',
    nom: 'Accepter les modifications',
    description: 'Les fichiers sont modifiés sans demander',
  },
  {
    id: 'plan',
    nom: 'Plan',
    description: 'Six propose un plan avant de modifier quoi que ce soit',
  },
  {
    id: 'sans-restrictions',
    nom: 'Sans restrictions',
    description: 'Commandes lancées sans demander (sauf les dangereuses)',
  },
];

export type ReglagesModele = { gamme: Gamme; effort: Effort; conduite: Conduite };
export const REGLAGES_DEFAUT: ReglagesModele = {
  gamme: 'venus',
  effort: 'moyen',
  conduite: 'auto',
};

const CLE = 'six-reglages-modele';
export const EVT_REGLAGES_MODELE = 'six-reglages-modele';

export function lireReglagesModele(): ReglagesModele {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? 'null') as Partial<ReglagesModele> | null;
    return {
      gamme: GammeSchema.catch(REGLAGES_DEFAUT.gamme).parse(brut?.gamme),
      effort: EffortSchema.catch(REGLAGES_DEFAUT.effort).parse(brut?.effort),
      conduite: ConduiteSchema.catch(REGLAGES_DEFAUT.conduite).parse(brut?.conduite),
    };
  } catch {
    return REGLAGES_DEFAUT;
  }
}

export function ecrireReglagesModele(r: ReglagesModele): ReglagesModele {
  try {
    localStorage.setItem(CLE, JSON.stringify(r));
    window.dispatchEvent(new Event(EVT_REGLAGES_MODELE));
  } catch {
    /* stockage bloqué : le réglage vaut pour cette page seulement */
  }
  return r;
}
