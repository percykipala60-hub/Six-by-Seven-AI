import { clientKey } from './http';
import { achatsAppleDisponibles } from './achat-apple';
import {
  adminDisponible,
  lirePremium,
  listerPaiements,
  utilisateurDeRequete,
  type Utilisateur,
} from './supabase-serveur';
import {
  PACKS_CREDITS,
  montantCreditsValide,
  forfait as infosForfait,
  prixAnnuel,
  prixForfait,
  type ForfaitId,
} from './forfaits';

/**
 * Six Premium : un pass de 7 ou 30 jours, acheté par achat intégré Apple dans l'app iPhone (lib/achat-apple.ts).
 * Le premium lève les limites du jour, rédige avec le meilleur modèle et permet de copier sa mémoire sur le compte.
 */

const env = (nom: string): string => (process.env[nom] ?? '').trim();
const nombre = (nom: string, defaut: number): number => {
  const n = Number(env(nom));
  return env(nom) && Number.isFinite(n) && n >= 0 ? n : defaut;
};

export type OffreId =
  | '7j'
  | '30j'
  | 'plus-mois'
  | 'plus-an'
  | 'ultra-mois'
  | 'ultra-an'
  | 'ultraplus-mois'
  | 'ultraplus-an'
  /** Crédits : un montant en dollars (30, 50, 100 proposés, ou un montant libre à partir de 5). */
  | `credits-${number}`;
export type Offre = { id: OffreId; jours: number; montant: number; devise: string };

/** Prix réglables dans l'environnement du serveur (PREMIUM_PRIX_7J, PREMIUM_PRIX_30J, PREMIUM_DEVISE). */
export function offres(): Offre[] {
  const devise = env('PREMIUM_DEVISE').toUpperCase() || 'USD';
  return [
    { id: '7j', jours: 7, montant: nombre('PREMIUM_PRIX_7J', 3), devise },
    { id: '30j', jours: 30, montant: nombre('PREMIUM_PRIX_30J', 7), devise },
  ];
}

/** L'offre de lancement dure une semaine seulement. */
export const DUREE_LANCEMENT_MS = 7 * 86_400_000;

/**
 * Fenêtre de l'offre de lancement : 7 jours à partir de OFFRE_LANCEMENT_DEBUT (date ISO), ou les 7 jours qui
 * précèdent OFFRE_LANCEMENT_FIN si seule la fin est donnée. Jamais plus d'une semaine.
 */
export function fenetreLancement(): { debut: number; fin: number } | null {
  const debut = Date.parse(env('OFFRE_LANCEMENT_DEBUT'));
  if (Number.isFinite(debut)) return { debut, fin: debut + DUREE_LANCEMENT_MS };
  const fin = Date.parse(env('OFFRE_LANCEMENT_FIN'));
  return Number.isFinite(fin) ? { debut: fin - DUREE_LANCEMENT_MS, fin } : null;
}

export function lancementOuvert(maintenant = Date.now()): boolean {
  const f = fenetreLancement();
  return Boolean(f && maintenant >= f.debut && maintenant < f.fin);
}

/** Abonnements Plus et Ultra, mensuels ou annuels (montant payé à chaque échéance, en dollars). */
export function abonnements(lancement = lancementOuvert()): Offre[] {
  const liste: Offre[] = [];
  for (const id of ['plus', 'ultra', 'ultraplus'] as const) {
    const f = infosForfait(id);
    liste.push(
      { id: `${id}-mois`, jours: 31, montant: prixForfait(f, 'mois', lancement), devise: 'USD' },
      { id: `${id}-an`, jours: 366, montant: prixAnnuel(f, lancement), devise: 'USD' },
    );
  }
  return liste;
}

/** Crédits d'utilisation : un montant en dollars ajouté au solde, sans durée (aucun jour de forfait). */
export function packsCredits(): Offre[] {
  return PACKS_CREDITS.map((n) => ({ id: `credits-${n}`, jours: 0, montant: n, devise: 'USD' }));
}

export const estCredits = (id: string) => id.startsWith('credits-');

export function offre(id: unknown): Offre | null {
  // Montant libre (« Autre ») : credits-<dollars>, nombre entier à partir de CREDITS_MIN.
  const libre = typeof id === 'string' ? /^credits-([1-9]\d{0,6})$/.exec(id) : null;
  if (libre && montantCreditsValide(Number(libre[1])))
    return { id: id as OffreId, jours: 0, montant: Number(libre[1]), devise: 'USD' };
  return [...offres(), ...abonnements(), ...packsCredits()].find((o) => o.id === id) ?? null;
}

