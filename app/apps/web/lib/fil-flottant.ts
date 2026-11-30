/**
 * Derniers messages de la discussion, pour la barre posée par-dessus le site (app de bureau) : quand la personne
 * ouvre « Voir la conversation », elle s'affiche dans cette couche transparente, au-dessus du site, sans le couper.
 * SevenChat publie ; NavigateurNatif lit et transmet à la couche.
 */

export type MessageFil = { role: 'user' | 'assistant'; texte: string };

let fil: MessageFil[] = [];
const abonnes = new Set<() => void>();

export function publierFil(messages: { role: string; content: string }[]): void {
  fil = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-12)
    .map((m) => ({
      role: m.role as MessageFil['role'],
      texte: m.content.length > 1500 ? `${m.content.slice(0, 1500)}…` : m.content,
    }));
  abonnes.forEach((f) => f());
}

export function lireFil(): MessageFil[] {
  return fil;
}

export function ecouterFil(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}
