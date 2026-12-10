/**
 * Sources web d'une réponse, comme dans un moteur de réponse (Perplexity) : chaque page trouvée ou lue reçoit un
 * numéro fixe pour toute la tâche ; l'agent cite « [n] » après chaque fait, et l'app montre ces numéros comme des
 * liens, puis les sources en cartes sous la réponse.
 *
 * Les numéros sont donnés par Six (jamais par le modèle) : un numéro cité qui ne correspond à aucune source est
 * retiré de la réponse, pour qu'aucune citation ne soit inventée.
 */

export type SourceWeb = {
  n: number;
  url: string;
  titre: string;
  extrait?: string;
  /** Page réellement lue (lire_page), pas seulement vue dans les résultats d'une recherche. */
  lue?: boolean;
};

const MAX_SOURCES = 40;

function cle(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.href.replace(/\/$/, '').toLowerCase();
  } catch {
    return url;
  }
}

export function creerRegistreSources() {
  const parCle = new Map<string, SourceWeb>();
  const numero = (url: string, titre: string, extrait?: string, lue = false): number | null => {
    if (!/^https?:\/\//i.test(url)) return null;
    const k = cle(url);
    const deja = parCle.get(k);
    if (deja) {
      if (lue) deja.lue = true;
      if (titre && (!deja.titre || deja.titre === deja.url)) deja.titre = titre;
      return deja.n;
    }
    if (parCle.size >= MAX_SOURCES) return null;
    const s: SourceWeb = {
      n: parCle.size + 1,
      url,
      titre: titre || url,
      ...(extrait ? { extrait } : {}),
    };
    if (lue) s.lue = true;
    parCle.set(k, s);
    return s.n;
  };

  return {
    /**
     * Résultat d'un outil réécrit avec les numéros des sources, pour que le modèle cite [n]. Les autres outils
     * passent tels quels.
     */
    numeroter(nom: string, resultat: string): string {
      if (nom === 'chercher_web') {
        const lignes = resultat.split('\n');
        return lignes
          .map((l, i) => {
            const m = /^- (.*) — (https?:\/\/\S+)$/.exec(l);
            if (!m) return l;
            const extrait = /^\s{2}(.*)$/.exec(lignes[i + 1] ?? '')?.[1];
            const n = numero(m[2], m[1], extrait);
            return n ? `[${n}] ${m[1]} — ${m[2]}` : l;
          })
          .join('\n');
      }
      if (nom === 'lire_page') {
        // Lecture par le serveur (« Page : url\nTitre : t ») ou dans le navigateur de l'app (« Page « t » — url »).
        const serveur = /^Page : (https?:\/\/\S+)(?:\nTitre : ([^\n]*))?/.exec(resultat);
        const navigateur = /^Page « ([^\n]*?) » — (https?:\/\/\S+)/.exec(resultat);
        const url = serveur?.[1] ?? navigateur?.[2];
        if (!url) return resultat;
        const n = numero(url, (serveur?.[2] ?? navigateur?.[1] ?? '').trim(), undefined, true);
        return n ? `Source [${n}]\n${resultat}` : resultat;
      }
      return resultat;
    },
    liste(): SourceWeb[] {
      return [...parCle.values()].sort((a, b) => a.n - b.n);
    },
  };
}

export type RegistreSources = ReturnType<typeof creerRegistreSources>;

/** « [3] » collé à un nom (« tab[3] ») ou suivi d'une adresse (lien Markdown) n'est pas une citation. */
/** Marque d'une citation retirée (caractère à usage privé, absent d'un vrai texte). */
const RETIREE = '\uE000';

const CITATION = /(?<![A-Za-zÀ-ÿ_])\[(\d{1,2})\](?!\()/g;

/** Remplace les citations hors du code (blocs ``` et `code`), qui reste intact. */
function horsCode(texte: string, f: (brut: string, n: string) => string): string {
  return texte
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((morceau, i) => (i % 2 ? morceau : morceau.replace(CITATION, f)))
    .join('');
}

/**
 * Réponse finale et sources à montrer : les sources citées (dans l'ordre des numéros) ; sans citation, les pages
 * lues. Les citations qui ne renvoient à aucune source connue sont retirées.
 */
export function sourcesDeLaReponse(
  reponse: string,
  registre: RegistreSources,
): { reponse: string; sources: SourceWeb[] } {
  const toutes = registre.liste();
  if (!toutes.length) return { reponse, sources: [] };
  const parNumero = new Map(toutes.map((s) => [s.n, s]));
  const citees = new Set<number>();
  const nettoyee = horsCode(reponse, (brut, n) => {
    const s = parNumero.get(Number(n));
    if (!s) return RETIREE;
    citees.add(s.n);
    return brut;
  }).replace(/ ?\uE000/g, ''); // une citation retirée n'en laisse pas l'espace qui la précédait
  const sources = citees.size
    ? toutes.filter((s) => citees.has(s.n))
    : toutes.filter((s) => s.lue).slice(0, 8);
  return { reponse: nettoyee, sources };
}

/** « [3] » → lien Markdown vers la source 3, pour l'affichage (TexteMis montre les liens numérotés en pastilles). */
export function lierCitations(texte: string, sources: SourceWeb[] | undefined): string {
  if (!sources?.length) return texte;
  const parNumero = new Map(sources.map((s) => [s.n, s.url]));
  return horsCode(texte, (brut, n) => {
    const url = parNumero.get(Number(n));
    return url ? `[${n}](${url})` : brut;
  });
}
