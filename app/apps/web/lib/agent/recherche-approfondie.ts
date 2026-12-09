/**
 * Recherche approfondie de Six, sur le modèle de Perplexity : plusieurs requêtes en parallèle, fusion des résultats
 * (rang réciproque, sans doublons), lecture des meilleures pages, puis des sources numérotées [1], [2]… que la réponse
 * cite. Le moteur est Brave Search si BRAVE_SEARCH_API_KEY est défini (résultats fiables, actualités, fraîcheur) ;
 * sinon DuckDuckGo, sans clé (moins fiable, peut être bloqué : la recherche le dit alors au lieu d'inventer).
 */
import { rechercherWeb as rechercherDuckDuckGo } from './recherche-web';

export type Resultat = {
  titre: string;
  url: string;
  extrait: string;
  age?: string;
};

export type Fraicheur = 'jour' | 'semaine' | 'mois' | 'annee';
const FRAICHEUR_BRAVE: Record<Fraicheur, string> = {
  jour: 'pd',
  semaine: 'pw',
  mois: 'pm',
  annee: 'py',
};

const PAGES_LUES = 4;
const EXTRAIT_MAX = 1500;
const REQUETES_MAX = 4;
const RESULTATS_PAR_REQUETE = 8;

/** Brave Search (API officielle, clé dans l'environnement du serveur). Vide si pas de clé ou en cas d'erreur. */
export async function rechercherBrave(
  requete: string,
  fraicheur?: Fraicheur,
  cle = process.env.BRAVE_SEARCH_API_KEY,
): Promise<Resultat[]> {
  if (!cle) return [];
  const u = new URL('https://api.search.brave.com/res/v1/web/search');
  u.searchParams.set('q', requete);
  u.searchParams.set('count', String(RESULTATS_PAR_REQUETE));
  u.searchParams.set('search_lang', 'fr');
  u.searchParams.set('country', 'fr');
  if (fraicheur) u.searchParams.set('freshness', FRAICHEUR_BRAVE[fraicheur]);
  try {
    const r = await fetch(u, {
      headers: { accept: 'application/json', 'x-subscription-token': cle },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return [];
    const json = (await r.json()) as {
      web?: {
        results?: Array<{ title?: string; url?: string; description?: string; age?: string }>;
      };
    };
    return (json.web?.results ?? [])
      .filter((x) => x.url?.startsWith('https://'))
      .map((x) => ({
        titre: String(x.title ?? '')
          .replace(/<[^>]+>/g, '')
          .trim(),
        url: String(x.url),
        extrait: String(x.description ?? '')
          .replace(/<[^>]+>/g, '')
          .trim(),
        age: x.age,
      }));
  } catch {
    return [];
  }
}

/** Une requête : Brave si configuré, sinon DuckDuckGo (adresses seulement, avec un titre tiré de l'adresse). */
export async function rechercher(requete: string, fraicheur?: Fraicheur): Promise<Resultat[]> {
  const brave = await rechercherBrave(requete, fraicheur);
  if (brave.length) return brave;
  const urls = await rechercherDuckDuckGo(requete, RESULTATS_PAR_REQUETE);
  return urls.map((url) => ({ titre: new URL(url).hostname, url, extrait: '' }));
}

/**
 * Fusion de plusieurs listes : une page trouvée par plusieurs requêtes, ou bien classée haut, passe devant.
 * Rang réciproque (1 / (60 + rang)), à partir des listes déjà triées.
 */
export function fusionner(listes: Resultat[][]): Resultat[] {
  const score = new Map<string, { r: Resultat; s: number }>();
  for (const liste of listes)
    liste.forEach((r, i) => {
      const cle = r.url.replace(/[#?].*$/, '').replace(/\/$/, '');
      const e = score.get(cle);
      const gain = 1 / (60 + i);
      if (!e) score.set(cle, { r, s: gain });
      else {
        e.s += gain;
        if (!e.r.extrait && r.extrait) e.r = { ...e.r, extrait: r.extrait };
      }
    });
  return [...score.values()].sort((a, b) => b.s - a.s).map((e) => e.r);
}

/** Sous-requêtes : la question telle quelle, plus celles que l'agent propose (en anglais pour les sujets techniques). */
export function requetesDe(question: string, sousRequetes: unknown): string[] {
  const propres = Array.isArray(sousRequetes)
    ? sousRequetes
        .filter((q): q is string => typeof q === 'string')
        .map((q) => q.trim().slice(0, 200))
        .filter(Boolean)
    : [];
  return [...new Set([question.trim().slice(0, 200), ...propres])]
    .filter(Boolean)
    .slice(0, REQUETES_MAX);
}

/**
 * Recherche approfondie : résultats fusionnés et pages lues, numérotés. La réponse doit citer [n] après chaque
 * information venant d'une source, et ne rien affirmer qui ne soit pas dans les sources.
 */
export async function rechercheApprofondie(
  args: { question?: unknown; sous_requetes?: unknown; fraicheur?: unknown },
  lire: (url: string) => Promise<string>,
): Promise<string> {
  const question = typeof args.question === 'string' ? args.question.trim() : '';
  if (!question) return 'Question vide.';
  const fraicheur = (['jour', 'semaine', 'mois', 'annee'] as const).find(
    (f) => f === args.fraicheur,
  );
  const requetes = requetesDe(question, args.sous_requetes);
  const listes = await Promise.all(requetes.map((q) => rechercher(q, fraicheur)));
  const fusion = fusionner(listes).slice(0, PAGES_LUES * 2);
  if (!fusion.length)
    return `Aucun résultat sur internet pour « ${question} ». Essaie d'autres mots.`;

  const lues = await Promise.all(
    fusion.slice(0, PAGES_LUES).map((r) => lire(r.url).catch(() => '')),
  );
  const blocs = fusion.map((r, i) => {
    const texte = i < PAGES_LUES ? lues[i] : '';
    const extrait = texte ? texte.replace(/\s+/g, ' ').slice(0, EXTRAIT_MAX) : r.extrait;
    return `[${i + 1}] ${r.titre}${r.age ? ` (${r.age})` : ''}\n${r.url}\n${extrait}`;
  });
  return [
    `Sources pour « ${question} » (${requetes.length} recherche${requetes.length > 1 ? 's' : ''}) :`,
    ...blocs,
    "Consigne : réponds à la question en citant [n] après chaque information issue d'une source. N'affirme rien qui ne figure pas dans ces sources ; dis-le si elles se contredisent ou ne suffisent pas.",
  ].join('\n\n');
}
