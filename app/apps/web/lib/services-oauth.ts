import { createHash, randomBytes } from 'node:crypto';
import { gmailConfigure, gmailRetour, ouvrir, sceller, cheminRetour } from './gmail-serveur';
import { lienConnecteur } from './supabase-serveur';
import { SERVICES, type ServiceOAuth } from './services-liste';

/**
 * Connexion directe aux services de la personne (03/12, demandé : « ce qu'on a fait pour Google, fais la même chose
 * pour Canva, Slack, GitHub, Notion… »). Même chemin que Google : la page du service s'ouvre, la personne accepte,
 * le service revient sur /api/oauth/retour. Sur iPhone / Android, fenêtre du système + ticket à usage unique.
 *
 * Une seule adresse de retour pour tous les services : <origine>/api/oauth/retour (le service voyage chiffré dans
 * `state`). Les jetons sont gardés chiffrés (AES-256-GCM, même clé que Google) dans six_connecteurs.
 * Chaque service doit avoir son application déclarée chez lui (identifiant et secret dans les variables du serveur,
 * voir CHANGEMENT-DE-DOMAINE.md) ; sans elles, Six dit simplement que le service n'est pas encore disponible.
 */

type Config = {
  autorisation: string;
  jeton: string;
  scopes: string;
  /** Slack : droits de la personne elle-même (user_scope), pour écrire en son nom. */
  scopesPersonne?: string;
  pkce: boolean;
  /** Identifiant et secret envoyés en en-tête Basic (Canva, Notion) plutôt que dans le corps. */
  basic: boolean;
  /** Notion : corps JSON. */
  json?: boolean;
  extra?: Record<string, string>;
  env: [string, string];
};

const CONFIG: Record<ServiceOAuth, Config> = {
  canva: {
    autorisation: 'https://www.canva.com/api/oauth/authorize',
    jeton: 'https://api.canva.com/rest/v1/oauth/token',
    scopes: 'design:content:write design:meta:read profile:read',
    pkce: true,
    basic: true,
    env: ['CANVA_CLIENT_ID', 'CANVA_CLIENT_SECRET'],
  },
  slack: {
    autorisation: 'https://slack.com/oauth/v2/authorize',
    jeton: 'https://slack.com/api/oauth.v2.access',
    scopes: '',
    scopesPersonne: 'chat:write channels:read groups:read',
    pkce: false,
    basic: false,
    env: ['SLACK_CLIENT_ID', 'SLACK_CLIENT_SECRET'],
  },
  notion: {
    autorisation: 'https://api.notion.com/v1/oauth/authorize',
    jeton: 'https://api.notion.com/v1/oauth/token',
    scopes: '',
    pkce: false,
    basic: true,
    json: true,
    extra: { owner: 'user' },
    env: ['NOTION_CLIENT_ID', 'NOTION_CLIENT_SECRET'],
  },
  github: {
    autorisation: 'https://github.com/login/oauth/authorize',
    jeton: 'https://github.com/login/oauth/access_token',
    scopes: 'repo',
    pkce: true,
    basic: false,
    env: ['GITHUB_OAUTH_CLIENT_ID', 'GITHUB_OAUTH_CLIENT_SECRET'],
  },
};

const identifiants = (s: ServiceOAuth) => {
  const [a, b] = CONFIG[s].env;
  return { client: process.env[a] || '', secret: process.env[b] || '' };
};

/** Adresse de retour commune : OAUTH_REDIRECT_URI, sinon la même origine que le retour Google. */
export function adresseRetour(): string {
  if (process.env.OAUTH_REDIRECT_URI) return process.env.OAUTH_REDIRECT_URI;
  try {
    return new URL('/api/oauth/retour', gmailRetour).href;
  } catch {
    return '';
  }
}

export function serviceConfigure(s: ServiceOAuth): boolean {
  const { client, secret } = identifiants(s);
  return Boolean(client && secret && gmailConfigure && adresseRetour());
}

export function servicesConfigures(): ServiceOAuth[] {
  return (Object.keys(SERVICES) as ServiceOAuth[]).filter(serviceConfigure);
}

export type EtatService = {
  id: string;
  service: ServiceOAuth;
  verifier: string;
  retour: string;
  fin: number;
  n: string;
  natif: boolean;
};

export function debutService(id: string, service: ServiceOAuth, retour = '', natif = false) {
  const c = CONFIG[service];
  const n = randomBytes(24).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const etat: EtatService = {
    id,
    service,
    verifier,
    retour: cheminRetour(retour),
    fin: Date.now() + 600000,
    n,
    natif,
  };
  const params = new URLSearchParams({
    client_id: identifiants(service).client,
    redirect_uri: adresseRetour(),
    response_type: 'code',
    state: sceller(JSON.stringify(etat), 'oauth-service'),
    ...(c.scopes ? { scope: c.scopes } : {}),
    ...(c.scopesPersonne ? { user_scope: c.scopesPersonne } : {}),
    ...(c.pkce
      ? {
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        }
      : {}),
    ...(c.extra ?? {}),
  });
  return { adresse: `${c.autorisation}?${params}`, cookie: n };
}

