/**
 * Forfaits de Six (Gratuit, Plus, Ultra) et leurs limites. Même principe que les grands assistants :
 * rien d'illimité, aucun compteur de messages, mais deux limites mesurées sur le coût réel de chaque demande :
 * une limite de session (renouvelée 5 heures après le premier message) et une limite par semaine (jour fixe).
 * Une question courte compte très peu, une longue tâche avec Pluton compte beaucoup.
 * Partagé par l'app et le serveur : aucune lecture d'environnement ici.
 */

export type ForfaitId = 'gratuit' | 'plus' | 'ultra' | 'ultraplus';
export type Periode = 'mois' | 'an';

/** Limites en millièmes de dollar de coût réel (1000 = 1 $). */
export type Limites = { session: number; semaine: number };

/**
 * Promesses affichées (multiples de Gratuit, ou de Plus pour Ultra). Les limites réelles ci-dessous donnent
 * toujours un peu plus que ces promesses : une marge de sécurité, vérifiée par les tests.
 */
export const PROMESSES = {
  plusSession: 8,
  plusSemaine: 8,
  ultraSurPlus: 3,
  ultraSemaine: 25,
  ultraplusSurUltra: 2,
  ultraplusSemaine: 50,
} as const;

/**
 * Ultra (49,99 $) est à Plus ce que le forfait à 100 $ des grands assistants est à leur forfait à 20 $, au prorata du
 * prix : jamais plus que le rapport de leurs prix, et une limite de 5 heures. Plus est fixé par la rentabilité (voir
 * PIRE_CAS) : même un abonné qui épuise chaque semaine sa limite, payé au plus bas, ne nous fait jamais perdre
 * d'argent ; toutes les 5 heures, Plus donne autant que les grands assistants au prorata du prix (environ 33 messages
 * Vénus). Un abonné moyen (environ 28 % de sa limite) nous laisse environ 7 $ par Apple et 13 $ par carte.
 */
export const LIMITES: Record<ForfaitId, Limites> = {
  gratuit: { session: 55, semaine: 164 },
  plus: { session: 450, semaine: 1340 },
  ultra: { session: 1405, semaine: 4185 },
  // Ultra+ (99,99 $, 2 fois le prix d'Ultra) : 2 fois Ultra chaque semaine, et pas de limite de 5 heures.
  ultraplus: { session: 8540, semaine: 8540 },
};

/**
 * Pire cas pour nous : Apple garde 30 % (pas le taux réduit), la TVA la plus haute (27 %) est comprise dans le
 * prix, l'abonné épuise sa limite chaque semaine (5 semaines entamées dans un mois de 31 jours, 54 dans une année)
 * et chaque demande est comptée au prix public arrondi vers le haut.
 */
export const PIRE_CAS = { commission: 0.3, tva: 0.27, semainesMois: 5, semainesAn: 54 } as const;
/** Ce qu'il nous reste au minimum par abonné et par mois, en dollars, même dans le pire cas : jamais de perte. */
export const PROFIT_MINIMUM = 0;

