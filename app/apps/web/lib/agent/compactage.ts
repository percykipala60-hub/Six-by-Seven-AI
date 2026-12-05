import type { ImageAgent, MessageAgent } from './types';

/**
 * Compactage pendant une longue tâche (comme les grands agents) : quand le contexte devient trop gros (pages lues,
 * résultats d'outils), le début de la tâche est résumé en un seul bloc par un modèle léger, et seules les dernières
 * étapes restent en entier. Six n'oublie pas tout : il garde une mini-mémoire de ce qui est fait, des chiffres, des
 * chemins et des sources, et continue. La discussion elle-même est déjà compactée par l'app (lib/memoire-discussion.ts).
 */

/** Contexte d'un grand modèle au-delà duquel on compacte (en caractères, environ 85 000 jetons). */
export const SEUIL_GRAND = 300_000;
/** Une image compte pour environ 1 600 jetons. */
const PAR_IMAGE = 5_500;
/** Dernières étapes de l'agent gardées en entier (une étape = sa réponse et les résultats de ses outils). */
const ETAPES_GARDEES = 3;
/** Ce qu'on donne au résumeur : chaque résultat d'outil raccourci, le tout borné (la fin compte plus). */
const PAR_RESULTAT = 3_000;
const EXTRAIT_MAX = 60_000;

/** Seuil pour un petit modèle local : une part de sa fenêtre de contexte (en caractères). */
export function seuilPetit(): number {
  const contexte = Number(process.env.IA_LOCALE_CONTEXTE) || 8192;
  return Math.floor(contexte * 3 * 0.6);
}

export function tailleContexte(messages: MessageAgent[]): number {
  return messages.reduce(
    (t, m) =>
      t +
      m.content.length +
      (m.role === 'user' ? (m.images?.length ?? 0) * PAR_IMAGE : 0) +
      (m.role === 'assistant' ? JSON.stringify(m.appels ?? []).length : 0),
    0,
  );
}

/**
 * Où couper : au début d'une réponse de l'agent (jamais entre un appel d'outil et son résultat), en gardant les
 * ETAPES_GARDEES dernières. null s'il n'y a rien d'utile à compacter.
 */
export function pointDeCoupe(messages: MessageAgent[]): number | null {
  const reponses = messages.flatMap((m, i) => (m.role === 'assistant' ? [i] : []));
  if (reponses.length <= ETAPES_GARDEES) return null;
  const coupe = reponses[reponses.length - ETAPES_GARDEES];
  return coupe !== undefined && coupe >= 2 ? coupe : null;
}

const court = (t: string, max: number) =>
  t.length <= max
    ? t
    : `${t.slice(0, Math.floor(max * 0.7))} […] ${t.slice(-Math.floor(max * 0.25))}`;

/** Le début de la tâche en texte, pour le résumeur. */
export function extraitTache(messages: MessageAgent[]): string {
  const texte = messages
    .map((m) => {
      if (m.role === 'user')
        return `Personne : ${court(m.content, 8_000)}${m.images?.length ? ` [${m.images.length} image(s)]` : ''}`;
      if (m.role === 'assistant')
        return `Six : ${court(m.content, 4_000)}${
          m.appels?.length
            ? `\n${m.appels.map((a) => `→ ${a.nom} ${court(JSON.stringify(a.args), 600)}`).join('\n')}`
            : ''
        }`;
      return `Résultat de ${m.nom} : ${court(m.content, PAR_RESULTAT)}`;
    })
    .join('\n\n');
  return texte.length <= EXTRAIT_MAX ? texte : `[…]\n${texte.slice(-EXTRAIT_MAX)}`;
}

export const CONSIGNE_COMPACTAGE = `Tu résumes le début d'une tâche faite par un agent, pour qu'il continue sans relire ce début.
Écris un seul bloc, sans introduction :
- la demande et toutes ses précisions (longueur, format, mise en page, nom de fichier…) ;
- ce qui a déjà été fait, étape par étape, et les fichiers créés avec leur chemin exact ;
- les résultats utiles : faits, chiffres, citations courtes, avec leurs sources (adresses exactes) ;
- ce qui reste à faire.
Garde exactement les noms, nombres, chemins et adresses. 1 500 mots au plus.`;

/**
 * Compacte le début de la tâche en un bloc. Renvoie les nouveaux messages (le bloc, puis les dernières étapes en
 * entier), ou null si rien n'a pu être compacté (la tâche continue alors telle quelle).
 */
export async function compacter(
  messages: MessageAgent[],
  question: string,
  resumer: (consigne: string, texte: string) => Promise<string>,
): Promise<MessageAgent[] | null> {
  const coupe = pointDeCoupe(messages);
  if (coupe === null) return null;
  const debut = messages.slice(0, coupe);
  const resume = (await resumer(CONSIGNE_COMPACTAGE, extraitTache(debut)))
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  if (resume.length < 40) return null;
  // Les photos données par la personne restent (l'objet à modéliser, la capture à lire…).
  const images: ImageAgent[] = debut
    .flatMap((m) => (m.role === 'user' ? (m.images ?? []) : []))
    .slice(-4);
  return [
    {
      role: 'user',
      content: `Demande en cours : ${question}

Le début de cette tâche a été compacté pour ne pas saturer ta mémoire. Voici ce qui a déjà été fait (les détails exacts des pages lues ne sont plus là : relis une source si tu en as besoin) :
${resume}`,
      ...(images.length ? { images } : {}),
    },
    ...messages.slice(coupe),
  ];
}
