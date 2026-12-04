/**
 * Relais du moteur d'agent de l'app de bureau (le « corps » sur l'ordinateur, le « cerveau » en ligne — décidé le
 * 04/12). Le moteur parle le format de l'API Messages ; il appelle ce relais au lieu d'Anthropic, avec le jeton du
 * compte Six de la personne (jamais une clé). Le relais :
 * 1) vérifie le compte et les limites du forfait (sinon les crédits) ;
 * 2) choisit un modèle permis (Haiku / Sonnet / Opus ; rien de plus cher) ;
 * 3) transmet à Anthropic avec la clé du serveur, en flux, événement par événement ;
 * 4) lit l'usage réel dans le flux et le compte sur le forfait, cache compris (relu 0,1 fois, écrit 2 fois au plus).
 */
import { coutDemande } from './forfaits';

export const ANTHROPIC = 'https://api.anthropic.com';

/** Modèle demandé par le moteur → modèle permis. Tout ce qui n'est ni Haiku ni Sonnet passe à Opus (jamais plus cher). */
export function modelePermis(demande: unknown, env: (n: string) => string | undefined): string {
  const m = typeof demande === 'string' ? demande.toLowerCase() : '';
  if (m.includes('haiku')) return env('CLAUDE_MODEL_ANALYSE_AGENT') || 'claude-haiku-5-5';
  if (m.includes('sonnet')) return env('CLAUDE_MODEL_REDACTION') || 'claude-sonnet-5-5';
  return env('CLAUDE_MODEL_PLUTON') || 'claude-opus-5-5';
}

export type UsageFlux = {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  /** Détail de l'écriture en cache : 5 minutes (1,25 fois le prix) ou 1 heure (2 fois). */
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
};

