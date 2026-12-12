/**
 * Derniers messages de la discussion, pour la barre posée par-dessus le site (app de bureau) : quand la personne
 * ouvre « Voir la conversation », elle s'affiche dans cette couche transparente, au-dessus du site, sans le couper.
 * SevenChat publie ; NavigateurNatif lit et transmet à la couche.
 */

export type MessageFil = { role: 'user' | 'assistant'; texte: string };

let fil: MessageFil[] = [];
const abonnes = new Set<() => void>();

/**
 * La couche affiche du texte simple : les marques de mise en forme (gras, titres, liens, code) sont retirées pour ne
 * pas apparaître telles quelles (« **Points à retenir** », « [Site](https://…) »). Un lien garde son texte.
 */
export function texteSimple(t: string): string {
  return t
    .replace(/```[a-z0-9-]*\n?/gi, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^(\s*)[-*+]\s+/gm, '$1• ')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * attente : la question vient de partir et Six n'a pas encore répondu. Elle s'affiche tout de suite dans la couche,
 * suivie de « Six réfléchit… », pour qu'on sache que le message est bien parti (avant, il n'apparaissait qu'avec la
 * réponse).
 */
export function publierFil(messages: { role: string; content: string }[], attente = ''): void {
  const liste = messages.filter(
    (m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim(),
  );
  const derniere = liste.at(-1);
  const enCours = attente.trim();
  if (enCours && !(derniere?.role === 'user' && derniere.content.trim() === enCours))
    liste.push({ role: 'user', content: enCours });
  if (enCours) liste.push({ role: 'assistant', content: 'Six réfléchit…' });
  fil = liste.slice(-12).map((m) => {
    const texte = m.role === 'assistant' ? texteSimple(m.content) : m.content;
    return {
      role: m.role as MessageFil['role'],
      texte: texte.length > 1500 ? `${texte.slice(0, 1500)}…` : texte,
    };
  });
  abonnes.forEach((f) => f());
}

export function lireFil(): MessageFil[] {
  return fil;
}

export function ecouterFil(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

/** Pièces jointes de la barre, montrées en aperçu dans la couche (image, capture, vidéo, document). */
export type PieceFil = { genre: string; nom: string; apercu?: string };
let pieces: PieceFil[] = [];

export function publierPieces(liste: { genre: string; nom: string; apercu?: string }[]): void {
  pieces = liste.slice(0, 12).map((p) => ({ genre: p.genre, nom: p.nom, apercu: p.apercu }));
  abonnes.forEach((f) => f());
}

export function lirePieces(): PieceFil[] {
  return pieces;
}
