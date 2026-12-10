/**
 * Recherche sur le web pour Six : le chercheur CAO et l'outil chercher_web de l'agent.
 *
 * Moteurs, dans l'ordre :
 * 1. Brave Search (API), seulement si BRAVE_SEARCH_API_KEY est configurée : le plus fiable depuis un serveur.
 * 2. DuckDuckGo, version HTML (sans clé).
 * 3. DuckDuckGo Lite (sans clé) : il répond souvent quand la version HTML refuse l'adresse d'un serveur
 *    (« anomaly », code 202).
 * Le premier qui donne des résultats gagne ; un moteur en panne ne fait jamais échouer la recherche.
 */

const UA = 'Mozilla/5.0 (compatible; Six/1.0; assistant de recherche)';
const DELAI = 12_000;

export type ResultatWeb = { titre: string; url: string; extrait: string };

/** Sites qui n'apportent rien à lire (vidéos, réseaux) ou qui ne sont que le moteur lui-même. */
const EXCLUS = /duckduckgo\.com|youtube\.com|facebook\.com|bing\.com\/(?:aclick|ck)/;

const propre = (t: string) =>
  t
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

/** Adresse réelle d'un lien de DuckDuckGo (redirection « uddg= »). */
function adresseDdg(brut: string): string {
  const b = brut.replace(/&amp;/g, '&');
  const u = /[?&]uddg=([^&]+)/.exec(b)?.[1];
  if (u) return decodeURIComponent(u);
  return b.startsWith('//') ? `https:${b}` : b;
}

function garder(liste: ResultatWeb[], n: number): ResultatWeb[] {
  const vus = new Set<string>();
  return liste
    .filter((r) => r.url.startsWith('https://') && !EXCLUS.test(r.url))
    .filter((r) => {
      const cle = r.url.replace(/#.*$/, '').replace(/\/$/, '');
      if (vus.has(cle)) return false;
      vus.add(cle);
      return true;
    })
    .slice(0, n);
}

async function brave(q: string, n: number, cle: string): Promise<ResultatWeb[]> {
  const r = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${Math.min(n, 20)}`,
    {
      headers: { accept: 'application/json', 'x-subscription-token': cle },
      signal: AbortSignal.timeout(DELAI),
    },
  );
  if (!r.ok) return [];
  const d = (await r.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string }[] };
  };
  return (d.web?.results ?? []).map((x) => ({
    titre: propre(x.title ?? ''),
    url: x.url ?? '',
    extrait: propre(x.description ?? ''),
  }));
}

async function ddgHtml(q: string): Promise<ResultatWeb[]> {
  const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
    headers: { 'user-agent': UA, accept: 'text/html' },
    signal: AbortSignal.timeout(DELAI),
  });
  if (r.status !== 200) return [];
  const html = await r.text();
  return html
    .split('class="result results_links')
    .slice(1)
    .map((b) => {
      const lien = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b);
      if (!lien) return null;
      const extrait = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(b)?.[1] ?? '';
      return { titre: propre(lien[2]), url: adresseDdg(lien[1]), extrait: propre(extrait) };
    })
    .filter((x): x is ResultatWeb => x !== null);
}

async function ddgLite(q: string): Promise<ResultatWeb[]> {
  const r = await fetch('https://lite.duckduckgo.com/lite/', {
    method: 'POST',
    headers: {
      'user-agent': UA,
      accept: 'text/html',
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: `q=${encodeURIComponent(q)}`,
    signal: AbortSignal.timeout(DELAI),
  });
  if (r.status !== 200) return [];
  const html = await r.text();
  const liens = [
    ...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/g),
  ];
  const extraits = [...html.matchAll(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/g)];
  return liens.map((m, i) => ({
    titre: propre(m[2]),
    url: adresseDdg(m[1]),
    extrait: propre(extraits[i]?.[1] ?? ''),
  }));
}

/** Résultats de recherche (titre, adresse, extrait), du premier moteur qui répond. Jamais d'exception. */
export async function resultatsWeb(
  requete: string,
  n = 8,
  env: (nom: string) => string | undefined = (nom) => process.env[nom],
): Promise<ResultatWeb[]> {
  const q = requete.trim().slice(0, 200);
  if (!q) return [];
  const cle = env('BRAVE_SEARCH_API_KEY');
  const moteurs: (() => Promise<ResultatWeb[]>)[] = [
    ...(cle ? [() => brave(q, n, cle)] : []),
    () => ddgHtml(q),
    () => ddgLite(q),
  ];
  for (const moteur of moteurs) {
    const r = garder(await moteur().catch(() => []), n);
    if (r.length) return r;
  }
  return [];
}

/** Recherche web : les premières adresses de résultats. */
export async function rechercherWeb(requete: string, n = 4): Promise<string[]> {
  return (await resultatsWeb(requete, n)).map((r) => r.url);
}

/** Résultats lisibles pour l'agent : titre, adresse et extrait de chaque page trouvée. */
export async function chercherWeb(requete: unknown): Promise<string> {
  const q = typeof requete === 'string' ? requete.trim().slice(0, 200) : '';
  if (!q) return 'Recherche vide.';
  const r = await resultatsWeb(q, 8);
  return r.length
    ? `Résultats web pour « ${q} » (lis les meilleures pages avec lire_page) :\n${r
        .map((x) => `- ${x.titre || x.url} — ${x.url}\n  ${x.extrait}`)
        .join('\n')}`
    : `Aucun résultat pour « ${q} » (ou recherche injoignable pour le moment). Essaie d'autres mots (en anglais aussi).`;
}
