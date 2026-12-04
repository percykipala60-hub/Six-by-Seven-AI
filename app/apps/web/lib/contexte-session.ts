import type { ChatMessage } from './types';

/**
 * Contexte d'une discussion, détaillé : combien de la mémoire de travail
 * du modèle est occupé, et par quoi (messages, consignes et outils), et ce qui reste libre.
 * Les chiffres viennent du dernier appel (jetons d'entrée et de sortie renvoyés par le modèle) ; la part des messages
 * est estimée sur l'appareil (environ 3,8 caractères par jeton en français).
 */
export type PartContexte = { cle: 'messages' | 'consignes' | 'libre'; nom: string; jetons: number };
export type Contexte = {
  max: number;
  utilise: number;
  pct: number;
  parts: PartContexte[];
  /** Le modèle n'a pas encore répondu dans cette discussion : seule l'estimation des messages est connue. */
  estime: boolean;
};

/** Taille de la mémoire de travail selon le modèle qui a répondu en dernier. */
export function fenetreContexte(modele?: string): number {
  const m = (modele ?? '').toLowerCase();
  if (/gemini/.test(m)) return 1_000_000;
  // Claude 5 (Sonnet, Opus, Haiku, Fable) et Claude 4.6 et plus : 1 million de jetons ; plus anciens : 200 000.
  if (/claude-(opus|sonnet|haiku|fable)-5|claude-(opus|sonnet)-4-[6-9]/.test(m)) return 1_000_000;
  if (/claude|anthropic/.test(m)) return 200_000;
  if (/gpt|openai|o[34]-/.test(m)) return 128_000;
  if (/deepseek|mistral|llama|openrouter/.test(m)) return 128_000;
  // Modèles locaux de Six (Ollama) : même taille que num_ctx de lib/ai.ts (IA_LOCALE_CONTEXTE, recopiée pour l'écran
  // dans NEXT_PUBLIC_IA_LOCALE_CONTEXTE), 8192 par défaut.
  return Number(process.env.NEXT_PUBLIC_IA_LOCALE_CONTEXTE) || 8192;
}

export const estimerJetons = (texte: string) => Math.ceil(texte.length / 3.8);

export function contexteDe(messages: ChatMessage[], modele?: string): Contexte {
  const max = fenetreContexte(modele);
  const enMessages = messages.reduce((n, m) => n + estimerJetons(m.content), 0);
  const dernier = messages.findLast((m) => m.role === 'assistant' && m.usage)?.usage;
  // Dernier appel seulement (une tâche d'agent en fait plusieurs : leur somme n'est pas la mémoire occupée).
  const utiliseBrut = dernier ? (dernier.contexte ?? dernier.entree + dernier.sortie) : enMessages;
  const utilise = Math.min(max, utiliseBrut);
  const msg = Math.min(utilise, enMessages);
  const consignes = Math.max(0, utilise - msg);
  return {
    max,
    utilise,
    pct: Math.min(100, Math.round((1000 * utilise) / max) / 10),
    estime: !dernier,
    parts: [
      { cle: 'messages', nom: 'Messages', jetons: msg },
      { cle: 'consignes', nom: 'Consignes et outils', jetons: consignes },
      { cle: 'libre', nom: 'Espace libre', jetons: Math.max(0, max - utilise) },
    ],
  };
}

/** 859 400 → « 859,4 k » ; 1 000 000 → « 1 M ». */
export function jetonsCourts(n: number): string {
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  if (n >= 1000) return `${(n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k`;
  return String(n);
}
