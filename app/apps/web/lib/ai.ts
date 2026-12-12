import Anthropic from '@anthropic-ai/sdk';
import { formatReel } from './format-image';
import {
  consignesReglages,
  jetonsSelonEffort,
  modeleLocalGamme,
  premiumSelonGamme,
  reflexionLocale,
  effortPour,
  sansReflexion,
  jetonsReflexionEnLigne,
  accepteEffort,
  estPluton,
} from './reglages-modele-serveur';
import { modeleLocalSpecialiste } from './routeur';
import type { MessageAgent, OutilSchema, ReponseAgent } from './agent/types';
import { compterJetons, noterModele } from './jetons-serveur';

// Les clés des fournisseurs ne vivent que dans les variables d'environnement du serveur :
// jamais dans le code, jamais dans le navigateur (aucune variable NEXT_PUBLIC_), jamais dans les logs.

export class ProviderError extends Error {}

export type Role = 'analyse' | 'redaction';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Image jointe au dernier message (capture du navigateur de Six, image d'une vidéo), en base64. */
export type ImageJointe = { type: 'image/jpeg' | 'image/png'; data: string };

interface Provider {
  id: string;
  label: string;
  configured(role: Role): boolean;
  /** premium : le meilleur modèle de rédaction ; sinon le modèle de la version gratuite. */
  model(role: Role, premium?: boolean): string;
  call(
    model: string,
    system: string,
    user: string,
    maxTokens: number,
    signal: AbortSignal,
    history?: ChatMessage[],
    images?: ImageJointe[],
    surModele?: (modele: string) => void,
  ): Promise<string>;
}

const env = (name: string): string => (process.env[name] ?? '').trim();

// Modèles capables de basculer côté serveur vers un autre modèle en cas de refus (paramètre `fallbacks`).
const FALLBACK_MODELS = new Set([
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-fable-5-1',
]);

/** Journal technique des jetons (nombres seulement, jamais de contenu) pour vérifier que le cache est relu. */
function logUsage(model: string, u: Anthropic.Beta.BetaUsage): void {
  const ecrit = u.cache_creation_input_tokens ?? 0;
  const lu = u.cache_read_input_tokens ?? 0;
  // Le cache à son vrai prix : relu à 0,1 fois le prix de l'entrée, écrit à 1,25 fois (cache de 5 minutes).
  compterJetons(
    u.input_tokens + ecrit + lu,
    u.output_tokens,
    u.input_tokens + ecrit * 1.25 + lu * 0.1,
    model,
  );
  console.info(
    `[ia] ${model} : entrée ${u.input_tokens}, cache écrit ${u.cache_creation_input_tokens ?? 0}, cache lu ${u.cache_read_input_tokens ?? 0}, sortie ${u.output_tokens}`,
  );
}

const claude: Provider = {
  id: 'claude',
  label: 'Claude',
  configured: () => Boolean(env('ANTHROPIC_API_KEY')),
  // Analyse et retouches : petit modèle, rapide et économe. Rédaction : modèle principal.
  // Rédaction : modèle principal pour le premium, modèle plus léger (CLAUDE_MODEL_REDACTION_GRATUIT) sinon.
  // Pluton (forfaits payants) : vraiment un modèle plus puissant (CLAUDE_MODEL_PLUTON, classe Opus par défaut).
  model: (role, premium = true) =>
    role === 'analyse'
      ? env('CLAUDE_MODEL_ANALYSE') || 'claude-haiku-5-5'
      : premium && estPluton()
        ? env('CLAUDE_MODEL_PLUTON') || 'claude-opus-5-5'
        : premium
          ? env('CLAUDE_MODEL_REDACTION') || 'claude-sonnet-5-5'
          : env('CLAUDE_MODEL_REDACTION_GRATUIT') || 'claude-haiku-5-5',
  async call(model, system, user, maxTokens, signal, history, images, surModele) {
    const client = new Anthropic({
      apiKey: env('ANTHROPIC_API_KEY'),
      maxRetries: 0, // la bascule et la nouvelle tentative sont gérées par callAI et providers.ts
      fetch: (input, init) => globalThis.fetch(input, init),
    });
    const fallback = FALLBACK_MODELS.has(model);
    try {
      const msg = await client.beta.messages.create(
        {
          model,
          max_tokens: maxTokens + (accepteEffort(model) ? jetonsReflexionEnLigne() : 0),
          // Pluton réfléchit plus longtemps que Vénus (lib/reglages-modele-serveur.ts).
          ...(accepteEffort(model) ? { output_config: { effort: effortPour(model) } } : {}),
          ...(sansReflexion(model) ? { thinking: { type: 'disabled' as const } } : {}),
          // Cache sur le prompt système, identique pour tous : relu à ~0,1x du prix pendant 5 min.
          // En dessous du minimum du modèle (512 tokens pour Sonnet 5.5, 4096 pour Haiku 4.5), l'API l'ignore sans frais.
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: [
            ...(history ?? []),
            {
              role: 'user' as const,
              content: images?.length
                ? [
                    ...images.map((image) => ({
                      type: 'image' as const,
                      source: {
                        type: 'base64' as const,
                        media_type: formatReel(image),
                        data: image.data,
                      },
                    })),
                    { type: 'text' as const, text: user },
                  ]
                : user,
            },
          ],
          // En cas de refus par les protections du modèle, l'API relance la demande sur un modèle de repli.
          ...(fallback
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {}),
        },
        { signal },
      );
      logUsage(msg.model, msg.usage);
      if (msg.stop_reason === 'refusal') throw new HttpFailure(451);
      surModele?.(msg.model || model);
      return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    } catch (e) {
      if (e instanceof HttpFailure) throw e;
      if (e instanceof Anthropic.APIError && typeof e.status === 'number')
        throw new HttpFailure(e.status);
      throw new HttpFailure(0); // réseau, délai dépassé ou annulation
    }
  },
};

function fournisseurCompatible(id: 'openai' | 'openrouter', label: string, url: string): Provider {
  const prefixe = id.toUpperCase();
  const cle = () => env(`${prefixe}_API_KEY`);
  const modele = (role: Role, premium = true) =>
    (role === 'analyse'
      ? env(`${prefixe}_MODEL_ANALYSE`)
      : (premium && estPluton() && env(`${prefixe}_MODEL_PLUTON`)) ||
        (!premium && env(`${prefixe}_MODEL_REDACTION_GRATUIT`)) ||
        env(`${prefixe}_MODEL_REDACTION`)) || env(`${prefixe}_MODEL`);
  return {
    id,
    label,
    configured: (role) => Boolean(cle() && modele(role)),
    model: modele,
    async call(model, system, user, maxTokens, signal, history, images, surModele) {
      const res = await fetch(url, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${cle()}`,
        },
        body: JSON.stringify({
          model,
          max_completion_tokens: maxTokens + (id === 'openrouter' ? jetonsReflexionEnLigne() : 0),
          // OpenRouter : Pluton demande une vraie réflexion (ignorée par les modèles qui n'en ont pas), sans l'afficher.
          ...(id === 'openrouter' && jetonsReflexionEnLigne()
            ? { reasoning: { effort: 'high', exclude: true } }
            : {}),
          messages: [
            { role: 'system', content: system },
            ...(history ?? []),
            {
              role: 'user',
              content: images?.length
                ? [
                    { type: 'text', text: user },
                    ...images.map((image) => ({
                      type: 'image_url',
                      image_url: { url: `data:${image.type};base64,${image.data}` },
                    })),
                  ]
                : user,
            },
          ],
        }),
      });
      if (!res.ok) throw new HttpFailure(res.status);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        model?: string;
      };
      compterJetons(
        data.usage?.prompt_tokens,
        data.usage?.completion_tokens,
        undefined,
        data.model || model,
      );
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== 'string') throw new HttpFailure(502);
      surModele?.(typeof data.model === 'string' ? data.model : model);
      return text;
    },
  };
}

const openai = fournisseurCompatible(
  'openai',
  'ChatGPT (OpenAI)',
  'https://api.openai.com/v1/chat/completions',
);
const openrouter = fournisseurCompatible(
  'openrouter',
  'OpenRouter',
  'https://openrouter.ai/api/v1/chat/completions',
);

class HttpFailure extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/**
 * IA locale : le modèle de Six qui tourne sur l'ordinateur avec Ollama (dossier ia/ du projet), sans clé ni
 * service extérieur. Activée par IA_LOCALE_MODELE (ex. qwen3.5:9b) ; IA_LOCALE_URL vaut http://127.0.0.1:11434 par
 * défaut. API native d'Ollama (/api/chat) : elle accepte les images et permet de couper la « réflexion » du modèle,
 * qui sinon rallonge beaucoup chaque réponse.
 */
const local: Provider = {
  id: 'local',
  label: 'IA locale (Ollama)',
  configured: () => Boolean(env('IA_LOCALE_MODELE')),
  // Le routeur (lib/routeur.ts) confie chaque demande à son spécialiste local, s'il en a un.
  model: (role) =>
    (role === 'analyse' && env('IA_LOCALE_MODELE_ANALYSE')) ||
    (role !== 'analyse' && modeleLocalGamme(env)) ||
    modeleLocalSpecialiste(env) ||
    env('IA_LOCALE_MODELE'),
  async call(model, system, user, maxTokens, signal, history, images, surModele) {
    const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    let res: Response;
    try {
      res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          think: reflexionLocale(),
          // Garde le modèle chargé sur la carte graphique entre deux messages (sinon ~15 s de rechargement).
          keep_alive: env('IA_LOCALE_GARDER') || '30m',
          options: {
            num_predict: maxTokens + (reflexionLocale() ? 2048 : 0),
            num_ctx: Number(env('IA_LOCALE_CONTEXTE')) || 8192,
            // Évite les boucles d’un petit modèle (essai réel 03/12 : un paragraphe recopié trois fois dans un rapport).
            repeat_penalty: 1.12,
            repeat_last_n: 256,
          },
          messages: [
            { role: 'system', content: system },
            ...(history ?? []),
            {
              role: 'user',
              content: user,
              ...(images?.length ? { images: images.map((i) => i.data) } : {}),
            },
          ],
        }),
      });
    } catch {
      throw new HttpFailure(0); // Ollama arrêté, délai dépassé ou annulation
    }
    if (!res.ok) throw new HttpFailure(res.status);
    const data = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
      model?: string;
    };
    compterJetons(data.prompt_eval_count, data.eval_count, undefined, 'ollama-local');
    const text = data.message?.content;
    if (typeof text !== 'string') throw new HttpFailure(502);
    surModele?.(typeof data.model === 'string' ? data.model : model);
    return text;
  },
};

const ALL: Record<string, Provider> = { claude, openai, openrouter, local };

/**
 * AI_PROVIDERS fixe l'ordre d'essai. Seuls les fournisseurs configurés peuvent prendre le relais.
 */
function chain(role: Role): Provider[] {
  const order = (env('AI_PROVIDERS') || 'claude,openai,openrouter,local')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => Object.hasOwn(ALL, s));
  return [...new Set(order)].map((id) => ALL[id]).filter((p) => p.configured(role));
}

/**
 * Petit modèle local (Ollama) en tête de la chaîne : Six garde pour lui ses béquilles (relances, contrôles, plans
 * imposés, limites courtes). Avec Claude ou un autre grand modèle, elles sont retirées : le modèle décide seul
 * (demandé le 04/12 : « enlève tout ce qu'on a mis pour Qwen, fais que Claude soit à son plein potentiel »).
 */
export function modelePetit(): boolean {
  return chain('redaction')[0]?.id === 'local';
}

export function fournisseursChat(): string[] {
  return chain('redaction').map((p) => p.id);
}

export function hasChatAI(): boolean {
  return chain('redaction').length > 0;
}

export function hasAI(): boolean {
  return chain('analyse').length > 0 && chain('redaction').length > 0;
}

/** Fournisseurs actifs, pour les outils de contrôle (jamais pour le navigateur). */
export function activeProviders(): {
  id: string;
  label: string;
  analyse: string;
  redaction: string;
}[] {
  return Object.values(ALL)
    .filter((p) => p.configured('analyse') || p.configured('redaction'))
    .map((p) => ({
      id: p.id,
      label: p.label,
      analyse: p.model('analyse'),
      redaction: p.model('redaction'),
    }));
}

function friendly(status: number): string {
  if (status === 429) return "Le service d'IA est très demandé. Réessayez dans un instant.";
  return "Le service d'IA ne répond pas pour le moment. Réessayez dans un instant.";
}

/**
 * Compteur quotidien (par serveur, remis à zéro chaque jour UTC). Renvoie true quand le plafond lu dans
 * la variable d'environnement est atteint ; sinon compte la demande. Un plafond à 0 désactive le compteur.
 */
export function dailyCounter(envName: string, fallback: number): () => boolean {
  const daily = { day: '', count: 0 };
  return () => {
    const limit = Number(process.env[envName] ?? fallback);
    if (!Number.isFinite(limit) || limit <= 0) return false;
    const today = new Date().toISOString().slice(0, 10);
    if (daily.day !== today) {
      daily.day = today;
      daily.count = 0;
    }
    if (daily.count >= limit) return true;
    daily.count++;
    return false;
  };
}

// Plafond quotidien de tentatives fournisseur : filet de sécurité pour le budget, même si quelqu'un
// contourne les autres protections. AI_DAILY_LIMIT=0 désactive le plafond.
export const dailyLimitReached = dailyCounter('AI_DAILY_LIMIT', 1000);

export async function callAI(
  role: Role,
  system: string,
  user: string,
  maxTokens: number,
  premium = true,
): Promise<string> {
  const providers = chain(role);
  if (!providers.length) throw new ProviderError("Aucun service d'IA n'est configuré.");
  const timeout = Number(process.env.PROVIDER_TIMEOUT_MS) || 30000;
  let lastStatus = 0;

  for (const p of providers) {
    // Compte chaque requête envoyée à un fournisseur, y compris les replis après erreur.
    if (dailyLimitReached()) {
      console.error('[ia] plafond quotidien AI_DAILY_LIMIT atteint');
      throw new ProviderError(
        "Six a atteint sa limite d'utilisation pour aujourd'hui. Réessayez demain.",
      );
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      return await p.call(p.model(role, premium), system, user, maxTokens, ctl.signal);
    } catch (e) {
      lastStatus = e instanceof HttpFailure ? e.status : 0;
      // Journal technique sans aucun contenu de conversation ni clé.
      console.error(`[ia] ${p.id} (${role}) a échoué : ${lastStatus || 'réseau ou délai'}`);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ProviderError(friendly(lastStatus));
}

/**
 * Appel multi-tours pour le Chat : le même prompt système, puis l'historique de la
 * conversation et le nouveau message de l'utilisateur. Mêmes fournisseurs, même bascule,
 * même plafond quotidien que callAI.
 */
export async function callChat(
  system: string,
  user: string,
  history: ChatMessage[],
  maxTokens: number,
  premium = true,
  images?: ImageJointe[],
  fournisseur?: 'claude' | 'openrouter',
): Promise<string> {
  // Réglages choisis sous la barre de saisie : Mercure / Vénus / Pluton, effort, façon de faire.
  maxTokens = jetonsSelonEffort(maxTokens);
  premium = premiumSelonGamme(premium);
  system += consignesReglages();
  const providers = chain('redaction').filter((p) => !fournisseur || p.id === fournisseur);
  if (!providers.length) throw new ProviderError("Aucun service d'IA n'est configuré.");
  // Une réponse longue (rapport de Cosinus) prend plus de temps à écrire : le délai suit la longueur demandée
  // (environ 18 ms par jeton), sans descendre sous PROVIDER_TIMEOUT_MS. L'app attend 120 s au plus : 110 s ici.
  const timeout = Math.max(
    Number(process.env.PROVIDER_TIMEOUT_MS) || 30000,
    Math.min(110000, maxTokens * 18),
  );
  let lastStatus = 0;

  for (const p of providers) {
    if (dailyLimitReached()) {
      console.error('[ia] plafond quotidien AI_DAILY_LIMIT atteint');
      throw new ProviderError(
        "Six a atteint sa limite d'utilisation pour aujourd'hui. Réessayez demain.",
      );
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      return await p.call(
        p.model('redaction', premium),
        system,
        user,
        maxTokens,
        ctl.signal,
        history,
        images,
        noterModele,
      );
    } catch (e) {
      lastStatus = e instanceof HttpFailure ? e.status : 0;
      // Journal technique sans aucun contenu de conversation ni clé.
      console.error(`[ia] ${p.id} (chat) a échoué : ${lastStatus || 'réseau ou délai'}`);
      // Demande refusée alors qu'elle portait des images (capture du navigateur, photos) : le modèle ne les accepte
      // pas toutes (12/12, « le service d'IA ne répond pas » en écrivant depuis le navigateur agrandi). On réessaie
      // tout de suite sans les images, plutôt que d'afficher une erreur.
      if (images?.length && [400, 413, 415, 422].includes(lastStatus)) {
        const ctl2 = new AbortController();
        const timer2 = setTimeout(() => ctl2.abort(), timeout);
        try {
          const reponse = await p.call(
            p.model('redaction', premium),
            system,
            `${user}\n\n(Les images jointes n'ont pas pu être lues : réponds avec le texte seul.)`,
            maxTokens,
            ctl2.signal,
            history,
            undefined,
            noterModele,
          );
          console.error(`[ia] ${p.id} (chat) : réussi sans les images`);
          return reponse;
        } catch (e2) {
          lastStatus = e2 instanceof HttpFailure ? e2.status : 0;
          console.error(
            `[ia] ${p.id} (chat) sans images a aussi échoué : ${lastStatus || 'réseau ou délai'}`,
          );
        } finally {
          clearTimeout(timer2);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ProviderError(friendly(lastStatus));
}

/* ---------- Agent Cosinus : appels avec outils (Claude et IA locale) ---------- */

type AppelAvecOutils = (
  model: string,
  system: string,
  messages: MessageAgent[],
  outils: OutilSchema[],
  maxTokens: number,
  signal: AbortSignal,
  surModele: (modele: string) => void,
) => Promise<ReponseAgent>;

const nouvelIdAppel = () => `appel_${Math.random().toString(36).slice(2, 10)}`;

/** Claude : blocs tool_use / tool_result. Les résultats d'outils consécutifs vont dans un seul message « user ». */
const claudeOutils: AppelAvecOutils = async (
  model,
  system,
  messages,
  outils,
  maxTokens,
  signal,
  surModele,
) => {
  const client = new Anthropic({
    apiKey: env('ANTHROPIC_API_KEY'),
    maxRetries: 0,
    fetch: (input, init) => globalThis.fetch(input, init),
  });
  const msgs: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      const contenu: Anthropic.Beta.BetaContentBlockParam[] = [
        ...(m.images ?? []).map((i) => ({
          type: 'image' as const,
          source: { type: 'base64' as const, media_type: formatReel(i), data: i.data },
        })),
        { type: 'text' as const, text: m.content },
      ];
      // Juste après des résultats d'outils (capture d'écran après un geste) : dans le même message « user ».
      const dernier = msgs.at(-1);
      if (
        dernier?.role === 'user' &&
        Array.isArray(dernier.content) &&
        dernier.content.every((b) => b.type === 'tool_result')
      )
        (dernier.content as Anthropic.Beta.BetaContentBlockParam[]).push(...contenu);
      else msgs.push({ role: 'user', content: m.images?.length ? contenu : m.content });
    } else if (m.role === 'assistant') {
      // Réflexion d'abord, inchangée (elle est signée) : l'API l'exige devant des appels d'outils.
      const blocs: Anthropic.Beta.BetaContentBlockParam[] = m.appels?.length
        ? ((m.reflexion ?? []) as Anthropic.Beta.BetaContentBlockParam[])
        : [];
      if (m.content.trim()) blocs.push({ type: 'text', text: m.content });
      for (const a of m.appels ?? [])
        blocs.push({ type: 'tool_use', id: a.id, name: a.nom, input: a.args });
      msgs.push({ role: 'assistant', content: blocs.length ? blocs : m.content || '…' });
    } else {
      const bloc: Anthropic.Beta.BetaToolResultBlockParam = {
        type: 'tool_result',
        tool_use_id: m.id,
        content: m.content,
      };
      const dernier = msgs.at(-1);
      if (
        dernier?.role === 'user' &&
        Array.isArray(dernier.content) &&
        dernier.content.every((b) => b.type === 'tool_result')
      )
        (dernier.content as Anthropic.Beta.BetaContentBlockParam[]).push(bloc);
      else msgs.push({ role: 'user', content: [bloc] });
    }
  }
  marquerCache(msgs);
  // Filet (12/12) : une étape refusée (400) en mode réfléchi est refaite une fois sans réflexion, la réflexion des
  // étapes précédentes retirée, plutôt que d'arrêter la tâche sur « le service ne répond pas ».
  const sansPenser = () =>
    msgs.map((m) =>
      m.role === 'assistant' && Array.isArray(m.content)
        ? {
            ...m,
            content: m.content.filter(
              (b) => b.type !== 'thinking' && b.type !== 'redacted_thinking',
            ),
          }
        : m,
    );
  const appeler = (penser: boolean) =>
    client.beta.messages
      .stream(
        {
          model,
          max_tokens: maxTokens + (penser && accepteEffort(model) ? jetonsReflexionEnLigne() : 0),
          ...(penser && accepteEffort(model)
            ? { output_config: { effort: effortPour(model) } }
            : {}),
          ...(!penser || sansReflexion(model) ? { thinking: { type: 'disabled' as const } } : {}),
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: penser ? msgs : sansPenser(),
          tools: outils.map((o) => ({
            name: o.nom,
            description: o.description,
            input_schema: o.parametres as Anthropic.Beta.BetaTool.InputSchema,
          })),
        },
        { signal },
      )
      .finalMessage();
  try {
    let msg: Awaited<ReturnType<typeof appeler>>;
    try {
      // En flux : une longue réponse (rapport de 10 pages dans un seul appel d'outil) ne bute sur aucun délai.
      msg = await appeler(true);
    } catch (e) {
      if (!(e instanceof Anthropic.APIError && e.status === 400) || !accepteEffort(model)) throw e;
      console.error(
        `[ia] claude (agent) 400, nouvel essai sans réflexion : ${String(e.message).slice(0, 300)}`,
      );
      msg = await appeler(false);
    }
    logUsage(msg.model, msg.usage);
    if (msg.stop_reason === 'refusal') throw new HttpFailure(451);
    surModele(msg.model || model);
    const texte = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const appels = msg.content.flatMap((b) =>
      b.type === 'tool_use'
        ? [{ id: b.id, nom: b.name, args: (b.input ?? {}) as Record<string, unknown> }]
        : [],
    );
    const reflexion = msg.content.filter(
      (b) => b.type === 'thinking' || b.type === 'redacted_thinking',
    );
    return { texte, appels, ...(reflexion.length ? { reflexion } : {}) };
  } catch (e) {
    if (e instanceof HttpFailure) throw e;
    if (e instanceof Anthropic.APIError && typeof e.status === 'number') {
      // Raison donnée par l'API (champ fautif), sans contenu de conversation : pour comprendre un refus.
      if (e.status === 400)
        console.error(`[ia] claude (agent) 400 : ${String(e.message).slice(0, 300)}`);
      throw new HttpFailure(e.status);
    }
    throw new HttpFailure(0);
  }
};

/**
 * Met en cache toute la conversation de l'agent, pas seulement le système : un repère sur le dernier bloc du dernier
 * message. À l'étape suivante, tout ce qui précède est relu à 0,1 fois le prix au lieu d'être repayé en entier
 * (une tâche de 20 étapes coûte ainsi 2 à 3 fois moins, pour exactement la même réponse).
 */
export function marquerCache(msgs: Anthropic.Beta.BetaMessageParam[]): void {
  const dernier = msgs.at(-1);
  if (!dernier) return;
  if (typeof dernier.content === 'string') {
    if (!dernier.content) return;
    dernier.content = [
      { type: 'text', text: dernier.content, cache_control: { type: 'ephemeral' } },
    ];
    return;
  }
  const bloc = dernier.content.at(-1);
  if (bloc && 'type' in bloc && bloc.type !== 'thinking' && bloc.type !== 'redacted_thinking')
    (bloc as { cache_control?: { type: 'ephemeral' } }).cache_control = { type: 'ephemeral' };
}

/** IA locale (Ollama) : champ « tools », réponses message.tool_calls, résultats en messages « tool ». */
const localOutils: AppelAvecOutils = async (
  model,
  system,
  messages,
  outils,
  maxTokens,
  signal,
  surModele,
) => {
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const msgs = [
    { role: 'system', content: system },
    ...messages.map((m) =>
      m.role === 'user'
        ? {
            role: 'user',
            content: m.content,
            ...(m.images?.length ? { images: m.images.map((i) => i.data) } : {}),
          }
        : m.role === 'assistant'
          ? {
              role: 'assistant',
              content: m.content,
              ...(m.appels?.length
                ? {
                    tool_calls: m.appels.map((a) => ({
                      function: { name: a.nom, arguments: a.args },
                    })),
                  }
                : {}),
            }
          : { role: 'tool', content: m.content, tool_name: m.nom },
    ),
  ];
  let res: Response;
  try {
    res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        think: reflexionLocale(),
        keep_alive: env('IA_LOCALE_GARDER') || '30m',
        options: {
          num_predict: maxTokens + (reflexionLocale() ? 2048 : 0),
          num_ctx: Number(env('IA_LOCALE_CONTEXTE')) || 8192,
        },
        messages: msgs,
        ...(outils.length
          ? {
              tools: outils.map((o) => ({
                type: 'function',
                function: { name: o.nom, description: o.description, parameters: o.parametres },
              })),
            }
          : {}),
      }),
    });
  } catch {
    throw new HttpFailure(0);
  }
  if (!res.ok) throw new HttpFailure(res.status);
  const data = (await res.json()) as {
    prompt_eval_count?: number;
    eval_count?: number;
    model?: string;
    message?: {
      content?: string;
      tool_calls?: { function?: { name?: string; arguments?: Record<string, unknown> | string } }[];
    };
  };
  compterJetons(data.prompt_eval_count, data.eval_count, undefined, 'ollama-local');
  const appels = (data.message?.tool_calls ?? []).flatMap((t) => {
    const nom = t.function?.name;
    if (!nom) return [];
    let args = t.function?.arguments ?? {};
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args) as Record<string, unknown>;
      } catch {
        args = {};
      }
    }
    return [{ id: nouvelIdAppel(), nom, args }];
  });
  surModele(typeof data.model === 'string' ? data.model : model);
  return { texte: data.message?.content ?? '', appels };
};

