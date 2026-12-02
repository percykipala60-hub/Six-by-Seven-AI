/** Recherche sur le web (DuckDuckGo, sans clé) pour Six : le chercheur CAO et l'outil chercher_web de l'agent. */

const UA = 'Mozilla/5.0 (compatible; Six/1.0; assistant de recherche)';

/** Recherche web (DuckDuckGo, version HTML sans clé) : les premières adresses de résultats. */
export async function rechercherWeb(requete: string, n = 4): Promise<string[]> {
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(requete)}`, {
      headers: { 'user-agent': UA, accept: 'text/html' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return [];
    const html = await r.text();
    const liens = [...html.matchAll(/class="result__a"[^>]*href="([^"]+)"/g)]
      .map((m) => {
        const brut = m[1].replace(/&amp;/g, '&');
        const u = /[?&]uddg=([^&]+)/.exec(brut)?.[1];
        return u ? decodeURIComponent(u) : brut.startsWith('http') ? brut : '';
      })
      .filter(
        (u) => u.startsWith('https://') && !/duckduckgo\.com|youtube\.com|facebook\.com/.test(u),
      );
    return [...new Set(liens)].slice(0, n);
  } catch {
    return [];
  }
}

/** Résultats lisibles pour l'agent : titre, adresse et extrait de chaque page trouvée. */
export async function chercherWeb(requete: unknown): Promise<string> {
  const q = typeof requete === 'string' ? requete.trim().slice(0, 200) : '';
  if (!q) return 'Recherche vide.';
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers: { 'user-agent': UA, accept: 'text/html' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return `La recherche a échoué (${r.status}). Réessaie avec d'autres mots.`;
    const html = await r.text();
    const propre = (t: string) =>
      t
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
    const blocs = html.split('class="result results_links').slice(1, 8);
    const lignes = blocs
      .map((b) => {
        const lien = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b);
        if (!lien) return '';
        const brut = lien[1].replace(/&amp;/g, '&');
        const u = /[?&]uddg=([^&]+)/.exec(brut)?.[1];
        const url = u ? decodeURIComponent(u) : brut;
        const extrait = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(b)?.[1] ?? '';
        return url.startsWith('http') ? `- ${propre(lien[2])} — ${url}\n  ${propre(extrait)}` : '';
      })
      .filter(Boolean);
    return lignes.length
      ? `Résultats web pour « ${q} » (lis les meilleures pages avec lire_page) :\n${lignes.join('\n')}`
      : `Aucun résultat pour « ${q} ». Essaie d'autres mots (en anglais aussi).`;
  } catch {
    return 'Recherche web injoignable pour le moment. Réessaie dans un instant.';
  }
}
