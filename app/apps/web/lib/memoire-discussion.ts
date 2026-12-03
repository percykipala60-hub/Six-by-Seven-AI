import type { ChatMessage } from './types';

/**
 * Mémoire d'une discussion longue (03/12, demandé : « il doit retenir ce qu'on a dit avant et ne pas l'oublier… quand
 * on va compacter, il va faire un fichier mémoratif qu'il va relire au lieu de lire toute la conversation. En arrière-
 * plan bien sûr »).
 *
 * Le modèle ne peut pas tout relire : au-delà d'une quarantaine de messages, les plus anciens étaient simplement
 * oubliés. Désormais, quand la discussion s'allonge, Six résume en arrière-plan la partie ancienne (en reprenant le
 * résumé précédent) ; à chaque demande, il reçoit ce résumé, puis les messages récents en entier.
 *
 * Le résumé est rangé avec la discussion (lib/seven-chats.ts) ; `jusqua` repère le dernier message résumé (par son
 * contenu et sa date), ce qui reste juste même quand les plus vieux messages sortent de la liste gardée.
 */
export const RESUME_MAX = 6000;
/** Messages récents toujours envoyés en entier, jamais résumés. */
export const GARDER_RECENTS = 12;
/** Au-delà de ce nombre de messages non résumés, Six compacte (en gardant les GARDER_RECENTS derniers). */
export const SEUIL_COMPACTER = 24;
/**
 * Au-delà de ce volume de texte non résumé (en caractères, environ 15 000 mots), Six compacte aussi, même avec peu de
 * messages : quelques très longs messages (documents collés, code) remplissent le contexte aussi vite que beaucoup de
 * petits.
 */
export const SEUIL_CARACTERES = 60_000;
/** « /compacter » : tout est résumé sauf la dernière question et sa réponse. */
export const GARDER_MANUEL = 2;
/** Longueur gardée de chaque message dans ce qu'on donne à résumer. */
const PAR_MESSAGE = 1500;

export type ResumeDiscussion = { texte: string; jusqua: string };

export const CONSIGNE_RESUME =
  "Tu es la mémoire de Six. Tu reçois le résumé déjà fait d'une discussion (s'il existe) et la suite de cette discussion entre la personne et Six. Écris le nouveau résumé, qui remplace l'ancien : Six le relira au lieu de toute la discussion, il ne doit donc rien perdre d'important (reprends tout ce qui compte de l'ancien résumé). Écris en français, avec exactement ces parties, en courtes lignes « - … » :\n" +
  "1. Ce que la personne veut : son but, ses demandes, ses consignes et préférences, ce qu'elle a refusé.\n" +
  '2. Ses messages importants, mot pour mot entre « » (corrections, consignes, décisions).\n' +
  '3. Décisions prises et faits donnés (chiffres, dates, noms).\n' +
  '4. Fichiers, dossiers, sites et logiciels en jeu (noms exacts).\n' +
  '5. Ce que Six a déjà fait ou produit, et les erreurs à ne pas refaire.\n' +
  "6. En cours et reste à faire (ce sur quoi on travaillait en dernier d'abord).\n" +
  'Laisse les politesses et les répétitions ; 40 lignes au plus. Ne réponds à rien : écris seulement le résumé.';

/** Repère d'un message : son rôle, sa date et le début de son texte. */
export function repere(m: ChatMessage): string {
  return `${m.role}|${m.date ?? ''}|${m.content.slice(0, 120)}`;
}

/** Nombre de messages du début de la liste déjà couverts par le résumé. */
export function couverts(messages: ChatMessage[], resume?: ResumeDiscussion): number {
  if (!resume?.texte) return 0;
  for (let i = messages.length - 1; i >= 0; i--)
    if (repere(messages[i]) === resume.jusqua) return i + 1;
  // Le message repère est sorti de la liste gardée : tout ce qui reste est plus récent que le résumé.
  return 0;
}

/**
 * Les messages à résumer maintenant (null : rien à compacter). Automatique : trop de messages ou trop de texte non
 * résumés. Manuel (« /compacter ») : tout ce qui n'est pas encore résumé, sauf le dernier échange.
 */
export function aCompacter(
  messages: ChatMessage[],
  resume?: ResumeDiscussion,
  manuel = false,
): { de: number; a: number } | null {
  const de = couverts(messages, resume);
  const n = messages.length;
  if (manuel) return n - GARDER_MANUEL > de ? { de, a: n - GARDER_MANUEL } : null;
  if (n - de > SEUIL_COMPACTER) return { de, a: n - GARDER_RECENTS };
  const volume = messages.slice(de).reduce((t, m) => t + m.content.length, 0);
  if (volume <= SEUIL_CARACTERES) return null;
  // Peu de messages mais très longs : on garde quand même les récents en entier, ou au moins le dernier échange.
  const a = n - GARDER_RECENTS > de ? n - GARDER_RECENTS : n - GARDER_MANUEL;
  return a > de ? { de, a } : null;
}

/** La partie de la discussion à résumer, en texte (« Personne : … », « Six : … »). */
export function extraitAResumer(messages: ChatMessage[]): string {
  return messages
    .filter((m) => m.content.trim())
    .map((m) => {
      const t = m.content.replace(/\s+\n/g, '\n').trim();
      const court =
        t.length <= PAR_MESSAGE
          ? t
          : `${t.slice(0, Math.floor(PAR_MESSAGE * 0.7))} […] ${t.slice(-Math.floor(PAR_MESSAGE * 0.25))}`;
      return `${m.role === 'user' ? 'Personne' : 'Six'} : ${court}`;
    })
    .join('\n\n');
}

/** Ce que le modèle reçoit en tête de discussion : le résumé, puis Six qui confirme s'en souvenir. */
export function messagesMemoire(resume: string): { role: 'user' | 'assistant'; content: string }[] {
  return [
    {
      role: 'user',
      content: `Mémoire de cette discussion — résumé de ce qui a été dit plus tôt (les messages plus anciens ne sont plus affichés ici, mais ils comptent) :\n${resume}`,
    },
    {
      role: 'assistant',
      content: 'C’est noté : je m’en souviens et je continue à partir de là.',
    },
  ];
}
