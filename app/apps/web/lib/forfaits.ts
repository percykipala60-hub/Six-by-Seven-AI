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

export const LIMITES: Record<ForfaitId, Limites> = {
  gratuit: { session: 85, semaine: 250 },
  plus: { session: 550, semaine: 2200 },
  ultra: { session: 1650, semaine: 6600 },
};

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
    accroche: 'Découvrir Six au quotidien',
    prix: { mois: 0, an: 0 },
    inclusTitre: 'Pour commencer :',
    avantages: [
      'Responsive : réponses proposées à vos messages',
      'Chat avec Mercure, le modèle rapide',
      'Dictée et lecture à voix haute',
      'Mémoire sur cet appareil',
      'Quelques tâches lourdes par semaine',
    ],
  },
  {
    id: 'plus',
    nom: 'Plus',
    accroche: 'Travailler, écrire et automatiser',
    prix: { mois: 15, an: 12 },
    lancement: { mois: 12, an: 10 },
    inclusTitre: 'Tout Gratuit, plus :',
    avantages: [
      'Environ 7 fois plus d’usage par session',
      'Vénus et Pluton, les modèles les plus capables',
      'Cosinus : l’agent qui navigue et travaille sur vos fichiers',
      'Connecteurs : Gmail, Agenda, Drive, GitHub, Notion, Slack, Canva',
      'Rapports Word et présentations prêts à envoyer',
      'Tâches planifiées',
      'Mémoire et projets sur tous vos appareils',
    ],
  },
  {
    id: 'ultra',
    nom: 'Ultra',
    accroche: 'Pour ceux qui confient tout à Six',
    prix: { mois: 49, an: 40 },
    inclusTitre: 'Tout Plus, plus :',
    avantages: [
      '3 fois l’usage de Plus, en session comme en semaine',
      'Vos connecteurs au travail en arrière-plan',
      'Tâches et fichiers beaucoup plus longs',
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

/** Tableau « Comparer les forfaits », par morceaux. */
export const COMPARAISON: { titre: string; lignes: LigneComparee[] }[] = [
  {
    titre: 'Usage',
    lignes: [
      { libelle: 'Par session de 5 heures', v: { gratuit: 'Base', plus: '× 7', ultra: '× 20' } },
      { libelle: 'Par semaine', v: { gratuit: 'Base', plus: '× 9', ultra: '× 26' } },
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
    titre: 'Espaces',
    lignes: [
      { libelle: 'Responsive', v: { gratuit: true, plus: true, ultra: true } },
      { libelle: 'Chat', v: { gratuit: true, plus: true, ultra: true } },
      {
        libelle: 'Cosinus',
        detail: 'Navigateur, fichiers, ordinateur',
        v: { gratuit: false, plus: true, ultra: true },
      },
      { libelle: 'Tâches planifiées', v: { gratuit: false, plus: true, ultra: 'Plus longues' } },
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
    titre: 'Documents',
    lignes: [
      { libelle: 'Rapports Word, présentations', v: { gratuit: false, plus: true, ultra: true } },
      { libelle: 'Fichiers joints', v: { gratuit: 'Petits', plus: true, ultra: 'Très longs' } },
      { libelle: 'Dictée et voix', v: { gratuit: true, plus: true, ultra: true } },
    ],
  },
  {
    titre: 'Mémoire et appareils',
    lignes: [
      { libelle: 'Mémoire sur l’appareil', v: { gratuit: true, plus: true, ultra: true } },
      { libelle: 'Sur tous vos appareils', v: { gratuit: false, plus: true, ultra: true } },
      { libelle: 'Cloud et partages', v: { gratuit: false, plus: true, ultra: true } },
      { libelle: 'App de bureau, Remote', v: { gratuit: true, plus: true, ultra: true } },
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
 * Moteur local : rien. Petits moteurs (Mercure) : presque rien. Grands moteurs (Pluton) : le plus cher.
 */
export function coutDemande(modele: string | undefined, entree: number, sortie: number): number {
  const m = (modele ?? '').toLowerCase();
  const [pe, ps] = /ollama|qwen|local|six-/.test(m)
    ? [0, 0]
    : /haiku|mini|nano|flash|lite|small|8b|7b|9b/.test(m)
      ? [1, 5]
      : /opus|fable|ultra|-pro\b|gpt-5(?!-mini)|o3|o1/.test(m)
        ? [5, 25]
        : [3, 15];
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
