/**
 * Forfaits de Six (Gratuit, Plus, Ultra) et leurs limites. Même principe que les grands assistants :
 * rien d'illimité, aucun compteur de messages, mais deux limites mesurées sur le coût réel de chaque demande :
 * une limite de session (renouvelée 5 heures après le premier message) et une limite par semaine (jour fixe).
 * Une question courte compte très peu, une longue tâche avec Pluton compte beaucoup.
 * Partagé par l'app et le serveur : aucune lecture d'environnement ici.
 */

export type ForfaitId = 'gratuit' | 'plus' | 'ultra';
export type Periode = 'mois' | 'an';

/** Limites en millièmes de dollar de coût réel (1000 = 1 $). */
export type Limites = { session: number; semaine: number };

/**
 * Promesses affichées (multiples de Gratuit, ou de Plus pour Ultra). Les limites réelles ci-dessous donnent
 * toujours un peu plus que ces promesses : une marge de sécurité, vérifiée par les tests.
 */
export const PROMESSES = {
  plusSession: 7,
  plusSemaine: 8,
  ultraSurPlus: 3,
  ultraSemaine: 27,
} as const;

export const LIMITES: Record<ForfaitId, Limites> = {
  gratuit: { session: 85, semaine: 250 },
  plus: { session: 650, semaine: 2200 },
  // Ultra : pas de limite de 5 heures, seulement la semaine.
  ultra: { session: 6900, semaine: 6900 },
};

/**
 * Plafond commun des comptes gratuits d'une même adresse réseau : l'usage de 3 comptes gratuits, pas plus.
 * On ne bloque pas l'adresse (au Congo, des milliers d'abonnés mobiles partagent souvent la même), mais créer
 * plusieurs comptes gratuits ne rapporte plus rien.
 */
export const COMPTES_GRATUITS_PAR_ADRESSE = 3;

export const SESSION_MS = 5 * 3_600_000;
export const SEMAINE_MS = 7 * 86_400_000;

export type Forfait = {
  id: ForfaitId;
  nom: string;
  accroche: string;
  /** Prix par mois en dollars ; en annuel, prix par mois payé en une fois sur 12 mois. */
  prix: Record<Periode, number>;
  /** Prix de l'offre de lancement (gardé tant que l'abonnement continue). */
  lancement?: Record<Periode, number>;
  /** Titre de la liste : « Pour commencer », « Tout Gratuit, plus : »… */
  inclusTitre: string;
  avantages: string[];
};

export const FORFAITS: Forfait[] = [
  {
    id: 'gratuit',
    nom: 'Gratuit',
    accroche: 'Tout l’essentiel, pour découvrir Six',
    prix: { mois: 0, an: 0 },
    inclusTitre: 'Pour commencer :',
    avantages: [
      'Chat avec Mercure, le modèle rapide',
      'Responsive : réponses proposées à vos messages',
      'Recherche sur le web et lecture de pages',
      'Documents Word, Excel et PowerPoint',
      'Dictée et lecture à voix haute',
      'Mémoire entre vos conversations',
    ],
  },
  {
    id: 'plus',
    nom: 'Plus',
    accroche: 'Pour travailler avec Six tous les jours',
    prix: { mois: 15, an: 12 },
    lancement: { mois: 12, an: 10 },
    inclusTitre: 'Tout Gratuit, plus :',
    avantages: [
      '7 fois plus d’usage toutes les 5 heures, 8 fois plus chaque semaine',
      'Vénus et Pluton, nos modèles les plus capables',
      'Cosinus : l’agent qui navigue, remplit et travaille sur vos fichiers',
      'Tâches confiées et planifiées : Six avance pendant votre absence',
      'Connecteurs : Gmail, Agenda, Drive, GitHub, Notion, Slack, Canva',
      'Environnements Cloud et synchronisation sur tous vos appareils',
      'Fichiers plus lourds, conversations plus longues',
    ],
  },
  {
    id: 'ultra',
    nom: 'Ultra',
    accroche: 'Pour confier à Six vos plus longues journées',
    prix: { mois: 49, an: 40 },
    inclusTitre: 'Tout Plus, plus :',
    avantages: [
      'Aucune limite de 5 heures',
      '3 fois l’usage de Plus chaque semaine',
      'Tâches confiées beaucoup plus longues',
      'Vos connecteurs au travail en arrière-plan',
      'Priorité aux heures chargées',
      'Nouveautés en avant-première',
    ],
  },
];

