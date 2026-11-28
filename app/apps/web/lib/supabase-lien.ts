/**
 * Projet Supabase de la personne, relié à un environnement Cosinus : Six peut y appliquer du SQL, avec son accord.
 * Serveur seulement. Le jeton d'accès (supabase.com → Account → Access Tokens) est chiffré (SIX_CHIFFREMENT_CLE,
 * 32 octets en base64) avant d'être gardé, et n'est jamais renvoyé à la page.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const API = 'https://api.supabase.com/v1';

function cle(): Buffer {
  const k = Buffer.from(process.env.SIX_CHIFFREMENT_CLE || '', 'base64');
  if (k.length !== 32) throw new Error('Chiffrement non configuré (SIX_CHIFFREMENT_CLE).');
  return k;
}
export const lienSupabaseConfigure = () => {
  try {
    cle();
    return true;
  } catch {
    return false;
  }
};

export function sceller(texte: string, contexte: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cle(), iv);
  c.setAAD(Buffer.from(contexte));
  return Buffer.concat([iv, c.update(texte, 'utf8'), c.final(), c.getAuthTag()]).toString(
    'base64url',
  );
}
export function ouvrir(valeur: string, contexte: string): string {
  const b = Buffer.from(valeur, 'base64url');
  const d = createDecipheriv('aes-256-gcm', cle(), b.subarray(0, 12));
  d.setAAD(Buffer.from(contexte));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString();
}

export type ProjetSupabase = { ref: string; nom: string };

/** Les projets que le jeton voit (vérifie aussi que le jeton est bon). */
export async function projetsSupabase(jeton: string): Promise<ProjetSupabase[]> {
  const res = await fetch(`${API}/projects`, {
    headers: { authorization: `Bearer ${jeton}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error('Jeton Supabase refusé.');
  if (!res.ok) throw new Error('Supabase ne répond pas pour le moment.');
  const liste = (await res.json()) as { id?: string; ref?: string; name?: string }[];
  return liste
    .map((p) => ({ ref: String(p.ref ?? p.id ?? ''), nom: String(p.name ?? '') }))
    .filter((p) => /^[a-z]{20}$/.test(p.ref));
}

/** Exécute un script SQL dans le projet. Renvoie le résultat (lignes, coupées) en texte. */
export async function executerSql(jeton: string, projet: string, sql: string): Promise<string> {
  if (!/^[a-z]{20}$/.test(projet)) throw new Error('Projet Supabase invalide.');
  const res = await fetch(`${API}/projects/${projet}/database/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: sql }),
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  });
  const texte = await res.text();
  if (!res.ok) return `Erreur SQL : ${texte.slice(0, 2000)}`;
  return texte.length > 6000 ? texte.slice(0, 6000) + '… (coupé)' : texte || 'Succès.';
}
