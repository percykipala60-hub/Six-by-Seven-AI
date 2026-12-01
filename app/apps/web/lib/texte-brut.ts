/**
 * Réponse de Six sans sa mise en forme Markdown (gras, code, titres, tableaux), pour ce qui ne sait pas l'afficher :
 * export PDF d'une réponse, lecture à voix haute. L'écran, lui, la met en forme (components/TexteMis.tsx).
 * Les blocs de code gardent leur contenu.
 */
export function texteBrut(t: string): string {
  return t
    .replace(/^\s*```[^\n]*$/gm, '')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, '')
    .replace(/^\s*\|(.*)\|\s*$/gm, (_l, c: string) =>
      c
        .split('|')
        .map((x) => x.trim())
        .join(' · '),
    )
    .replace(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/gm, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