/** Une valeur du tableau comparatif : inclus (true), absent (false) ou précisé (texte). */
export type ValeurComparee = boolean | string;
export type LigneComparee = {
  libelle: string;
  detail?: string;
  v: Record<ForfaitId, ValeurComparee>;
};

/** « Comparer les forfaits » : chaque capacité, forfait par forfait. */
export const COMPARAISON: { titre: string; lignes: LigneComparee[] }[] = [
  {
    titre: 'Usage',
    lignes: [
      {
        libelle: 'Toutes les 5 heures',
        v: { gratuit: 'Limité', plus: '× 7', ultra: 'Sans limite' },
      },
      { libelle: 'Chaque semaine', v: { gratuit: 'Limité', plus: '× 8', ultra: '× 27' } },
      {
        libelle: 'Crédits d’utilisation',
        detail: 'Continuer une fois la limite atteinte',
        v: { gratuit: true, plus: true, ultra: true },
      },
      { libelle: 'Priorité aux heures chargées', v: { gratuit: false, plus: false, ultra: true } },
    ],
  },
  {
    titre: 'Modèles',
    lignes: [
      { libelle: 'Mercure', detail: 'Rapide', v: { gratuit: true, plus: true, ultra: true } },
      { libelle: 'Vénus', detail: 'Équilibré', v: { gratuit: false, plus: true, ultra: true } },
      {
        libelle: 'Pluton',
        detail: 'Le plus capable',
        v: { gratuit: false, plus: true, ultra: true },
      },
    ],
  },
  {
    titre: 'Ce que Six fait pour vous',
    lignes: [
      { libelle: 'Chat et Responsive', v: { gratuit: true, plus: true, ultra: true } },
      { libelle: 'Recherche sur le web', v: { gratuit: true, plus: true, ultra: true } },
      {
        libelle: 'Documents Word, Excel, PowerPoint',
        v: { gratuit: true, plus: true, ultra: true },
      },
      { libelle: 'Dictée et voix', v: { gratuit: true, plus: true, ultra: true } },
      {
        libelle: 'Cosinus',
        detail: 'Navigateur, fichiers, ordinateur',
        v: { gratuit: false, plus: true, ultra: true },
      },
      {
        libelle: 'Tâches confiées et planifiées',
        v: { gratuit: false, plus: true, ultra: 'Plus longues' },
      },
    ],
  },
  {
    titre: 'Connecteurs',
    lignes: [
      { libelle: 'Gmail, Agenda, Drive', v: { gratuit: false, plus: true, ultra: true } },
      { libelle: 'GitHub', v: { gratuit: false, plus: true, ultra: true } },
      { libelle: 'Notion, Slack, Canva', v: { gratuit: false, plus: true, ultra: true } },
      {
        libelle: 'En arrière-plan',
        detail: 'Tâches qui utilisent vos connecteurs',
        v: { gratuit: false, plus: false, ultra: true },
      },
    ],
  },
  {
    titre: 'Fichiers, mémoire et appareils',
    lignes: [
      {
        libelle: 'Fichiers joints',
        v: { gratuit: 'Légers', plus: 'Lourds', ultra: 'Très lourds' },
      },
      { libelle: 'Mémoire entre conversations', v: { gratuit: true, plus: true, ultra: true } },
      {
        libelle: 'Synchronisation sur vos appareils',
        v: { gratuit: false, plus: true, ultra: true },
      },
      {
        libelle: 'Environnements Cloud et partages',
        v: { gratuit: false, plus: true, ultra: true },
      },
      { libelle: 'App de bureau, Remote', v: { gratuit: true, plus: true, ultra: true } },
      { libelle: 'Nouveautés en avant-première', v: { gratuit: false, plus: false, ultra: true } },
    ],
  },
];

/** Les connecteurs (Gmail, GitHub…) : inclus dans Plus et Ultra. */
export const connecteursInclus = (f: ForfaitId) => f !== 'gratuit';

export function forfait(id: ForfaitId): Forfait {
  return FORFAITS.find((f) => f.id === id) ?? FORFAITS[0];
}

