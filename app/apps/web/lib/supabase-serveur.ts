import { CLE, URL_SUPABASE } from './supabase';

/**
 * Accès à Supabase depuis le serveur uniquement (routes /api) : vérifier le compte qui appelle, lire le premium,
 * enregistrer les paiements. La clé SUPABASE_SERVICE_ROLE_KEY contourne les règles d'accès : elle ne doit
 * JAMAIS arriver dans le navigateur (pas de NEXT_PUBLIC_) ni dans les logs.
 */

const env = (nom: string): string => (process.env[nom] ?? '').trim();

export type Utilisateur = { id: string; email: string; prenom: string; nom: string };

const cache = new Map<string, { u: Utilisateur | null; expire: number }>();
/**
 * Comptes déjà vérifiés par Supabase, gardés jusqu'à l'expiration de leur jeton : si Supabase est injoignable un
 * instant (réseau lent), la personne n'est pas renvoyée à « Connectez-vous » pour autant.
 */
const verifies = new Map<string, { u: Utilisateur; finJeton: number }>();

/** Fin de validité d'un jeton (champ exp), en ms ; 0 si illisible. Lu seulement, jamais cru sans vérification. */
function finDuJeton(jeton: string): number {
  try {
    const charge = JSON.parse(
      Buffer.from(jeton.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as {
      exp?: unknown;
    };
    return typeof charge.exp === 'number' ? charge.exp * 1000 : 0;
  } catch {
    return 0;
  }
}
const CACHE_MS = 60_000;

/** Compte connecté qui fait la requête (en-tête Authorization: Bearer <jeton Supabase>), ou null. */
export async function utilisateurDeRequete(req: Request): Promise<Utilisateur | null> {
  const entete = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(entete.trim());
  if (!m || !URL_SUPABASE || !CLE) return null;
  const jeton = m[1];
  const maintenant = Date.now();
  const connu = cache.get(jeton);
  if (connu && connu.expire > maintenant) return connu.u;

  let u: Utilisateur | null = null;
  try {
    // Deux essais (8 s puis 12 s) : un réseau lent ne doit pas se traduire par « Connectez-vous ».
    let res: Response | null = null;
    for (const delai of [8_000, 12_000]) {
      try {
        res = await fetch(`${URL_SUPABASE}/auth/v1/user`, {
          headers: { apikey: CLE, authorization: `Bearer ${jeton}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(delai),
        });
        if (res.status < 500) break;
      } catch (e) {
        if (delai === 12_000) throw e;
      }
    }
    if (!res) throw new Error('Supabase injoignable');
    if (res.ok) {
      const d = (await res.json()) as {
        id?: unknown;
        email?: unknown;
        user_metadata?: Record<string, unknown>;
      };
      if (typeof d.id === 'string') {
        const meta = d.user_metadata ?? {};
        const texte = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
        const complet = texte(meta.full_name) || texte(meta.name);
        u = {
          id: d.id,
          email: texte(d.email),
          prenom: texte(meta.prenom) || texte(meta.given_name) || complet.split(/\s+/)[0] || '',
          nom: texte(meta.family_name) || complet.split(/\s+/).slice(1).join(' '),
        };
      }
    }
  } catch {
    // Supabase injoignable : un compte déjà vérifié avec ce même jeton, encore valide, reste connecté.
    const deja = verifies.get(jeton);
    return deja && deja.finJeton > Date.now() ? deja.u : null;
  }
  if (cache.size > 5_000) cache.clear();
  cache.set(jeton, { u, expire: maintenant + CACHE_MS });
  if (u) {
    if (verifies.size > 5_000) verifies.clear();
    verifies.set(jeton, { u, finJeton: finDuJeton(jeton) });
  }
  return u;
}

export function adminDisponible(): boolean {
  return Boolean(URL_SUPABASE && env('SUPABASE_SERVICE_ROLE_KEY'));
}

function entetesAdmin(): Record<string, string> {
  const cle = env('SUPABASE_SERVICE_ROLE_KEY');
  const h: Record<string, string> = { apikey: cle, 'content-type': 'application/json' };
  // Ancienne clé service_role (JWT) : aussi dans Authorization. Nouvelle clé secrète (sb_secret_…) : apikey suffit.
  if (cle.startsWith('eyJ')) h.authorization = `Bearer ${cle}`;
  return h;
}

async function rest(chemin: string, init: RequestInit = {}): Promise<unknown> {
  if (!adminDisponible()) throw new Error('Supabase serveur non configuré');
  const res = await fetch(`${URL_SUPABASE}/rest/v1/${chemin}`, {
    ...init,
    headers: { ...entetesAdmin(), ...(init.headers as Record<string, string> | undefined) },
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  const texte = await res.text();
  return texte ? (JSON.parse(texte) as unknown) : null;
}

/** Compteur du forfait (setup_usage_forfait_supabase.sql) : clé hachée, null s'il n'existe pas encore. */
export async function lireUsageForfait(cle: string): Promise<{
  session_debut: number | null;
  session_somme: number;
  semaine_index: number;
  semaine_somme: number;
} | null> {
  const lignes = await rest(
    `usage_forfait?select=session_debut,session_somme,semaine_index,semaine_somme&cle=eq.${encodeURIComponent(cle)}`,
  );
  const l = Array.isArray(lignes) ? (lignes[0] as Record<string, unknown> | undefined) : undefined;
  if (!l) return null;
  return {
    session_debut:
      l.session_debut === null || l.session_debut === undefined ? null : Number(l.session_debut),
    session_somme: Number(l.session_somme) || 0,
    semaine_index: Number(l.semaine_index) || 0,
    semaine_somme: Number(l.semaine_somme) || 0,
  };
}

/** Ajoute une dépense au compteur du forfait, de façon atomique (fonction usage_forfait_ajouter). */
export async function ajouterUsageForfait(a: {
  cle: string;
  maintenant: number;
  cout: number;
  sessionMs: number;
  semaine: number;
}): Promise<void> {
  await rest('rpc/usage_forfait_ajouter', {
    method: 'POST',
    body: JSON.stringify({
      p_cle: a.cle,
      p_maintenant: a.maintenant,
      p_cout: a.cout,
      p_session_ms: a.sessionMs,
      p_semaine: a.semaine,
    }),
  });
}

/** Avis sur Six (page /avis) : une ligne dans la table avis (setup_avis_supabase.sql), écrite par le serveur. */
export async function enregistrerAvis(a: {
  user_id: string | null;
  note: number;
  message: string;
  plateforme: 'bureau' | 'web' | 'ios' | 'android';
  version: string;
}): Promise<void> {
  await rest('avis', {
    method: 'POST',
    headers: { prefer: 'return=minimal' },
    body: JSON.stringify(a),
  });
}

/** Date de fin du premium du compte, ou null s'il n'en a jamais eu. */
export async function finPremium(userId: string): Promise<Date | null> {
  return (await lirePremium(userId)).jusquA;
}

/**
 * Premium du compte : date de fin et forfait enregistré (plus, ultra, ultraplus ; setup_forfaits_supabase.sql).
 * Base pas encore à jour (colonne forfait absente) : la date seule, le forfait se déduit alors des paiements.
 */
export async function lirePremium(
  userId: string,
): Promise<{ jusquA: Date | null; forfait: string | null }> {
  const id = encodeURIComponent(userId);
  let lignes: unknown;
  try {
    lignes = await rest(`premium?select=jusqu_a,forfait&user_id=eq.${id}`);
  } catch {
    lignes = await rest(`premium?select=jusqu_a&user_id=eq.${id}`);
  }
  const l = Array.isArray(lignes)
    ? (lignes[0] as { jusqu_a?: unknown; forfait?: unknown } | undefined)
    : undefined;
  return {
    jusquA: typeof l?.jusqu_a === 'string' ? new Date(l.jusqu_a) : null,
    forfait: typeof l?.forfait === 'string' ? l.forfait : null,
  };
}

export type StatutPaiement = 'EN_ATTENTE' | 'REUSSI' | 'ECHOUE';

export type Paiement = {
  reference: string;
  user_id: string;
  offre: string;
  jours: number;
  montant: number;
  devise: string;
  canal: 'apple';
  operateur: string | null;
  statut: StatutPaiement;
  cree: string;
};

export async function creerPaiement(p: Omit<Paiement, 'statut' | 'cree'>): Promise<void> {
  await rest('paiements', {
    method: 'POST',
    headers: { prefer: 'return=minimal' },
    body: JSON.stringify(p),
  });
}

export async function lirePaiement(reference: string): Promise<Paiement | null> {
  const lignes = await rest(`paiements?select=*&reference=eq.${encodeURIComponent(reference)}`);
  return Array.isArray(lignes) && lignes[0] ? (lignes[0] as Paiement) : null;
}

/** Paiements du compte, du plus récent au plus ancien (Réglages → Facturation → Factures). */
export async function listerPaiements(userId: string): Promise<Paiement[]> {
  const lignes = await rest(
    `paiements?select=*&user_id=eq.${encodeURIComponent(userId)}&order=cree.desc&limit=36`,
  );
  return Array.isArray(lignes) ? (lignes as Paiement[]) : [];
}

/** Passe le paiement à REUSSI et prolonge le premium, une seule fois (fonction SQL activer_paiement). */
export async function activerPaiement(reference: string): Promise<void> {
  await rest('rpc/activer_paiement', {
    method: 'POST',
    body: JSON.stringify({ p_reference: reference }),
  });
}

/** Solde des crédits d'utilisation (millièmes de dollar) et choix de les utiliser (setup_credits_supabase.sql). */
export async function lireCreditsCompte(
  userId: string,
): Promise<{ solde: number; actif: boolean }> {
  const lignes = await rest(
    `credits?select=solde,actif&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
  );
  const l = Array.isArray(lignes) ? (lignes[0] as { solde?: unknown; actif?: unknown }) : undefined;
  return { solde: Math.max(0, Number(l?.solde) || 0), actif: l ? l.actif !== false : true };
}

/** Déduit un montant du solde, sans jamais passer sous zéro (fonction SQL depenser_credits). */
export async function depenserCreditsCompte(userId: string, montant: number): Promise<void> {
  await rest('rpc/depenser_credits', {
    method: 'POST',
    body: JSON.stringify({ p_user: userId, p_montant: montant }),
  });
}

/** Le compte laisse ses crédits servir une fois la limite atteinte, ou non. */
export async function reglerCreditsCompte(userId: string, actif: boolean): Promise<void> {
  await rest('credits?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, actif, maj: new Date().toISOString() }),
  });
}

/** Profil de facturation : adresse et numéro fiscal (setup_paiement_supabase.sql). */
export type ProfilFacturation = {
  nom: string;
  ligne1: string;
  ligne2: string;
  ville: string;
  region: string;
  code_postal: string;
  pays: string;
  telephone: string;
  numero_fiscal: string;
};

export async function lireProfilFacturation(userId: string): Promise<ProfilFacturation | null> {
  const lignes = await rest(
    `profils_facturation?select=nom,ligne1,ligne2,ville,region,code_postal,pays,telephone,numero_fiscal&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
  );
  return Array.isArray(lignes) && lignes[0] ? (lignes[0] as ProfilFacturation) : null;
}

export async function enregistrerProfilFacturation(
  userId: string,
  profil: ProfilFacturation,
): Promise<void> {
  await rest('profils_facturation?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, ...profil, maj: new Date().toISOString() }),
  });
}

// ---------- Sécurité des connexions (voir app/setup_securite_connexion_supabase.sql) ----------

const sha256 = async (texte: string): Promise<string> =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte))),
    (o) => o.toString(16).padStart(2, '0'),
  ).join('');

/** Identifiant de la session Supabase contenu dans un jeton (déjà vérifié par utilisateurDeRequete). */
export function sessionDuJeton(jeton: string): string | null {
  try {
    const charge = JSON.parse(
      Buffer.from(jeton.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { session_id?: unknown };
    return typeof charge.session_id === 'string' ? charge.session_id : null;
  } catch {
    return null;
  }
}

/**
 * Enregistre une connexion (appareil, méthode, session) et renvoie le jeton du lien de l'e-mail d'alerte.
 * « bloque » : cet appareil a déjà été bloqué depuis un e-mail d'alerte (la connexion doit être refusée).
 */
export async function enregistrerConnexion(c: {
  userId: string;
  appareil: string;
  nom: string;
  methode: string;
  sessionId: string | null;
}): Promise<{ jeton: string; bloque: boolean; nouvelle: boolean }> {
  const existant = (
    (await rest(
      `six_appareils?select=bloque,methode,session_id&user_id=eq.${encodeURIComponent(c.userId)}&appareil=eq.${encodeURIComponent(c.appareil)}`,
    )) as { bloque: boolean; methode: string; session_id: string | null }[]
  )?.[0];
  if (existant?.bloque) return { jeton: '', bloque: true, nouvelle: false };
  // Même session déjà connue : simple réenregistrement (pas une nouvelle connexion). Une méthode inconnue
  // (« Connexion ») ne remplace jamais celle déjà enregistrée : un appareil connecté par QR le reste.
  const nouvelle = !existant || !c.sessionId || existant.session_id !== c.sessionId;
  const methode = c.methode === 'Connexion' && existant?.methode ? existant.methode : c.methode;
  const jeton = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  await rest('six_appareils?on_conflict=user_id,appareil', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: c.userId,
      appareil: c.appareil,
      nom: c.nom.slice(0, 120),
      methode: methode.slice(0, 30),
      session_id: c.sessionId,
      jeton_hash: await sha256(jeton),
      confirme: false,
      derniere_connexion: new Date().toISOString(),
    }),
  });
  return { jeton, bloque: false, nouvelle };
}

/** Cet appareil a-t-il été bloqué depuis un e-mail d'alerte ? */
export async function appareilBloque(userId: string, appareil: string): Promise<boolean> {
  const lignes = (await rest(
    `six_appareils?select=bloque&user_id=eq.${encodeURIComponent(userId)}&appareil=eq.${encodeURIComponent(appareil)}`,
  )) as { bloque: boolean }[];
  return Boolean(lignes?.[0]?.bloque);
}

/** Réponse au lien de l'e-mail d'alerte : bloquer l'appareil (et couper sa session) ou confirmer. */
export async function repondreAlerte(
  jeton: string,
  bloquer: boolean,
): Promise<{ nom: string; methode: string; bloque: boolean } | null> {
  const lignes = (await rest('rpc/six_reponse_alerte', {
    method: 'POST',
    body: JSON.stringify({ p_jeton: jeton, p_bloquer: bloquer }),
  })) as { nom: string; methode: string; bloque: boolean }[];
  return lignes?.[0] ?? null;
}

/**
 * Connexion par code QR : l'appareil déjà connecté approuve la demande. Le serveur fabrique un jeton de connexion
 * à usage unique (lien magique, sans e-mail envoyé) que l'autre appareil récupère une seule fois.
 */
export async function approuverQr(
  demande: { id: string; secret: string },
  utilisateur: { id: string; email: string },
): Promise<'ok' | 'introuvable'> {
  if (!utilisateur.email) throw new Error('Compte sans adresse e-mail');
  const lien = await fetch(`${URL_SUPABASE}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: entetesAdmin(),
    body: JSON.stringify({ type: 'magiclink', email: utilisateur.email }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!lien.ok) throw new Error(`Supabase ${lien.status}`);
  const d = (await lien.json()) as {
    hashed_token?: string;
    properties?: { hashed_token?: string };
  };
  const tokenHash = d.properties?.hashed_token ?? d.hashed_token;
  if (!tokenHash) throw new Error('Jeton de connexion absent');
  const maj = (await rest(
    `six_connexions_qr?id=eq.${encodeURIComponent(demande.id)}&secret_hash=eq.${await sha256(demande.secret)}` +
      `&statut=eq.attente&expire_le=gt.${encodeURIComponent(new Date().toISOString())}`,
    {
      method: 'PATCH',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify({ statut: 'approuve', user_id: utilisateur.id, token_hash: tokenHash }),
    },
  )) as unknown[];
  return Array.isArray(maj) && maj.length ? 'ok' : 'introuvable';
}

// ---------- Appareils connectés (Réglages) ----------

export type AppareilCompte = {
  appareil: string;
  nom: string;
  methode: string;
  cree_le: string;
  derniere_connexion: string;
  connecte: boolean;
};

/** Appareils du compte (les plus récents d'abord), avec « connecte » : leur session existe encore. */
export async function listerAppareils(userId: string): Promise<AppareilCompte[]> {
  const lignes = await rest('rpc/six_appareils_lister', {
    method: 'POST',
    body: JSON.stringify({ p_user: userId }),
  });
  return Array.isArray(lignes) ? (lignes as AppareilCompte[]) : [];
}

/** Ses propres appareils, lus avec la session de la personne (sans clé d'administration) : lecture seule. */
export async function listerMesAppareils(jeton: string): Promise<AppareilCompte[]> {
  if (!URL_SUPABASE || !CLE || !jeton) return [];
  const res = await fetch(`${URL_SUPABASE}/rest/v1/rpc/six_mes_appareils`, {
    method: 'POST',
    headers: {
      apikey: CLE,
      authorization: `Bearer ${jeton}`,
      'content-type': 'application/json',
    },
    body: '{}',
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error('Liste des appareils indisponible.');
  const lignes: unknown = await res.json();
  return Array.isArray(lignes) ? (lignes as AppareilCompte[]) : [];
}

/** Déconnecte un appareil du compte (sa session est supprimée ; il n'est pas bloqué). */
export async function deconnecterAppareil(userId: string, appareil: string): Promise<boolean> {
  return (
    (await rest('rpc/six_appareil_deconnecter', {
      method: 'POST',
      body: JSON.stringify({ p_user: userId, p_appareil: appareil }),
    })) === true
  );
}

/**
 * La session d'un jeton existe-t-elle encore ? « fermee » : elle a été supprimée (déconnexion depuis un autre
 * appareil, « Déconnecter tous les autres », blocage) ; « inconnue » : Supabase injoignable (on ne déconnecte pas).
 */
export async function etatSession(jeton: string): Promise<'active' | 'fermee' | 'inconnue'> {
  if (!URL_SUPABASE || !CLE) return 'inconnue';
  try {
    const res = await fetch(`${URL_SUPABASE}/auth/v1/user`, {
      headers: { apikey: CLE, authorization: `Bearer ${jeton}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) return 'active';
    // Seule une session supprimée compte : un jeton expiré ou invalide (« bad_jwt ») se renouvelle tout seul.
    const d = (await res.json().catch(() => ({}))) as { error_code?: string };
    return d.error_code === 'session_not_found' ? 'fermee' : 'inconnue';
  } catch {
    return 'inconnue';
  }
}

/** Retire l'ordinateur de la liste « Ajouter un ordinateur » (l'appareil retiré n'y est plus proposé). */
export async function supprimerOrdinateur(userId: string, appareil: string): Promise<void> {
  await rest(
    `six_ordinateurs?proprietaire=eq.${encodeURIComponent(userId)}&appareil=eq.${encodeURIComponent(appareil)}`,
    { method: 'DELETE' },
  );
}

/** Dernière présence des ordinateurs du compte (« vu » de six_ordinateurs, mis à jour chaque minute). */
export async function presenceOrdinateurs(userId: string): Promise<Map<string, string>> {
  const lignes = (await rest(
    `six_ordinateurs?select=appareil,vu&proprietaire=eq.${encodeURIComponent(userId)}`,
  )) as { appareil: string; vu: string }[];
  return new Map((lignes ?? []).map((l) => [l.appareil, l.vu]));
}

/**
 * Le compte a-t-il un mot de passe ? (Un compte créé par Google, Apple ou code e-mail peut ne pas en avoir.)
 * Lu par six_compte_a_mot_de_passe (app/setup_appareils_egaux_supabase.sql) ; si la fonction n'est pas encore
 * installée : oui dès qu'un appareil s'est connecté par mot de passe.
 */
export async function compteAMotDePasse(userId: string, methodes: string[]): Promise<boolean> {
  try {
    const r = await rest('rpc/six_compte_a_mot_de_passe', {
      method: 'POST',
      body: JSON.stringify({ p_user: userId }),
    });
    if (typeof r === 'boolean') return r;
  } catch {
    /* fonction absente : repli ci-dessous */
  }
  return methodes.includes('Mot de passe');
}

/**
 * Vérifie le mot de passe du compte sans garder de session : connexion d'essai, puis cette session d'essai est
 * aussitôt fermée. Vrai seulement si le mot de passe est le bon.
 */
export async function verifierMotDePasse(email: string, motDePasse: string): Promise<boolean> {
  if (!URL_SUPABASE || !CLE || !email || !motDePasse) return false;
  const res = await fetch(`${URL_SUPABASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: CLE, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: motDePasse }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return false;
  const d = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (d.access_token)
    await fetch(`${URL_SUPABASE}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: CLE, authorization: `Bearer ${d.access_token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    }).catch(() => {});
  return Boolean(d.access_token);
}

/** Session enregistrée pour chaque appareil du compte (pour reconnaître l'appareil qui fait une demande). */
export async function sessionsDesAppareils(userId: string): Promise<Map<string, string | null>> {
  const lignes = (await rest(
    `six_appareils?select=appareil,session_id&user_id=eq.${encodeURIComponent(userId)}`,
  )) as { appareil: string; session_id: string | null }[];
  return new Map((lignes ?? []).map((l) => [l.appareil, l.session_id]));
}

// ---------- Lien entre le compte Six et l'application GitHub (table six_github, serveur seulement) ----------

export type LienGithub = { installation_id: number; login: string; relie_le: string };

export async function lireLienGithub(userId: string): Promise<LienGithub | null> {
  const lignes = (await rest(
    `six_github?select=installation_id,login,relie_le&user_id=eq.${encodeURIComponent(userId)}`,
  )) as LienGithub[];
  return lignes?.[0] ?? null;
}

export async function ecrireLienGithub(
  userId: string,
  installation: number,
  login: string,
): Promise<void> {
  await rest('six_github?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: userId,
      installation_id: installation,
      login: login.slice(0, 100),
      relie_le: new Date().toISOString(),
    }),
  });
}

export async function supprimerLienGithub(userId: string): Promise<void> {
  await rest(`six_github?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

// ---------- Lien entre le compte Six et Supabase (table six_supabase_liens, serveur seulement) ----------

/** Jeton d'accès Supabase chiffré (lib/supabase-lien.ts), ou null. */
export async function lireLienSupabase(userId: string): Promise<string | null> {
  const lignes = (await rest(
    `six_supabase_liens?select=jeton_chiffre&user_id=eq.${encodeURIComponent(userId)}`,
  )) as { jeton_chiffre: string }[];
  return lignes?.[0]?.jeton_chiffre ?? null;
}
export async function ecrireLienSupabase(userId: string, jetonChiffre: string): Promise<void> {
  await rest('six_supabase_liens?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: userId,
      jeton_chiffre: jetonChiffre,
      maj: new Date().toISOString(),
    }),
  });
}
/** Projet Supabase d'un environnement cloud de la personne (null : aucun). */
export async function modifierEnvironnementSupabase(
  userId: string,
  environnement: string,
  projet: string | null,
): Promise<void> {
  await rest(
    `cosinus_environnements?id=eq.${encodeURIComponent(environnement)}&user_id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ supabase_projet: projet }),
    },
  );
}
export async function supprimerLienSupabase(userId: string): Promise<void> {
  await rest(`six_supabase_liens?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

export async function lireLienGmail(id: string) {
  const lignes = (await rest('six_gmail?select=jeton&user_id=eq.' + encodeURIComponent(id))) as {
    jeton: string;
  }[];
  return lignes[0]?.jeton;
}
export async function ecrireLienGmail(id: string, jeton: string) {
  await rest('six_gmail?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: id, jeton }),
  });
}

export async function lienConnecteur(id: string, service: string, jeton?: string | null) {
  const filtre = `six_connecteurs?user_id=eq.${encodeURIComponent(id)}&service=eq.${encodeURIComponent(service)}`;
  if (jeton === undefined) {
    const lignes = (await rest(filtre + '&select=jeton')) as { jeton: string }[];
    return lignes[0]?.jeton;
  }
  if (jeton === null) {
    await rest(filtre, { method: 'DELETE' });
  } else {
    await rest('six_connecteurs?on_conflict=user_id,service', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: id, service, jeton }),
    });
  }
}

export async function supprimerLienGmail(id: string) {
  await rest('six_gmail?user_id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
}
