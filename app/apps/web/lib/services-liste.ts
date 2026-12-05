/**
 * Services que Six sait relier directement (côté app et serveur). Le bloc de code de chaque service dans une réponse
 * devient une carte : Six prépare, la personne relie son compte si besoin, puis clique pour lancer l'action.
 */
export const SERVICES = {
  canva: {
    nom: 'Canva',
    aide: 'Créer vos présentations directement dans votre compte Canva, après votre clic',
    bloc: 'canva',
    bouton: 'Créer dans Canva',
  },
  slack: {
    nom: 'Slack',
    aide: 'Envoyer un message dans vos canaux Slack, en votre nom, après votre clic',
    bloc: 'slack',
    bouton: 'Envoyer sur Slack',
  },
  notion: {
    nom: 'Notion',
    aide: 'Créer des pages dans votre espace Notion, après votre clic',
    bloc: 'notion',
    bouton: 'Créer dans Notion',
  },
  github: {
    nom: 'GitHub',
    aide: 'Créer des dépôts sur votre compte GitHub, après votre clic',
    bloc: 'github-depot',
    bouton: 'Créer le dépôt',
  },
} as const;

export type ServiceOAuth = keyof typeof SERVICES;

export const LANGUES_SERVICES = /^(canva|slack|notion|github-depot)$/i;

export function serviceDuBloc(langue: string): ServiceOAuth | null {
  const l = langue.toLowerCase();
  for (const [k, v] of Object.entries(SERVICES)) if (v.bloc === l) return k as ServiceOAuth;
  return null;
}

/** Lignes d'en-tête « Clé : valeur » au début d'un bloc, puis le corps. */
export function lireEntetes(
  texte: string,
  cles: string[],
): { champs: Record<string, string>; corps: string } {
  const lignes = texte.replace(/\r\n/g, '\n').split('\n');
  const champs: Record<string, string> = {};
  let i = 0;
  const motif = new RegExp(`^\\s*(${cles.join('|')})\\s*:\\s*(.*)$`, 'i');
  for (; i < lignes.length; i++) {
    const m = motif.exec(lignes[i]);
    if (!m) break;
    const cle = cles.find((c) => c.toLowerCase() === m[1].toLowerCase()) ?? m[1];
    champs[cle] = m[2].trim();
  }
  while (i < lignes.length && !lignes[i].trim()) i++;
  return { champs, corps: lignes.slice(i).join('\n').trim() };
}

/** Nom de dépôt GitHub accepté (lettres, chiffres, tirets, points, soulignés). */
export function nomDepot(v: string): string {
  return v
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^\w.-]/g, '')
    .slice(0, 100);
}
