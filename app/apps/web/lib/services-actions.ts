import type { ServiceOAuth } from './services-liste';
import { nomDepot } from './services-liste';
import { lirePresentation } from './presentation';

/**
 * Actions faites pour la personne, avec SES jetons et seulement après son clic sur la carte :
 * Canva (présentation importée en vrai design), Slack (message), Notion (page), GitHub (dépôt).
 */

/** Le service refuse le jeton : il faut relier le compte de nouveau. */
export class ErreurAccesService extends Error {}

async function appel<T>(
  url: string,
  jeton: string,
  init: RequestInit & { entetes?: Record<string, string> } = {},
): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${jeton}`,
      accept: 'application/json',
      ...(init.entetes ?? {}),
    },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (r.status === 401) throw new ErreurAccesService('Accès refusé');
  const d = (await r.json().catch(() => ({}))) as T & { message?: string };
  if (!r.ok)
    throw new Error(typeof d.message === 'string' ? d.message.slice(0, 160) : `Erreur ${r.status}`);
  return d;
}

export type Resultat = { lien: string; nom: string };

// ---------- Canva : le .pptx de Six importé dans Canva (design modifiable) ----------
export async function creerCanva(jeton: string, source: string): Promise<Resultat> {
  const p = lirePresentation(source);
  if (!p) throw new Error('Présentation illisible.');
  const { pptxEnOctets } = await import('./pptx');
  const octets = await pptxEnOctets(p);
  const titre = (p.titre || 'Présentation').slice(0, 50);
  const meta = JSON.stringify({
    title_base64: Buffer.from(titre).toString('base64'),
    mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
  const d = await appel<{ job: { id: string } }>('https://api.canva.com/rest/v1/imports', jeton, {
    method: 'POST',
    body: Buffer.from(octets),
    entetes: { 'content-type': 'application/octet-stream', 'import-metadata': meta },
  });
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, i < 5 ? 1000 : 2000));
    const s = await appel<{
      job: {
        status: string;
        result?: { designs?: { title?: string; urls?: { edit_url?: string } }[] };
        error?: { message?: string };
      };
    }>(`https://api.canva.com/rest/v1/imports/${encodeURIComponent(d.job.id)}`, jeton);
    if (s.job.status === 'success') {
      const design = s.job.result?.designs?.[0];
      const lien = design?.urls?.edit_url ?? '';
      if (!lien.startsWith('https://')) throw new Error('Canva n’a pas renvoyé le design.');
      return { lien, nom: design?.title || titre };
    }
    if (s.job.status === 'failed')
      throw new Error(s.job.error?.message || 'Import refusé par Canva.');
  }
  throw new Error('Canva met trop de temps. Regardez dans vos designs dans quelques instants.');
}

