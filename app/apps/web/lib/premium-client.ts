import { supabase } from './supabase';
import { identifiantAppareil } from './securite';
import type { EtatUsage, ForfaitId } from './forfaits';

/**
 * Côté app : prouver au serveur qui appelle (jeton de session Supabase), et lire l'état du premium.
 * Le jeton ne contient aucune conversation ; il permet seulement au serveur de reconnaître le compte.
 */

/** En-tête Authorization avec le jeton de la session, ou rien en mode invité. */
export async function entetesCompte(): Promise<Record<string, string>> {
  try {
    const sb = await supabase();
    const jeton = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
    // Appareil qui demande : les jetons utilisés sont comptés par appareil (Réglages → Appareils connectés).
    return jeton
      ? { authorization: `Bearer ${jeton}`, 'x-six-appareil': identifiantAppareil() }
      : {};
  } catch {
    return {};
  }
}

export type OffrePremium = {
  id:
    | '7j'
    | '30j'
    | 'plus-mois'
    | 'plus-an'
    | 'ultra-mois'
    | 'ultra-an'
    | 'ultraplus-mois'
    | 'ultraplus-an'
    | 'credits-5'
    | 'credits-10'
    | 'credits-25'
    | 'credits-50';
  jours: number;
  montant: number;
  devise: string;
};

export type Facture = {
  reference: string;
  numero: string;
  libelle: string;
  montant: number;
  devise: string;
  date: string;
};

export type EtatPremium = {
  connecte: boolean;
  premium: boolean;
  /** Forfait en cours (Gratuit, Plus ou Ultra). */
  forfait?: ForfaitId;
  jusquA: string | null;
  offres: OffrePremium[];
  /** Abonnements Plus et Ultra, mensuels et annuels. */
  abonnements?: OffrePremium[];
  /** Offre de lancement ouverte. */
  lancement?: boolean;
  /** Fin de l'offre de lancement (une semaine seulement). */
  lancementFin?: string | null;
  /** Limites de session et de semaine. */
  usage?: EtatUsage;
  factures?: Facture[];
  /** Moyen de paiement du dernier achat : 'apple' (App Store), plus tard la carte. */
  moyenPaiement?: 'apple' | 'carte' | null;
  /** Numéro fiscal du profil de facturation (affiché sur les factures). */
  numeroFiscal?: string | null;
  /** Crédits d'utilisation : solde en dollars, s'ils servent après la limite, montants à ajouter. */
  credits?: { solde: number; actif: boolean; packs: OffrePremium[] };
  limites: { analyses: number; messages: number };
  paiementDisponible: boolean;
  /** Achats intégrés Apple ouverts (app iPhone). */
  apple?: boolean;
  /** Paiement pas encore ouvert : pas de limites, l'entrée Six Premium est cachée. */
  veille: boolean;
  /** Utilisations du jour (analyses dans Responsive, messages dans Chat et Cosinus). */
  utilise?: { analyses: number; messages: number };
  /** Prochaine remise à zéro des compteurs (ISO). */
  remiseAZero?: string;
};

export async function lireEtatPremium(): Promise<EtatPremium | null> {
  try {
    const res = await fetch('/api/premium', { headers: await entetesCompte(), cache: 'no-store' });
    return res.ok ? ((await res.json()) as EtatPremium) : null;
  } catch {
    return null;
  }
}

/** Dans l'app Android ou iOS, on n'affiche pas d'achat : le paiement se fait sur le site (règles des stores). */
export async function dansAppNative(): Promise<boolean> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function prix(o: OffrePremium): string {
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: o.devise,
      maximumFractionDigits: o.devise === 'CDF' ? 0 : 2,
    }).format(o.montant);
  } catch {
    return `${o.montant} ${o.devise}`;
  }
}

export function dateFin(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Laisse (ou non) les crédits d'utilisation servir une fois la limite du forfait atteinte. */
export async function reglerCredits(actif: boolean): Promise<boolean> {
  try {
    const res = await fetch('/api/premium/credits', {
      method: 'POST',
      headers: { ...(await entetesCompte()), 'content-type': 'application/json' },
      body: JSON.stringify({ actif }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
