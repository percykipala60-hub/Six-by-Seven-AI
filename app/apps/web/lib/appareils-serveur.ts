import { randomInt, timingSafeEqual, createHash } from 'node:crypto';
import {
  champ,
  compter,
  ecrireValeur,
  hacherCle,
  lireChamps,
  lireValeur,
  supprimerValeur,
} from './stockage-court';
import { utilisateurDeRequete } from './supabase-serveur';

/**
 * Appareils du compte, côté serveur :
 * - code à 6 chiffres pour retirer un autre appareil (10 minutes, 5 essais, 5 envois par heure) ;
 * - « vu à » de chaque appareil (dernière demande à Six) ;
 * - jetons utilisés par chaque appareil ce mois-ci, sur le forfait unique du compte (Responsive, Chat et Cosinus) ;
 * - derniers retraits, visibles par tous les appareils du compte.
 */

const DIX_MINUTES = 600;
const HEURE = 3_600;
const QUARANTE_JOURS = 40 * 86_400;
export const ESSAIS_MAX = 5;
export const ENVOIS_HEURE = 5;

const empreinte = (code: string) => createHash('sha256').update(`six-retrait:${code}`).digest();
const mois = (d = new Date()) => d.toISOString().slice(0, 7);

type Demande = { h: string; moi: string; cibles: string[]; essais: number };

async function cleCode(userId: string) {
  return `six:retrait:${await hacherCle(userId)}`;
}

/** Nouveau code (remplace le précédent). Null : trop de codes demandés cette heure-ci. */
export async function creerCodeRetrait(
  userId: string,
  moi: string,
  cibles: string[],
): Promise<string | null> {
  const envois = await compter(`six:retrait-envois:${await hacherCle(userId)}`, HEURE);
  if (envois > ENVOIS_HEURE) return null;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const d: Demande = {
    h: empreinte(code).toString('hex'),
    moi,
    cibles: [...cibles].sort(),
    essais: 0,
  };
  await ecrireValeur(await cleCode(userId), JSON.stringify(d), DIX_MINUTES);
  return code;
}

export type VerdictCode = 'ok' | 'faux' | 'absent' | 'epuise';

/**
 * Le code est-il le bon pour CETTE demande (même appareil demandeur, mêmes appareils à retirer) ?
 * Chaque erreur compte ; au 5e essai raté, le code est détruit. Réussi : le code est détruit aussi (une seule fois).
 */
export async function verifierCodeRetrait(
  userId: string,
  moi: string,
  cibles: string[],
  code: string,
): Promise<VerdictCode> {
  const cle = await cleCode(userId);
  const brut = await lireValeur(cle);
  if (!brut) return 'absent';
  let d: Demande;
  try {
    d = JSON.parse(brut) as Demande;
  } catch {
    return 'absent';
  }
  const memeDemande =
    d.moi === moi && JSON.stringify(d.cibles) === JSON.stringify([...cibles].sort());
  const bon =
    /^\d{6}$/.test(code) &&
    timingSafeEqual(Buffer.from(d.h, 'hex'), empreinte(code)) &&
    memeDemande;
  if (bon) return 'ok';
  d.essais += 1;
  if (d.essais >= ESSAIS_MAX) {
    await supprimerValeur(cle);
    return 'epuise';
  }
  await ecrireValeur(cle, JSON.stringify(d), DIX_MINUTES);
  return 'faux';
}

/** Mauvais mot de passe avec le bon code : compte comme un essai raté (pas d'essais infinis du mot de passe). */
export async function echecRetrait(userId: string): Promise<void> {
  const cle = await cleCode(userId);
  const brut = await lireValeur(cle);
  if (!brut) return;
  const d = JSON.parse(brut) as Demande;
  d.essais += 1;
  if (d.essais >= ESSAIS_MAX) await supprimerValeur(cle);
  else await ecrireValeur(cle, JSON.stringify(d), DIX_MINUTES);
}

/** Après un retrait réussi : le code ne peut plus servir. */
export async function oublierCodeRetrait(userId: string): Promise<void> {
  await supprimerValeur(await cleCode(userId));
}

/* ---------- Vu à, jetons, retraits ---------- */

export async function noterVu(userId: string, appareil: string): Promise<void> {
  await champ(
    `six:vu:${await hacherCle(userId)}`,
    appareil,
    new Date().toISOString(),
    QUARANTE_JOURS,
  ).catch(() => {});
}

export async function lireVus(userId: string): Promise<Record<string, string>> {
  return lireChamps(`six:vu:${await hacherCle(userId)}`).catch(() => ({}));
}

/** Jetons d'une réponse, ajoutés au compteur de cet appareil pour le mois en cours. */
export async function noterJetonsAppareil(
  userId: string,
  appareil: string,
  n: number,
): Promise<void> {
  if (!Number.isSafeInteger(n) || n <= 0) return;
  await champ(`six:jetons:${mois()}:${await hacherCle(userId)}`, appareil, n, QUARANTE_JOURS).catch(
    () => {},
  );
}

export async function lireJetonsAppareils(userId: string): Promise<Record<string, number>> {
  const t = await lireChamps(`six:jetons:${mois()}:${await hacherCle(userId)}`).catch(
    () => ({}) as Record<string, string>,
  );
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Number(v) || 0]));
}

export type Retrait = { quand: string; cibles: string[]; depuis: string };

/** Garde les 10 derniers retraits du compte (30 jours), pour les montrer à tous ses appareils. */
export async function noterRetrait(userId: string, r: Retrait): Promise<void> {
  const cle = `six:retraits:${await hacherCle(userId)}`;
  const avant = await lireRetraits(userId);
  await ecrireValeur(cle, JSON.stringify([r, ...avant].slice(0, 10)), 30 * 86_400).catch(() => {});
}

export async function lireRetraits(userId: string): Promise<Retrait[]> {
  try {
    const v = await lireValeur(`six:retraits:${await hacherCle(userId)}`);
    const l = v ? (JSON.parse(v) as unknown) : [];
    return Array.isArray(l) ? (l as Retrait[]) : [];
  } catch {
    return [];
  }
}

/**
 * Compteur de jetons par appareil pour une requête (Chat, Cosinus, Responsive : un seul forfait par compte).
 * L'appareil vient de l'en-tête x-six-appareil (lib/premium-client.ts), le compte de la session. Note aussi « vu à ».
 */
export function surJetonsAppareil(req: Request): ((n: number) => void) | undefined {
  const appareil = req.headers.get('x-six-appareil') ?? '';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(appareil)) return undefined;
  const compte = utilisateurDeRequete(req).catch(() => null);
  void compte.then((u) => u && noterVu(u.id, appareil));
  return (n: number) => void compte.then((u) => u && noterJetonsAppareil(u.id, appareil, n));
}
