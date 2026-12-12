/**
 * Fournisseurs connus par leur nom : il suffit du nom, du modèle et de la clé (option « cle » ou variable
 * d'environnement). Tout autre service compatible passe par « openai » ou « anthropic » avec son adresse (baseUrl).
 */
import { fournisseurAnthropic } from './anthropic.js';
import { fournisseurOpenAI } from './openai.js';

export const FOURNISSEURS = {
  anthropic: {
    format: 'anthropic',
    adresse: 'https://api.anthropic.com',
    cles: ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'],
    adresseEnv: 'ANTHROPIC_BASE_URL',
    modele: 'claude-sonnet-5-5',
  },
  openai: {
    format: 'openai',
    adresse: 'https://api.openai.com/v1',
    cles: ['OPENAI_API_KEY'],
    adresseEnv: 'OPENAI_BASE_URL',
    modele: 'gpt-4.1',
  },
  gemini: {
    format: 'openai',
    adresse: 'https://generativelanguage.googleapis.com/v1beta/openai',
    cles: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    modele: 'gemini-2.5-flash',
  },
  mistral: {
    format: 'openai',
    adresse: 'https://api.mistral.ai/v1',
    cles: ['MISTRAL_API_KEY'],
    modele: 'mistral-large-latest',
  },
  deepseek: {
    format: 'openai',
    adresse: 'https://api.deepseek.com/v1',
    cles: ['DEEPSEEK_API_KEY'],
    modele: 'deepseek-chat',
  },
  xai: {
    format: 'openai',
    adresse: 'https://api.x.ai/v1',
    cles: ['XAI_API_KEY'],
    modele: 'grok-4',
  },
  groq: {
    format: 'openai',
    adresse: 'https://api.groq.com/openai/v1',
    cles: ['GROQ_API_KEY'],
    modele: 'llama-3.3-70b-versatile',
  },
  openrouter: {
    format: 'openai',
    adresse: 'https://openrouter.ai/api/v1',
    cles: ['OPENROUTER_API_KEY'],
    modele: 'openai/gpt-4.1',
  },
  together: {
    format: 'openai',
    adresse: 'https://api.together.xyz/v1',
    cles: ['TOGETHER_API_KEY'],
    modele: 'Qwen/Qwen3-235B-A22B-fp8-tput',
  },
  ollama: {
    format: 'openai',
    adresse: 'http://127.0.0.1:11434/v1',
    cles: [],
    adresseEnv: 'SIX_OLLAMA',
    modele: 'qwen3.5:9b',
  },
};

/** @param {{ fournisseur?: any, baseUrl?: string, cle?: string, env?: Record<string,string|undefined> }} o */
export function choisirFournisseur(o = {}) {
  if (
    o.fournisseur &&
    typeof o.fournisseur === 'object' &&
    typeof o.fournisseur.appeler === 'function'
  )
    return { ...o.fournisseur, format: o.fournisseur.format ?? o.fournisseur.nom };
  const env = o.env ?? process.env;
  const nom = String(o.fournisseur || env.SIX_FOURNISSEUR || 'anthropic').toLowerCase();
  const p = FOURNISSEURS[nom];
  if (!p)
    throw new Error(
      `Fournisseur inconnu : ${nom}. Connus : ${Object.keys(FOURNISSEURS).join(', ')} (ou « openai » / « anthropic » avec baseUrl).`,
    );
  const baseUrl = o.baseUrl || (p.adresseEnv && env[p.adresseEnv]) || p.adresse;
  const cle = o.cle || p.cles.map((c) => env[c]).find(Boolean) || '';
  const f =
    p.format === 'openai'
      ? fournisseurOpenAI({ baseUrl, cle })
      : fournisseurAnthropic({ baseUrl, cle });
  return { ...f, nom, format: p.format, modeleParDefaut: p.modele };
}
