import { adminDisponible, lireCreditsCompte, depenserCreditsCompte } from './supabase-serveur';
import { premiumEnVeille, type Appelant } from './premium';
import { limiteAtteinte } from './usage-forfait';
import { MARGE_CREDITS } from './forfaits';

/**
 * Crédits d'utilisation : de l'argent versé d'avance, en dollars. Quand la limite du forfait (session ou semaine)
 * est atteinte, Six continue en déduisant chaque demande du solde, à son coût réel. Le solde est gardé en
 * millièmes de dollar dans la table `credits` (setup_credits_supabase.sql) ; seul le serveur l'écrit.
 */

export type EtatCredits = { solde: number; actif: boolean };

/** Solde du compte (millièmes de dollar) ; une panne ou une table absente compte comme « pas de crédits ». */
export async function lireCredits(userId: string): Promise<EtatCredits> {
  if (!adminDisponible()) return { solde: 0, actif: true };
  try {
    return await lireCreditsCompte(userId);
  } catch {
    return { solde: 0, actif: true };
  }
}

/** Prix facturé sur le solde pour un coût réel donné (millièmes de dollar). */
export const prixCredits = (coutReel: number) => coutReel * MARGE_CREDITS;

export type Acces = { ok: true; credits: boolean } | { ok: false; message: string };

/**
 * La demande peut-elle commencer ? D'abord le forfait ; une fois sa limite atteinte, les crédits du compte
 * (s'il en a et les laisse servir). Paiement pas encore ouvert : tout passe.
 */
export async function autoriserDemande(a: Appelant, maintenant = Date.now()): Promise<Acces> {
  if (premiumEnVeille()) return { ok: true, credits: false };
  const limite = await limiteAtteinte(a.cle, a.forfait, maintenant);
  if (!limite) return { ok: true, credits: false };
  if (a.utilisateur) {
    const c = await lireCredits(a.utilisateur.id);
    if (c.actif && c.solde > 0) return { ok: true, credits: true };
    if (!c.actif && c.solde > 0)
      return {
        ok: false,
        message: `${limite} Vous pouvez aussi activer vos crédits d’utilisation (Réglages → Facturation).`,
      };
  }
  return {
    ok: false,
    message: `${limite} Ou ajoutez des crédits d’utilisation pour continuer tout de suite.`,
  };
}

/** Déduit une demande du solde. Ne lève jamais : un solde mal noté ne bloque pas la réponse en cours. */
export async function depenserCredits(userId: string, coutReel: number): Promise<void> {
  const prix = prixCredits(coutReel);
  if (!(prix > 0) || !Number.isFinite(prix)) return;
  try {
    await depenserCreditsCompte(userId, Math.round(prix * 1000) / 1000);
  } catch {
    console.error('[crédits] déduction impossible');
  }
}