export function lireEtatService(state: string): EtatService | null {
  try {
    const e = JSON.parse(ouvrir(state, 'oauth-service')) as EtatService;
    return e.fin > Date.now() && e.service in SERVICES ? e : null;
  } catch {
    return null;
  }
}

export type JetonsService = {
  access: string;
  refresh?: string;
  /** Fin de validité (ms) quand le service en donne une (Canva : 4 heures). */
  expire?: number;
  /** Nom du compte ou de l'espace relié, pour l'afficher. */
  compte?: string;
};

async function demanderJetons(
  service: ServiceOAuth,
  params: Record<string, string>,
): Promise<JetonsService | null> {
  const c = CONFIG[service];
  const { client, secret } = identifiants(service);
  const entetes: Record<string, string> = { accept: 'application/json' };
  if (c.basic)
    entetes.authorization = 'Basic ' + Buffer.from(`${client}:${secret}`).toString('base64');
  const corpsParams = c.basic ? params : { client_id: client, client_secret: secret, ...params };
  let corps: string | URLSearchParams;
  if (c.json) {
    entetes['content-type'] = 'application/json';
    corps = JSON.stringify(corpsParams);
  } else corps = new URLSearchParams(corpsParams);
  const r = await fetch(c.jeton, {
    method: 'POST',
    headers: entetes,
    body: corps,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (service === 'slack') {
    const p = d.authed_user as { access_token?: string } | undefined;
    const equipe = d.team as { name?: string } | undefined;
    if (!d.ok || !p?.access_token) return null;
    return { access: p.access_token, compte: equipe?.name };
  }
  const access = typeof d.access_token === 'string' ? d.access_token : '';
  if (!r.ok || !access) return null;
  const compte =
    service === 'notion'
      ? typeof d.workspace_name === 'string'
        ? d.workspace_name
        : undefined
      : undefined;
  return {
    access,
    refresh: typeof d.refresh_token === 'string' ? d.refresh_token : undefined,
    expire: typeof d.expires_in === 'number' ? Date.now() + d.expires_in * 1000 : undefined,
    compte,
  };
}

export function echangerCode(service: ServiceOAuth, code: string, verifier: string) {
  return demanderJetons(service, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: adresseRetour(),
    ...(CONFIG[service].pkce ? { code_verifier: verifier } : {}),
  });
}

const contexte = (service: ServiceOAuth, id: string) => `oauth-${service}:${id}`;

export async function enregistrerService(id: string, service: ServiceOAuth, j: JetonsService) {
  await lienConnecteur(id, service, sceller(JSON.stringify(j), contexte(service, id)));
}

export async function oublierService(id: string, service: ServiceOAuth) {
  await lienConnecteur(id, service, null);
}

/** Jetons valides de la personne pour ce service (renouvelés si besoin), ou null s'il n'est pas relié. */
export async function jetonsDe(id: string, service: ServiceOAuth): Promise<JetonsService | null> {
  const chiffre = await lienConnecteur(id, service);
  if (!chiffre) return null;
  let j: JetonsService;
  try {
    j = JSON.parse(ouvrir(chiffre, contexte(service, id))) as JetonsService;
  } catch {
    return null;
  }
  if (j.expire && j.expire < Date.now() + 60_000) {
    if (!j.refresh) return null;
    const neuf = await demanderJetons(service, {
      grant_type: 'refresh_token',
      refresh_token: j.refresh,
    });
    if (!neuf) return null;
    j = { ...neuf, refresh: neuf.refresh ?? j.refresh, compte: j.compte };
    await enregistrerService(id, service, j);
  }
  return j;
}

/** Tickets de fin pour l'app native : 10 minutes, usage unique, rendus seulement au compte qui a commencé. */
const tickets = new Map<
  string,
  { id: string; service: ServiceOAuth; jetons: JetonsService; fin: number }
>();

export function creerTicketService(id: string, service: ServiceOAuth, jetons: JetonsService) {
  const maintenant = Date.now();
  for (const [k, v] of tickets) if (v.fin < maintenant) tickets.delete(k);
  const cle = randomBytes(32).toString('base64url');
  tickets.set(cle, { id, service, jetons, fin: maintenant + 600000 });
  return cle;
}

export function prendreTicketService(cle: string, id: string, service: ServiceOAuth) {
  const t = tickets.get(cle);
  if (!t || t.fin < Date.now() || t.id !== id || t.service !== service) return null;
  tickets.delete(cle);
  return t.jetons;
}