/** Coût (millièmes de dollar) d'un appel, cache à son vrai prix. */
export function coutAppel(modele: string, u: UsageFlux): number {
  const entree = u.input_tokens ?? 0;
  const ecrit = u.cache_creation_input_tokens ?? 0;
  const lu = u.cache_read_input_tokens ?? 0;
  const uneHeure = Math.min(ecrit, u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
  const ecritCoute = (ecrit - uneHeure) * 1.25 + uneHeure * 2;
  return coutDemande(
    modele,
    entree + ecritCoute + lu * 0.1,
    u.output_tokens ?? 0,
    entree + ecrit + lu,
  );
}

/**
 * Lit l'usage dans un flux SSE de l'API Messages, au fil des morceaux (message_start donne l'entrée, chaque
 * message_delta l'usage cumulé). Ne modifie jamais le flux.
 */
export class LecteurUsage {
  usage: UsageFlux = {};
  private reste = '';

  lire(morceau: string): void {
    this.reste += morceau;
    const lignes = this.reste.split('\n');
    this.reste = lignes.pop() ?? '';
    for (const l of lignes) {
      if (!l.startsWith('data:')) continue;
      try {
        const d = JSON.parse(l.slice(5).trim()) as {
          type?: string;
          message?: { usage?: UsageFlux };
          usage?: UsageFlux;
        };
        if (d.type === 'message_start' && d.message?.usage)
          this.usage = { ...this.usage, ...d.message.usage };
        else if (d.type === 'message_delta' && d.usage) this.usage = { ...this.usage, ...d.usage };
      } catch {
        /* ligne partielle ou ping : rien à compter */
      }
    }
  }
}

/**
 * Refus d'Anthropic qui vient de notre côté (crédit du compte API épuisé, clé refusée) : la personne n'y peut rien,
 * on ne lui montre pas le message brut en anglais. Renvoie la phrase à afficher, ou null pour les autres erreurs.
 */
export function erreurDeNotreCote(statut: number, texte: string): string | null {
  if (
    statut === 401 ||
    statut === 403 ||
    /credit balance|billing|x-api-key|invalid api key/i.test(texte)
  )
    return 'Six est momentanément indisponible de notre côté. Nous réglons ça ; réessayez dans quelques minutes.';
  return null;
}

/**
 * « Le grand modèle pense, un petit exécute » (plan des coûts du 05/12). Vénus ou Pluton lit la demande, décide du
 * plan et écrit la réponse ; les gestes mécaniques qui suivent (regarder l'écran, cliquer, taper, lister des
 * fichiers) passent à Haiku, environ 20 fois moins cher. Une étape va à l'exécutant seulement quand :
 * - le dernier message ne contient que des résultats d'outils sans erreur (jamais une demande de la personne) ;
 * - ces outils sont tous mécaniques (ordinateur, recherche de fichiers), pas une lecture de document à comprendre ;
 * - ce n'est pas un point de contrôle : toutes les `CONTROLE_EXECUTANT` étapes de suite, le grand modèle revérifie.
 * Si l'exécutant veut finir (réponse sans outil) ou échoue, l'étape est refaite par le grand modèle (route du relais) :
 * la réponse à la personne est toujours écrite par le modèle choisi. Les blocs de réflexion d'un autre modèle sont
 * ignorés par l'API sans être facturés : on peut passer de l'un à l'autre sans rien retirer de la conversation.
 */
export const OUTILS_MECANIQUES = new Set(['mcp__six__ordinateur', 'Glob', 'Grep', 'LS']);
export const CONTROLE_EXECUTANT = 6;

type Bloc = { type?: string; name?: string; is_error?: boolean };
type Message = { role?: string; content?: unknown };

const blocs = (m: Message | undefined): Bloc[] =>
  Array.isArray(m?.content) ? (m.content as Bloc[]) : [];

/** Étape d'un assistant faite seulement de gestes mécaniques. */
function gestesMecaniques(m: Message | undefined): boolean {
  if (m?.role !== 'assistant') return false;
  const outils = blocs(m).filter((b) => b.type === 'tool_use');
  return outils.length > 0 && outils.every((b) => OUTILS_MECANIQUES.has(b.name ?? ''));
}

/** Résultats d'outils seuls, sans erreur (une erreur demande de réfléchir : le grand modèle s'en charge). */
function resultatsSeuls(m: Message | undefined): boolean {
  if (m?.role !== 'user') return false;
  const b = blocs(m);
  return b.length > 0 && b.every((x) => x.type === 'tool_result' && !x.is_error);
}

/** Modèle exécutant pour cette étape, ou null si le modèle choisi doit la faire. */
export function executantPour(
  corps: Record<string, unknown>,
  modele: string,
  env: (n: string) => string | undefined,
): string | null {
  if (env('SIX_EXECUTANT') === '0' || /haiku/i.test(modele)) return null;
  const messages = Array.isArray(corps.messages) ? (corps.messages as Message[]) : [];
  let i = messages.length - 1;
  if (!resultatsSeuls(messages[i]) || !gestesMecaniques(messages[i - 1])) return null;
  // Gestes mécaniques d'affilée depuis la dernière vraie réflexion.
  let suite = 0;
  while (gestesMecaniques(messages[i - 1]) && resultatsSeuls(messages[i])) {
    suite++;
    i -= 2;
  }
  if (suite % CONTROLE_EXECUTANT === 0) return null;
  return env('CLAUDE_MODEL_EXECUTANT') || 'claude-haiku-5-5';
}

/** Corps de la demande adapté à l'exécutant : sa réflexion (adaptative, effort bas), rien de propre au grand modèle. */
export function corpsExecutant(
  corps: Record<string, unknown>,
  executant: string,
): Record<string, unknown> {
  const copie: Record<string, unknown> = { ...corps, model: executant };
  delete copie.speed;
  if (copie.thinking && typeof copie.thinking === 'object') copie.thinking = { type: 'adaptive' };
  copie.output_config = {
    ...((corps.output_config as Record<string, unknown> | undefined) ?? {}),
    effort: 'low',
  };
  return copie;
}

/**
 * L'exécutant a-t-il continué avec des outils ? (flux SSE ou JSON). Sinon il voulait finir ou s'est arrêté :
 * l'étape revient au grand modèle.
 */
export function continueAvecOutils(texte: string): boolean {
  const t = texte.trimStart();
  if (t.startsWith('{')) {
    try {
      const r = JSON.parse(t) as { stop_reason?: string; content?: Bloc[] };
      return r.stop_reason === 'tool_use' && (r.content ?? []).some((b) => b.type === 'tool_use');
    } catch {
      return false;
    }
  }
  let outil = false;
  let arret = '';
  for (const l of texte.split('\n')) {
    if (!l.startsWith('data:')) continue;
    try {
      const d = JSON.parse(l.slice(5).trim()) as {
        type?: string;
        content_block?: Bloc;
        delta?: { stop_reason?: string };
      };
      if (d.type === 'content_block_start' && d.content_block?.type === 'tool_use') outil = true;
      if (d.type === 'message_delta' && d.delta?.stop_reason) arret = d.delta.stop_reason;
      if (d.type === 'error') return false;
    } catch {
      /* ping ou ligne vide */
    }
  }
  return outil && arret === 'tool_use';
}
