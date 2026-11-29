/**
 * Petites valeurs de courte durée côté serveur (codes de retrait d'appareil, « vu à », jetons par appareil) :
 * Upstash Redis s'il est configuré (partagé entre les serveurs), sinon la mémoire du serveur.
 * Les clés sont hachées : ni identifiant de compte ni adresse en clair.
 */

const env = (nom: string): string => (process.env[nom] ?? '').trim();

type Entree = { v: string | Record<string, string>; expire: number };
const memoire = new Map<string, Entree>();

export async function hacherCle(texte: string): Promise<string> {
  const sel = env('RATE_LIMIT_HASH_SECRET') || 'six-stockage';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sel}:${texte}`));
  return Array.from(new Uint8Array(d), (o) => o.toString(16).padStart(2, '0')).join('');
}

function redis(): { url: string; jeton: string } | null {
  const url = env('UPSTASH_REDIS_REST_URL');
  const jeton = env('UPSTASH_REDIS_REST_TOKEN');
  return url && jeton ? { url: new URL(url).origin, jeton } : null;
}

async function pipeline(commandes: (string | number)[][]): Promise<unknown[]> {
  const r = redis();
  if (!r) throw new Error('Stockage partagé non configuré');
  const res = await fetch(`${r.url}/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${r.jeton}`, 'content-type': 'application/json' },
    body: JSON.stringify(commandes),
    cache: 'no-store',
    signal: AbortSignal.timeout(3_000),
  });
  if (!res.ok) throw new Error('Stockage partagé indisponible');
  const d = (await res.json()) as { result?: unknown }[];
  return d.map((x) => x?.result);
}

function lireMemoire(cle: string): Entree | undefined {
  const e = memoire.get(cle);
  if (e && e.expire <= Date.now()) {
    memoire.delete(cle);
    return undefined;
  }
  return e;
}

function ranger() {
  if (memoire.size < 20_000) return;
  const t = Date.now();
  for (const [k, e] of memoire) if (e.expire <= t) memoire.delete(k);
  if (memoire.size >= 20_000) memoire.clear();
}

export async function ecrireValeur(cle: string, valeur: string, secondes: number): Promise<void> {
  if (redis()) {
    await pipeline([['SET', cle, valeur, 'EX', secondes]]);
    return;
  }
  ranger();
  memoire.set(cle, { v: valeur, expire: Date.now() + secondes * 1000 });
}

export async function lireValeur(cle: string): Promise<string | null> {
  if (redis()) {
    const [v] = await pipeline([['GET', cle]]);
    return typeof v === 'string' ? v : null;
  }
  const e = lireMemoire(cle);
  return typeof e?.v === 'string' ? e.v : null;
}

export async function supprimerValeur(cle: string): Promise<void> {
  if (redis()) {
    await pipeline([['DEL', cle]]);
    return;
  }
  memoire.delete(cle);
}

/** Compte +1 (avec durée de vie posée au premier). Renvoie le total. */
export async function compter(cle: string, secondes: number): Promise<number> {
  if (redis()) {
    const [n] = await pipeline([
      ['INCR', cle],
      ['EXPIRE', cle, secondes, 'NX'],
    ]);
    return typeof n === 'number' ? n : 0;
  }
  ranger();
  const e = lireMemoire(cle);
  const n = (typeof e?.v === 'string' ? Number(e.v) : 0) + 1;
  memoire.set(cle, { v: String(n), expire: e?.expire ?? Date.now() + secondes * 1000 });
  return n;
}

/** Champ d'un tableau associatif : ajoute « de » (nombre) ou remplace (texte). */
export async function champ(
  cle: string,
  nom: string,
  valeur: number | string,
  secondes: number,
): Promise<void> {
  if (redis()) {
    await pipeline([
      typeof valeur === 'number' ? ['HINCRBY', cle, nom, valeur] : ['HSET', cle, nom, valeur],
      ['EXPIRE', cle, secondes],
    ]);
    return;
  }
  ranger();
  const e = lireMemoire(cle);
  const t = (e && typeof e.v === 'object' ? e.v : {}) as Record<string, string>;
  t[nom] = typeof valeur === 'number' ? String(Number(t[nom] ?? 0) + valeur) : valeur;
  memoire.set(cle, { v: t, expire: Date.now() + secondes * 1000 });
}

export async function lireChamps(cle: string): Promise<Record<string, string>> {
  if (redis()) {
    const [v] = await pipeline([['HGETALL', cle]]);
    const t: Record<string, string> = {};
    if (Array.isArray(v))
      for (let i = 0; i + 1 < v.length; i += 2) t[String(v[i])] = String(v[i + 1]);
    return t;
  }
  const e = lireMemoire(cle);
  return e && typeof e.v === 'object' ? { ...e.v } : {};
}

export function viderStockageCourt(): void {
  memoire.clear();
}
