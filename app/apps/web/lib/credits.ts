import { adminDisponible, lireCreditsCompte, depenserCreditsCompte } from './supabase-serveur';
import type { Appelant } from './premium';
import { consommer, limiteAtteinte, resteForfait } from './usage-forfait';
import { COMPTES_GRATUITS_PAR_ADRESSE, MARGE_CREDITS } from './forfaits';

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
/** Compteur commun des comptes gratuits connectés depuis une même adresse (null si rien à partager). */
const cleAdresse = (a: Appelant) =>
  a.forfait === 'gratuit' && a.utilisateur && a.adresse && a.adresse !== 'direct'
    ? `adresse:${a.adresse}`
    : null;

export const MESSAGE_ADRESSE =
  'Les comptes gratuits utilisés depuis ce réseau ont atteint leur limite commune. Passez à Plus ou ajoutez des crédits d’utilisation pour continuer.';

export async function autoriserDemande(a: Appelant, maintenant = Date.now()): Promise<Acces> {
  // Les limites s'appliquent toujours, même pendant le lancement (décidé le 04/12) : à 100 %, Six s'arrête et
  // propose les crédits d'utilisation ou un forfait supérieur (CarteLimite).
  const commune = cleAdresse(a);
  const limite =
    (await limiteAtteinte(a.cle, a.forfait, maintenant)) ??
    (commune && (await limiteAtteinte(commune, 'gratuit', maintenant, COMPTES_GRATUITS_PAR_ADRESSE))
      ? MESSAGE_ADRESSE
      : null);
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

/** Note le coût d'une demande sur le compteur du compte et, pour un compte gratuit, sur celui de son adresse. */
export async function noterUsage(a: Appelant, coutReel: number): Promise<void> {
  const commune = cleAdresse(a);
  await Promise.all([consommer(a.cle, coutReel), commune ? consommer(commune, coutReel) : null]);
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

/**
 * Plafond d'une seule tâche (millièmes de dollar), quel que soit le forfait : une tâche ne peut jamais coûter plus que
 * ça d'un coup, même pendant le lancement (paiement pas encore ouvert, rien n'est bloqué) ou avec beaucoup de crédits.
 */
export const BUDGET_TACHE_MAX = 3000;

/**
 * Budget d'une tâche qui commence (millièmes de dollar de coût réel) : ce qui reste avant la limite du forfait
 * (session et semaine, et la limite commune de l'adresse pour un compte gratuit), ou le solde de crédits quand ce
 * sont eux qui paient ; jamais plus que BUDGET_TACHE_MAX. La boucle d'agent le vérifie avant chaque étape
 * (lib/agent/boucle.ts) : une seule demande ne peut plus vider le forfait d'un coup.
 */
export async function budgetTache(
  a: Appelant,
  acces: Acces,
  maintenant = Date.now(),
): Promise<number> {
  const plafond = Number(process.env.BUDGET_TACHE_MAX) || BUDGET_TACHE_MAX;
  if (!acces.ok) return 0;
  if (acces.credits && a.utilisateur) {
    const c = await lireCredits(a.utilisateur.id);
    return Math.min(plafond, Math.max(0, c.solde / MARGE_CREDITS));
  }
  const commune = cleAdresse(a);
  const [reste, resteCommun] = await Promise.all([
    resteForfait(a.cle, a.forfait, maintenant),
    commune
      ? resteForfait(commune, 'gratuit', maintenant, COMPTES_GRATUITS_PAR_ADRESSE)
      : Promise.resolve(Infinity),
  ]);
  return Math.min(plafond, reste, resteCommun);
}
