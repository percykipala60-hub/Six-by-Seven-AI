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