const AVEC_OUTILS: Record<string, AppelAvecOutils> = { claude: claudeOutils, local: localOutils };

/** Modèle d'un tour d'agent : pour une longue rédaction, Sonnet plutôt qu'Opus (ou un autre modèle plus cher). */
export function modeleAgent(
  fournisseur: string,
  modele: string,
  options: { ecriture?: boolean },
): string {
  if (!options.ecriture || fournisseur !== 'claude' || /haiku|sonnet/i.test(modele)) return modele;
  return env('CLAUDE_MODEL_ECRITURE') || env('CLAUDE_MODEL_REDACTION') || 'claude-sonnet-5-5';
}

/** Un fournisseur capable d'utiliser des outils est configuré (Claude ou IA locale). */
export function agentDisponible(): boolean {
  return chain('redaction').some((p) => p.id in AVEC_OUTILS);
}

/**
 * Un tour de l'agent : le modèle répond, ou demande des outils. Même bascule entre fournisseurs, même plafond
 * quotidien et même délai que callChat.
 */
export async function appelAgent(
  system: string,
  messages: MessageAgent[],
  outils: OutilSchema[],
  maxTokens: number,
  premium = true,
  annulation?: AbortSignal,
  /** ecriture : rédaction longue (rapports) → un modèle qui écrit bien sans être le plus cher (jamais Opus). */
  options: { ecriture?: boolean } = {},
): Promise<ReponseAgent> {
  maxTokens = jetonsSelonEffort(maxTokens); // les consignes des réglages sont déjà dans le système (boucle.ts)
  premium = premiumSelonGamme(premium);
  const providers = chain('redaction').filter((p) => p.id in AVEC_OUTILS);
  if (!providers.length) throw new ProviderError("Aucune IA capable d'agir n'est configurée.");
  // Petit modèle : 2 minutes au plus. Grand modèle : le temps d'écrire ce qu'on lui demande (10 minutes au plus).
  const timeout = Math.max(
    Number(process.env.PROVIDER_TIMEOUT_MS) || 30000,
    modelePetit() ? Math.min(120000, maxTokens * 25) : Math.min(600000, maxTokens * 40),
  );
  let lastStatus = 0;
  for (const p of providers) {
    if (dailyLimitReached()) {
      console.error('[ia] plafond quotidien AI_DAILY_LIMIT atteint');
      throw new ProviderError(
        "Six a atteint sa limite d'utilisation pour aujourd'hui. Réessayez demain.",
      );
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    const arreter = () => ctl.abort();
    annulation?.addEventListener('abort', arreter);
    try {
      return await AVEC_OUTILS[p.id](
        // IA locale : le spécialiste choisi par le routeur (lib/routeur.ts).
        modeleAgent(p.id, p.model('redaction', premium), options),
        system,
        messages,
        outils,
        maxTokens,
        ctl.signal,
        noterModele,
      );
    } catch (e) {
      if (annulation?.aborted) throw new ProviderError('Tâche arrêtée.');
      lastStatus = e instanceof HttpFailure ? e.status : 0;
      console.error(`[ia] ${p.id} (agent) a échoué : ${lastStatus || 'réseau ou délai'}`);
    } finally {
      clearTimeout(timer);
      annulation?.removeEventListener('abort', arreter);
    }
  }
  throw new ProviderError(friendly(lastStatus));
}
