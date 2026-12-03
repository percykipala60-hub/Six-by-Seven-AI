import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Lien personnel vers la page de paiement (/paiement) : la même page pour tout le monde, ouverte dans le navigateur,
 * qui reconnaît le compte grâce à un jeton signé valable 15 minutes. Aucune donnée personnelle dans l'adresse :
 * seulement l'identifiant interne du compte, signé, et une date d'expiration.
 */

const DUREE_MS = 15 * 60_000;

function secret(): string {
  const s =
    process.env.PAIEMENT_LIEN_SECRET ||
    process.env.RATE_LIMIT_HASH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  return s.trim();
}

const signer = (corps: string) =>
  createHmac('sha256', `six-paiement:${secret()}`).update(corps).digest('base64url');

export function creerJetonPaiement(userId: string, maintenant = Date.now()): string | null {
  if (!secret()) return null;
  const corps = Buffer.from(JSON.stringify({ u: userId, e: maintenant + DUREE_MS })).toString(
    'base64url',
  );
  return `${corps}.${signer(corps)}`;
}

/** Identifiant du compte si le jeton est authentique et pas expiré, sinon null. */
export function lireJetonPaiement(jeton: unknown, maintenant = Date.now()): string | null {
  if (typeof jeton !== 'string' || !secret()) return null;
  const [corps, sig] = jeton.split('.');
  if (!corps || !sig) return null;
  const attendu = Buffer.from(signer(corps));
  const fourni = Buffer.from(sig);
  if (attendu.length !== fourni.length || !timingSafeEqual(attendu, fourni)) return null;
  try {
    const { u, e } = JSON.parse(Buffer.from(corps, 'base64url').toString('utf8')) as {
      u?: unknown;
      e?: unknown;
    };
    return typeof u === 'string' && typeof e === 'number' && e > maintenant ? u : null;
  } catch {
    return null;
  }
}
