import {
  LIMITES,
  SESSION_MS,
  SEMAINE_MS,
  decalageSemaine,
  part,
  semaineEnCours,
  dans,
  jourEtHeure,
  type EtatUsage,
  type ForfaitId,
} from './forfaits';
import { adminDisponible, ajouterUsageForfait, lireUsageForfait } from './supabase-serveur';

/**
 * Compteurs de session (5 h après le premier message) et de semaine (jour fixe par compte), en millièmes de
 * dollar de coût réel. Gardés par Upstash Redis s'il est configuré, sinon dans Supabase (table usage_forfait,
 * setup_usage_forfait_supabase.sql), sinon en mémoire du serveur (développement : remis à zéro au redémarrage).
 * La clé est hachée : ni l'identifiant du compte ni l'adresse ne sont stockés en clair.
 */

const env = (nom: string): string => (process.env[nom] ?? '').trim();

type Session = { debut: number; somme: number };
const sessions = new Map<string, Session>();
const semaines = new Map<string, number>();

async function hacher(texte: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(d), (o) => o.toString(16).padStart(2, '0')).join('');
}

async function cles(cleAppelant: string, maintenant: number) {
  const h = await hacher(`${env('RATE_LIMIT_HASH_SECRET') || 'six-quotas'}:${cleAppelant}`);
  const semaine = semaineEnCours(decalageSemaine(h), maintenant);
  return {
    hache: h,
    indexSemaine: semaine.index,
    session: `six:usage:session:${h}`,
    semaine: `six:usage:semaine:${semaine.index}:${h}`,
    finSemaine: semaine.fin,
  };
}