/** Prix affiché, selon que l'offre de lancement est ouverte. */
export function prixForfait(f: Forfait, periode: Periode, lancementOuvert: boolean): number {
  return lancementOuvert && f.lancement ? f.lancement[periode] : f.prix[periode];
}

/** Économie de l'annuel sur le mensuel, en pourcentage arrondi. */
export function economieAnnuelle(f: Forfait, lancementOuvert: boolean): number {
  const m = prixForfait(f, 'mois', lancementOuvert);
  return m ? Math.round((1 - prixForfait(f, 'an', lancementOuvert) / m) * 100) : 0;
}

/**
 * Coût réel d'une demande, en millièmes de dollar, d'après le modèle et les jetons réellement utilisés.
 * Prix publics par million de jetons (entrée / sortie), arrondis vers le haut : on ne sous-estime jamais un coût.
 * Moteur local : rien. Petits : 1 / 5 $. Moyens : 3 / 15 $. Opus : 5 / 25 $. Fable et tout modèle non reconnu :
 * 10 / 50 $. Les jetons relus depuis le cache sont comptés au prix plein (le vrai prix est 10 à 40 fois moindre).
 */
export function coutDemande(modele: string | undefined, entree: number, sortie: number): number {
  const m = (modele ?? '').toLowerCase();
  const [pe, ps] = /ollama|qwen|local|six-/.test(m)
    ? [0, 0]
    : /haiku|mini|nano|flash|lite|small|8b|7b|9b/.test(m)
      ? [1, 5]
      : /sonnet|venus|vénus|gpt-4o|medium/.test(m)
        ? [3, 15] // Sonnet 5.5 : 2 / 10 $ en vrai, compté 3 / 15 par prudence
        : /opus/.test(m)
          ? [5, 25] // Opus 5.5 : 4 / 20 $, Opus 5 : 5 / 25 $
          : // Fable (10 / 50 $) et tout modèle non reconnu : le tarif le plus cher connu.
            [10, 50];
  // $ par million de jetons → millièmes de dollar.
  return (entree * pe + sortie * ps) / 1000;
}

/**
 * Crédits d'utilisation (argent versé d'avance) : servent quand la limite du forfait est atteinte. Chaque demande
 * est déduite à son coût réel majoré de 50 % (frais de l'App Store et serveurs compris), sans abonnement.
 */
export const MARGE_CREDITS = 1.5;
export const PACKS_CREDITS = [5, 10, 25, 50] as const;
export type PackCredits = (typeof PACKS_CREDITS)[number];

/** Une analyse Responsive : petite demande Mercure, coût forfaitaire. */
export const COUT_ANALYSE = 2;

/** Décalage de la semaine propre à chaque compte (comme chez les grands assistants), entre 0 et 7 jours. */
export function decalageSemaine(cleHachee: string): number {
  const n = parseInt(cleHachee.slice(0, 8), 16) || 0;
  return (n % 168) * 3_600_000;
}

/** Début et fin de la semaine en cours pour ce décalage. */
export function semaineEnCours(
  decalage: number,
  maintenant = Date.now(),
): { index: number; fin: number } {
  const index = Math.floor((maintenant - decalage) / SEMAINE_MS);
  return { index, fin: (index + 1) * SEMAINE_MS + decalage };
}

export type EtatUsage = {
  forfait: ForfaitId;
  /** Sans limite : paiement pas encore ouvert (lancement). */
  sansLimite: boolean;
  session: { part: number; fin: number | null };
  semaine: { part: number; fin: number };
};

export function part(utilise: number, limite: number): number {
  return limite > 0 ? Math.min(100, Math.round((utilise / limite) * 100)) : 0;
}

/** « dans 3 h 12 min », « dans 25 min ». */
export function dans(fin: number, maintenant = Date.now()): string {
  const min = Math.max(1, Math.ceil((fin - maintenant) / 60_000));
  const h = Math.floor(min / 60);
  return h ? `dans ${h} h ${String(min % 60).padStart(2, '0')} min` : `dans ${min} min`;
}

/** « lundi à 14:00 ». */
export function jourEtHeure(fin: number): string {
  const d = new Date(fin);
  return `${d.toLocaleDateString('fr-FR', { weekday: 'long' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