/** Forfait qu'active une offre : les anciens pass de 7 et 30 jours valent Plus. */
export function forfaitDeLOffre(id: string): ForfaitId {
  return id.startsWith('ultraplus') ? 'ultraplus' : id.startsWith('ultra') ? 'ultra' : 'plus';
}

/** Limites gratuites par jour (0 = pas de limite). */
export function limitesGratuites() {
  return {
    analyses: nombre('GRATUIT_ANALYSES_JOUR', 5),
    messages: nombre('GRATUIT_MESSAGES_SEVEN_JOUR', 20),
  };
}

export const MESSAGE_LIMITE = {
  analyses:
    "Vous avez utilisé vos analyses gratuites d'aujourd'hui. Passez à Six Premium (Réglages > Facturation) ou revenez demain.",
  messages:
    "Vous avez utilisé vos messages gratuits avec Six pour aujourd'hui. Passez à Six Premium (Réglages > Facturation) ou revenez demain.",
};

/** Un moyen de paiement est ouvert : les achats intégrés Apple (app iPhone) et la clé secrète Supabase. */
export function paiementDisponible(): boolean {
  return adminDisponible() && achatsAppleDisponibles();
}

/** Achats intégrés Apple ouverts (app iPhone seulement). */
export function appleOuvert(): boolean {
  return adminDisponible() && achatsAppleDisponibles();
}

/**
 * Premium en veille : tant qu'aucun paiement n'est configuré sur le serveur (achats Apple et clé secrète
 * Supabase), personne ne peut payer. On ne limite alors personne : pas de limites du jour, meilleur modèle pour
 * tous, et l'entrée Six Premium est cachée dans l'app. Voir docs/premium.md pour le lancement.
 */
export function premiumEnVeille(): boolean {
  return !paiementDisponible();
}

export type Appelant = {
  utilisateur: Utilisateur | null;
  premium: boolean;
  jusquA: Date | null;
  /** Pas de limites et meilleur modèle : premium actif, ou premium en veille (personne ne peut payer). */
  illimite: boolean;
  /** Clé des compteurs du jour : le compte s'il est connecté, sinon l'adresse. */
  cle: string;
  /** Forfait en cours : Gratuit, ou Plus / Ultra selon le dernier paiement encore actif. */
  forfait: ForfaitId;
  /** Adresse réseau de la demande ('direct' si inconnue) : les comptes gratuits d'une adresse partagent un plafond. */
  adresse: string;
};

/** Qui appelle, et a-t-il le premium ? Une panne de Supabase compte comme « pas de premium ». */
export async function appelant(req: Request): Promise<Appelant> {
  const utilisateur = await utilisateurDeRequete(req);
  let jusquA: Date | null = null;
  let forfaitEnregistre: string | null = null;
  if (utilisateur && adminDisponible()) {
    try {
      ({ jusquA, forfait: forfaitEnregistre } = await lirePremium(utilisateur.id));
    } catch {
      console.error('[premium] lecture du premium impossible');
    }
  }
  const premium = Boolean(jusquA && jusquA.getTime() > Date.now());
  let forfait: ForfaitId = 'gratuit';
  // Forfait écrit à côté du premium (setup_forfaits_supabase.sql) : il fait foi. Sinon, celui du dernier paiement.
  if (
    premium &&
    (forfaitEnregistre === 'plus' ||
      forfaitEnregistre === 'ultra' ||
      forfaitEnregistre === 'ultraplus')
  )
    forfait = forfaitEnregistre;
  else if (premium && utilisateur) {
    forfait = 'plus';
    try {
      const dernier = (await listerPaiements(utilisateur.id)).find(
        (p) => p.statut === 'REUSSI' && !estCredits(p.offre),
      );
      if (dernier) forfait = forfaitDeLOffre(dernier.offre);
    } catch {
      /* Plus par défaut */
    }
  }
  return {
    forfait,
    utilisateur,
    jusquA,
    premium,
    illimite: premium || premiumEnVeille(),
    cle: utilisateur ? `u:${utilisateur.id}` : `ip:${clientKey(req)}`,
    adresse: clientKey(req),
  };
}