// ---------- Slack : message dans un canal, au nom de la personne ----------
export async function envoyerSlack(jeton: string, canal: string, texte: string): Promise<Resultat> {
  const nom = canal.trim().replace(/^#/, '');
  if (!nom || !texte.trim()) throw new Error('Canal ou message manquant.');
  const slack = async <T>(methode: string, corps?: object) => {
    const d = await appel<T & { ok: boolean; error?: string }>(
      `https://slack.com/api/${methode}`,
      jeton,
      corps
        ? {
            method: 'POST',
            body: JSON.stringify(corps),
            entetes: { 'content-type': 'application/json; charset=utf-8' },
          }
        : {},
    );
    if (!d.ok) {
      if (d.error === 'invalid_auth' || d.error === 'token_revoked')
        throw new ErreurAccesService(d.error);
      throw new Error(
        d.error === 'channel_not_found'
          ? `Canal « ${nom} » introuvable.`
          : d.error === 'not_in_channel'
            ? `Vous n’êtes pas dans le canal « ${nom} ».`
            : `Slack refuse : ${d.error}`,
      );
    }
    return d;
  };
  let id = /^[CG][A-Z0-9]{6,}$/.test(nom) ? nom : '';
  let curseur = '';
  for (let page = 0; !id && page < 5; page++) {
    const l = await slack<{
      channels: { id: string; name: string }[];
      response_metadata?: { next_cursor?: string };
    }>(
      `conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=500${curseur ? `&cursor=${encodeURIComponent(curseur)}` : ''}`,
    );
    id = l.channels.find((c) => c.name.toLowerCase() === nom.toLowerCase())?.id ?? '';
    curseur = l.response_metadata?.next_cursor ?? '';
    if (!curseur) break;
  }
  if (!id) throw new Error(`Canal « ${nom} » introuvable.`);
  const r = await slack<{ channel: string; ts: string }>('chat.postMessage', {
    channel: id,
    text: texte.slice(0, 39000),
  });
  const lien = await slack<{ permalink: string }>(
    `chat.getPermalink?channel=${encodeURIComponent(r.channel)}&message_ts=${encodeURIComponent(r.ts)}`,
  )
    .then((p) => p.permalink)
    .catch(() => '');
  return { lien: lien.startsWith('https://') ? lien : '', nom: `#${nom}` };
}

// ---------- Notion : une page sous une page que la personne a partagée avec Six ----------
type Bloc = Record<string, unknown>;
const texteRiche = (t: string) =>
  t
    .match(/[\s\S]{1,1900}/g)
    ?.map((m) => ({ type: 'text', text: { content: m.replace(/\*\*/g, '') } })) ?? [];

export function blocsNotion(md: string): Bloc[] {
  const blocs: Bloc[] = [];
  for (const brute of md.replace(/\r\n/g, '\n').split('\n')) {
    const l = brute.trimEnd();
    if (!l.trim()) continue;
    const t = /^(#{1,3})\s+(.*)$/.exec(l);
    const puce = /^\s*[-*•]\s+(.*)$/.exec(l);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(l);
    const [type, contenu] = t
      ? [`heading_${t[1].length}`, t[2]]
      : puce
        ? ['bulleted_list_item', puce[1]]
        : num
          ? ['numbered_list_item', num[1]]
          : ['paragraph', l];
    blocs.push({ object: 'block', type, [type]: { rich_text: texteRiche(contenu) } });
  }
  return blocs.slice(0, 100);
}

export async function creerNotion(jeton: string, md: string): Promise<Resultat> {
  const lignes = md.replace(/\r\n/g, '\n').split('\n');
  const premier = lignes.findIndex((l) => /^#\s+/.test(l));
  const titre = (premier >= 0 ? lignes[premier].replace(/^#\s+/, '') : 'Page de Six').slice(0, 200);
  const reste = premier >= 0 ? lignes.filter((_, i) => i !== premier).join('\n') : md;
  const entetes = { 'notion-version': '2022-06-28', 'content-type': 'application/json' };
  const r = await appel<{ results: { id: string }[] }>('https://api.notion.com/v1/search', jeton, {
    method: 'POST',
    body: JSON.stringify({ filter: { property: 'object', value: 'page' }, page_size: 1 }),
    entetes,
  });
  const parent = r.results[0]?.id;
  if (!parent)
    throw new Error(
      'Aucune page Notion partagée avec Six. Reliez Notion de nouveau et choisissez au moins une page.',
    );
  const page = await appel<{ url: string }>('https://api.notion.com/v1/pages', jeton, {
    method: 'POST',
    body: JSON.stringify({
      parent: { page_id: parent },
      properties: { title: { title: texteRiche(titre) } },
      children: blocsNotion(reste),
    }),
    entetes,
  });
  return { lien: page.url, nom: titre };
}

// ---------- GitHub : dépôt sur le compte de la personne ----------
export async function creerDepot(
  jeton: string,
  nom: string,
  description: string,
  prive: boolean,
  readme: string,
): Promise<Resultat> {
  const n = nomDepot(nom);
  if (!n) throw new Error('Nom de dépôt invalide.');
  const entetes = {
    'content-type': 'application/json',
    accept: 'application/vnd.github+json',
    'user-agent': 'Six',
  };
  const d = await appel<{ full_name: string; html_url: string }>(
    'https://api.github.com/user/repos',
    jeton,
    {
      method: 'POST',
      body: JSON.stringify({ name: n, description: description.slice(0, 300), private: prive }),
      entetes,
    },
  );
  if (readme.trim())
    await appel(`https://api.github.com/repos/${d.full_name}/contents/README.md`, jeton, {
      method: 'PUT',
      body: JSON.stringify({
        message: 'README créé par Six',
        content: Buffer.from(readme).toString('base64'),
      }),
      entetes,
    }).catch(() => undefined);
  return { lien: d.html_url, nom: d.full_name };
}

export type ActionService = ServiceOAuth;