/** Ce qui nous reste par mois dans le pire cas, pour un prix et une période donnés (dollars). */
export function profitPireCas(id: ForfaitId, prixParMois: number, periode: Periode): number {
  const net = (prixParMois / (1 + PIRE_CAS.tva)) * (1 - PIRE_CAS.commission);
  const semaines = periode === 'mois' ? PIRE_CAS.semainesMois : PIRE_CAS.semainesAn / 12;
  return net - (LIMITES[id].semaine / 1000) * semaines;
}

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
  /**
   * Prix de l'offre de lancement (une semaine après la sortie, gardé tant que l'abonnement continue). Échelle :
   * tous les mensuels sont réduits ; en annuel, seulement Ultra et Ultra+ (Plus annuel réduit tombait à l'équilibre
   * exact dans le pire cas, Ultra et Ultra+ gardent une marge).
   */
  lancement?: Partial<Record<Periode, number>>;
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
    // Prix Apple (paliers de 0,99 $) : 14,99 $ par mois ; annuel : 11,99 $ par mois (143,88 $ par an), soit environ -20 %.
    prix: { mois: 14.99, an: 11.99 },
    inclusTitre: 'Tout Gratuit, plus :',
    avantages: [
      '8 fois plus d’usage toutes les 5 heures et chaque semaine',
      'Vénus et Pluton, nos modèles les plus capables',
      'Cosinus : l’agent qui navigue, remplit et travaille sur vos fichiers',
      'Tâches confiées et planifiées : Six avance pendant votre absence',
      'Connecteurs : Gmail, Agenda, Drive, GitHub, Notion, Slack, Canva',
      'Environnements Cloud et synchronisation sur tous vos appareils',
      'Fichiers plus lourds, conversations plus longues',
      'Documents et rapports de quelques pages au quotidien',
    ],
  },
  {
    id: 'ultra',
    nom: 'Ultra',
    accroche: 'Pour confier à Six vos plus longues journées',
    prix: { mois: 49.99, an: 42.49 },
    lancement: { mois: 44.99, an: 38.24 },
    inclusTitre: 'Tout Plus, plus :',
    avantages: [
      '3 fois l’usage de Plus, toutes les 5 heures et chaque semaine',
      'Longs documents : rapports de 20 pages et plus, longues recherches',
      'Tâches confiées beaucoup plus longues',
      'Vos connecteurs au travail en arrière-plan',
      'Priorité aux heures chargées',
      'Nouveautés en avant-première',
    ],
  },
  {
    id: 'ultraplus',
    nom: 'Ultra+',
    accroche: 'Pour ceux qui ne veulent jamais attendre',
    prix: { mois: 99.99, an: 84.99 },
    lancement: { mois: 89.99, an: 76.49 },
    inclusTitre: 'Tout Ultra, plus :',
    avantages: [
      'Aucune limite de 5 heures',
      '2 fois l’usage d’Ultra chaque semaine',
      'La plus haute priorité aux heures chargées',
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
        v: { gratuit: 'Limité', plus: '× 8', ultra: '× 25', ultraplus: 'Sans limite' },
      },
      {
        libelle: 'Chaque semaine',
        v: { gratuit: 'Limité', plus: '× 8', ultra: '× 25', ultraplus: '× 50' },
      },
      {
        libelle: 'Longs documents',
        detail: 'Rapport de 20 pages, longue recherche',
        v: { gratuit: false, plus: 'Quelques pages', ultra: true, ultraplus: true },
      },
      {
        libelle: 'Crédits d’utilisation',
        detail: 'Continuer une fois la limite atteinte',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Priorité aux heures chargées',
        v: { gratuit: false, plus: false, ultra: true, ultraplus: true },
      },
    ],
  },
  {
    titre: 'Modèles',
    lignes: [
      {
        libelle: 'Mercure',
        detail: 'Rapide',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Vénus',
        detail: 'Équilibré',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Pluton',
        detail: 'Le plus capable',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
    ],
  },
  {
    titre: 'Ce que Six fait pour vous',
    lignes: [
      {
        libelle: 'Chat et Responsive',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Recherche sur le web',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Documents Word, Excel, PowerPoint',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      { libelle: 'Dictée et voix', v: { gratuit: true, plus: true, ultra: true, ultraplus: true } },
      {
        libelle: 'Cosinus',
        detail: 'Navigateur, fichiers, ordinateur',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Tâches confiées et planifiées',
        v: { gratuit: false, plus: true, ultra: 'Plus longues', ultraplus: 'Plus longues' },
      },
    ],
  },
  {
    titre: 'Connecteurs',
    lignes: [
      {
        libelle: 'Gmail, Agenda, Drive',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      { libelle: 'GitHub', v: { gratuit: false, plus: true, ultra: true, ultraplus: true } },
      {
        libelle: 'Notion, Slack, Canva',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'En arrière-plan',
        detail: 'Tâches qui utilisent vos connecteurs',
        v: { gratuit: false, plus: false, ultra: true, ultraplus: true },
      },
    ],
  },
  {
    titre: 'Fichiers, mémoire et appareils',
    lignes: [
      {
        libelle: 'Fichiers joints',
        v: { gratuit: 'Légers', plus: 'Lourds', ultra: 'Très lourds', ultraplus: 'Très lourds' },
      },
      {
        libelle: 'Mémoire entre conversations',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Synchronisation sur vos appareils',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Environnements Cloud et partages',
        v: { gratuit: false, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'App de bureau, Remote',
        v: { gratuit: true, plus: true, ultra: true, ultraplus: true },
      },
      {
        libelle: 'Nouveautés en avant-première',
        v: { gratuit: false, plus: false, ultra: true, ultraplus: true },
      },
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
  return (lancementOuvert && f.lancement?.[periode]) || f.prix[periode];
}

/** Économie de l'annuel sur le mensuel, en pourcentage arrondi. */
/** Montant payé en une fois pour l'année (12 mois au prix annuel), arrondi au centime. */
export function prixAnnuel(f: Forfait, lancementOuvert: boolean): number {
  return Math.round(prixForfait(f, 'an', lancementOuvert) * 1200) / 100;
}

export function economieAnnuelle(f: Forfait, lancementOuvert: boolean): number {
  const m = prixForfait(f, 'mois', lancementOuvert);
  return m ? Math.round((1 - prixForfait(f, 'an', lancementOuvert) / m) * 100) : 0;
}

/**
 * Coût réel d'une demande, en millièmes de dollar, d'après le modèle et les jetons réellement utilisés.
 * Prix publics d'Anthropic par million de jetons (entrée / sortie), au vrai prix : les limites sont en dollars réels,
 * on ne compte donc ni plus (ce serait prendre sur le quota des gens) ni moins (on perdrait de l'argent).
 * Moteur local : rien. Haiku 5.5 : 0,10 / 0,50 $ (0,50 / 2,50 $ au-delà de 100 000 jetons d'entrée). Sonnet 5 et
 * 5.5 : 2 / 10 $. Opus 5.5 : 4 / 20 $. Opus 5 et plus anciens : 5 / 25 $. Fable 5.2 : 8 / 40 $. Tout modèle non
 * reconnu : le tarif le plus cher connu (10 / 50 $). Le cache est compté en amont (lib/ai.ts, lib/relais-agent.ts) :
 * relu à 0,1 fois, écrit à 1,25 fois (5 minutes) ou 2 fois (1 heure).
 * `promptBrut` : taille réelle de l'entrée (sans pondération du cache), pour le palier de Haiku 5.5.
 */
export function coutDemande(
  modele: string | undefined,
  entree: number,
  sortie: number,
  promptBrut = entree,
): number {
  const m = (modele ?? '').toLowerCase();
  const [pe, ps] = /ollama|qwen|local|six-/.test(m)
    ? [0, 0]
    : /claude-haiku-5/.test(m)
      ? promptBrut > 100_000
        ? [0.5, 2.5]
        : [0.1, 0.5]
      : /haiku|mini|nano|flash|lite|small|8b|7b|9b/.test(m)
        ? [1, 5]
        : /claude-sonnet-5/.test(m)
          ? [2, 10]
          : /sonnet|venus|vénus|gpt-4o|medium/.test(m)
            ? [3, 15]
            : /claude-opus-5-5/.test(m)
              ? [4, 20]
              : /opus/.test(m)
                ? [5, 25]
                : /claude-fable-5-2/.test(m)
                  ? [8, 40]
                  : // Autres Fable et tout modèle non reconnu : le tarif le plus cher connu.
                    [10, 50];
  // $ par million de jetons → millièmes de dollar.
  return (entree * pe + sortie * ps) / 1000;
}

/**
 * Crédits d'utilisation (argent versé d'avance) : servent quand la limite du forfait est atteinte. Chaque demande
 * est déduite à son coût réel multiplié par 2,5 : même après 30 % pour Apple et 27 % de TVA, il nous reste plus
 * que le coût (environ 0,15 $ par dollar de crédit). Sans abonnement.
 */
export const MARGE_CREDITS = 2.5;
/** Montants proposés (en dollars) ; « Autre » : la personne choisit le sien, à partir de CREDITS_MIN, sans plafond. */
export const PACKS_CREDITS = [30, 50, 100] as const;
export type PackCredits = (typeof PACKS_CREDITS)[number];
export const CREDITS_MIN = 5;
/** Garde-fou de saisie seulement (une faute de frappe), pas une limite voulue. */
export const CREDITS_SAISIE_MAX = 1_000_000;

/** Montant libre valide : un nombre entier de dollars, à partir de CREDITS_MIN. */
export function montantCreditsValide(n: unknown): n is number {
  return (
    typeof n === 'number' && Number.isInteger(n) && n >= CREDITS_MIN && n <= CREDITS_SAISIE_MAX
  );
}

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