async function redis(commandes: unknown[][]): Promise<unknown[] | null> {
  const url = env('UPSTASH_REDIS_REST_URL');
  const jeton = env('UPSTASH_REDIS_REST_TOKEN');
  if (!url || !jeton) return null;
  const res = await fetch(`${new URL(url).origin}/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
    body: JSON.stringify(commandes),
    cache: 'no-store',
    signal: AbortSignal.timeout(3_000),
  });
  if (!res.ok) throw new Error('Compteur partagé indisponible');
  return ((await res.json()) as { result?: unknown }[]).map((r) => r?.result);
}

// Session : remise à zéro si elle a plus de 5 heures, puis ajout ; semaine : ajout simple.
const SCRIPT_AJOUT = `
local d = tonumber(redis.call("HGET", KEYS[1], "d") or "0")
local now = tonumber(ARGV[1])
if d == 0 or now - d >= tonumber(ARGV[3]) then
  redis.call("DEL", KEYS[1]); redis.call("HSET", KEYS[1], "d", ARGV[1]); d = now
end
local s = redis.call("HINCRBYFLOAT", KEYS[1], "s", ARGV[2])
redis.call("PEXPIRE", KEYS[1], ARGV[3])
local w = redis.call("INCRBYFLOAT", KEYS[2], ARGV[2])
redis.call("PEXPIRE", KEYS[2], ARGV[4])
return {tostring(d), tostring(s), tostring(w)}`;

type Lecture = { session: Session | null; semaine: number; finSemaine: number };

async function lire(cleAppelant: string, maintenant = Date.now()): Promise<Lecture> {
  const k = await cles(cleAppelant, maintenant);
  let session: Session | null = null;
  let semaine: number;
  const r = await redis([
    ['HMGET', k.session, 'd', 's'],
    ['GET', k.semaine],
  ]);
  if (r) {
    const [d, s] = (r[0] as (string | null)[] | null) ?? [];
    if (d) session = { debut: Number(d), somme: Number(s) || 0 };
    semaine = Number(r[1] ?? 0) || 0;
  } else if (adminDisponible()) {
    const l = await lireUsageForfait(k.hache);
    if (l?.session_debut) session = { debut: l.session_debut, somme: l.session_somme };
    semaine = l && l.semaine_index === k.indexSemaine ? l.semaine_somme : 0;
  } else {
    session = sessions.get(k.session) ?? null;
    semaine = semaines.get(k.semaine) ?? 0;
  }
  if (session && maintenant - session.debut >= SESSION_MS) session = null;
  return { session, semaine, finSemaine: k.finSemaine };
}

/** Ajoute le coût réel d'une demande. Une panne du compteur ne bloque jamais la réponse. */
export async function consommer(
  cleAppelant: string,
  cout: number,
  maintenant = Date.now(),
): Promise<void> {
  if (!(cout > 0) || !Number.isFinite(cout)) return;
  try {
    const k = await cles(cleAppelant, maintenant);
    const r = await redis([
      [
        'EVAL',
        SCRIPT_AJOUT,
        '2',
        k.session,
        k.semaine,
        String(maintenant),
        cout.toFixed(3),
        String(SESSION_MS),
        String(SEMAINE_MS + 86_400_000),
      ],
    ]);
    if (r) return;
    if (adminDisponible()) {
      await ajouterUsageForfait({
        cle: k.hache,
        maintenant,
        cout: Math.round(cout * 1000) / 1000,
        sessionMs: SESSION_MS,
        semaine: k.indexSemaine,
      });
      return;
    }
    const s = sessions.get(k.session);
    sessions.set(
      k.session,
      s && maintenant - s.debut < SESSION_MS
        ? { debut: s.debut, somme: s.somme + cout }
        : { debut: maintenant, somme: cout },
    );
    semaines.set(k.semaine, (semaines.get(k.semaine) ?? 0) + cout);
    if (sessions.size > 50_000) sessions.clear();
    if (semaines.size > 50_000) semaines.clear();
  } catch {
    console.error('[usage] compteur indisponible, coût non noté');
  }
}

/** État affiché dans Réglages → Utilisation : deux jauges en pourcentage et leur renouvellement. */
export async function etatUsage(
  cleAppelant: string,
  forfait: ForfaitId,
  sansLimite: boolean,
  maintenant = Date.now(),
): Promise<EtatUsage> {
  const l = LIMITES[forfait];
  let lecture: Lecture;
  try {
    lecture = await lire(cleAppelant, maintenant);
  } catch {
    lecture = { session: null, semaine: 0, finSemaine: maintenant + SEMAINE_MS };
  }
  return {
    forfait,
    sansLimite,
    session: {
      part: part(lecture.session?.somme ?? 0, l.session),
      fin: lecture.session ? lecture.session.debut + SESSION_MS : null,
    },
    semaine: { part: part(lecture.semaine, l.semaine), fin: lecture.finSemaine },
  };
}

/**
 * Ce qui reste avant la limite (millièmes de dollar) : le plus petit entre la session et la semaine. Une panne du
 * compteur ne bloque rien (Infinity : le plafond par tâche s'applique quand même, voir lib/budget-tache.ts).
 */
export async function resteForfait(
  cleAppelant: string,
  forfait: ForfaitId,
  maintenant = Date.now(),
  facteur = 1,
): Promise<number> {
  try {
    const l = await lire(cleAppelant, maintenant);
    return Math.max(
      0,
      Math.min(
        LIMITES[forfait].session * facteur - (l.session?.somme ?? 0),
        LIMITES[forfait].semaine * facteur - l.semaine,
      ),
    );
  } catch {
    return Infinity;
  }
}

/** Compteurs bruts (millièmes de dollar), pour la jauge en direct pendant une tâche. */
export async function compteursForfait(
  cleAppelant: string,
  forfait: ForfaitId,
  maintenant = Date.now(),
): Promise<{
  session: number;
  semaine: number;
  finSession: number | null;
  finSemaine: number;
} | null> {
  try {
    const l = await lire(cleAppelant, maintenant);
    return {
      session: l.session?.somme ?? 0,
      semaine: l.semaine,
      finSession: l.session ? l.session.debut + SESSION_MS : null,
      finSemaine: l.finSemaine,
    };
  } catch {
    return null;
  }
}

/**
 * Message de limite atteinte, ou null si la demande peut passer. Comme chez les grands assistants, la demande
 * en cours se termine toujours : la limite empêche seulement d'en commencer une nouvelle.
 */
export async function limiteAtteinte(
  cleAppelant: string,
  forfait: ForfaitId,
  maintenant = Date.now(),
  facteur = 1,
): Promise<string | null> {
  const l = {
    session: LIMITES[forfait].session * facteur,
    semaine: LIMITES[forfait].semaine * facteur,
  };
  let lecture: Lecture;
  try {
    lecture = await lire(cleAppelant, maintenant);
  } catch {
    return null;
  }
  const suite =
    forfait === 'gratuit'
      ? ' Passez à Plus pour continuer (Réglages → Facturation).'
      : forfait === 'plus'
        ? ' Passez à Ultra pour aller plus loin (Réglages → Facturation).'
        : forfait === 'ultra'
          ? ' Passez à Ultra+ pour ne plus avoir de limite de 5 heures (Réglages → Facturation).'
          : '';
  if (lecture.semaine >= l.semaine)
    return `Vous avez atteint la limite de la semaine. Elle se renouvelle ${jourEtHeure(lecture.finSemaine)}.${suite}`;
  if (lecture.session && lecture.session.somme >= l.session)
    return `Vous avez atteint la limite de cette session. Elle se renouvelle ${dans(lecture.session.debut + SESSION_MS, maintenant)}.${suite}`;
  return null;
}

/** Vide les compteurs en mémoire (tests). */
export function viderUsage(): void {
  sessions.clear();
  semaines.clear();
}

/**
 * Jauge en direct pendant une tâche : les compteurs sont lus une fois au départ, puis chaque dépense de la tâche
 * s'y ajoute sans relire le compteur partagé. Renvoie l'état à afficher pour une dépense donnée.
 */
export async function jaugeEnDirect(
  cleAppelant: string,
  forfait: ForfaitId,
  sansLimite: boolean,
  maintenant = Date.now(),
): Promise<(depense: number) => EtatUsage> {
  const c = (await compteursForfait(cleAppelant, forfait, maintenant)) ?? {
    session: 0,
    semaine: 0,
    finSession: null,
    finSemaine: maintenant + SEMAINE_MS,
  };
  const l = LIMITES[forfait];
  return (depense) => ({
    forfait,
    sansLimite,
    session: {
      part: part(c.session + depense, l.session),
      fin: c.finSession ?? (depense > 0 ? maintenant + SESSION_MS : null),
    },
    semaine: { part: part(c.semaine + depense, l.semaine), fin: c.finSemaine },
  });
}
