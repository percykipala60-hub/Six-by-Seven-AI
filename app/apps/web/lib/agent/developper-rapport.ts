/**
 * Développement d'un rapport partie par partie (03/12). Essai réel : « fais un rapport sur la 5G » donnait un bon plan
 * mais 600 mots, et le petit modèle renvoyait le même texte quand le contrôle demandait de l'allonger : écrire 1 500
 * mots d'un seul jet le dépasse. On fait comme un rédacteur : le plan est gardé, puis chaque partie trop courte est
 * réécrite à part, à la longueur voulue, en connaissant le titre, le plan et les références autorisées.
 */

const mots = (t: string) => t.split(/\s+/).filter((m) => /[\p{L}\d]/u.test(m)).length;

const plat = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type Section = { titre: string; texte: string; role: 'intro' | 'conclusion' | 'refs' | 'chapitre' };

function role(titre: string): Section['role'] {
  const c = plat(titre).replace(/^[\d.\s]+/, '');
  if (/^introduction/.test(c)) return 'intro';
  if (/^conclusion/.test(c)) return 'conclusion';
  if (/^(references?|bibliographie|webographie|sources?|annexes?)/.test(c)) return 'refs';
  return 'chapitre';
}

/** Le rapport découpé : ce qui précède la première partie (« # Titre »), puis chaque partie « ## ». */
export function decouper(md: string): { tete: string; sections: Section[] } {
  const lignes = md.replace(/\r\n?/g, '\n').split('\n');
  const tete: string[] = [];
  const sections: Section[] = [];
  for (const l of lignes) {
    const t = /^##\s+(.+)$/.exec(l);
    if (t) sections.push({ titre: t[1].trim(), texte: `${l}\n`, role: role(t[1]) });
    else if (sections.length) sections[sections.length - 1].texte += `${l}\n`;
    else tete.push(l);
  }
  return { tete: tete.join('\n').trim(), sections };
}

/** Longueur visée pour chaque partie : l'introduction et la conclusion plus courtes, le reste aux chapitres. */
export function longueursVisees(sections: Section[], total: number): number[] {
  const chapitres = sections.filter((s) => s.role === 'chapitre').length || 1;
  return sections.map((s) =>
    s.role === 'refs'
      ? 0
      : s.role === 'intro'
        ? Math.round(total * 0.13)
        : s.role === 'conclusion'
          ? Math.round(total * 0.1)
          : Math.round((total * 0.77) / chapitres),
  );
}

export const CONSIGNE_DEVELOPPER =
  "Tu rédiges une partie d'un rapport académique, en français. Tu reçois le titre du rapport, son plan, les références autorisées et la partie telle qu'elle est. Réécris cette partie en la développant à la longueur demandée : garde sa ligne « ## » et ses sous-titres « ### » (tu peux en ajouter), rédige en paragraphes argumentés (idée, explication, exemple, conséquence) reliés par des transitions, sans répéter les autres parties. Cite seulement les références fournies, sous la forme (Auteur, année) ; n'invente ni chiffre, ni date, ni source : sans source, reste qualitatif. Listes à puces seulement pour une courte énumération. Une introduction présente, en plusieurs paragraphes, le contexte, la problématique, les objectifs, la démarche et l'annonce du plan ; une conclusion répond à la problématique, rappelle les apports, puis donne les limites et les perspectives, en plusieurs paragraphes. Ne t'adresse jamais au lecteur. Réponds uniquement par le Markdown de la partie, en commençant par sa ligne « ## ».";

/** Ce que reçoit le rédacteur pour une partie. */
export function entreeDeveloppement(
  tete: string,
  sections: Section[],
  i: number,
  vise: number,
): string {
  const plan = sections
    .map((s) => {
      const sous = [...s.texte.matchAll(/^###\s+(.+)$/gm)].map((m) => `   - ${m[1].trim()}`);
      return [`- ${s.titre}`, ...sous].join('\n');
    })
    .join('\n');
  const refs = sections
    .filter((s) => s.role === 'refs')
    .map((s) => s.texte.trim())
    .join('\n\n');
  return [
    `Titre du rapport : ${tete.replace(/^#\s+/, '').split('\n')[0] || '(sans titre)'}`,
    `Plan :\n${plan}`,
    `Références autorisées :\n${refs || '(aucune : ne cite aucune source)'}`,
    `Partie à développer, à environ ${vise} mots :\n${sections[i].texte.trim()}`,
  ].join('\n\n');
}

/**
 * Développe les parties trop courtes (moins de 60 % de leur longueur visée), une par une. Une réécriture ratée
 * (vide, plus courte, sans sa ligne « ## ») est ignorée : la partie d'origine reste.
 */
export async function developperRapport(
  md: string,
  total: number,
  rediger: (systeme: string, texte: string, jetons: number) => Promise<string>,
  surPartie?: (titre: string) => void,
): Promise<string> {
  const { tete, sections } = decouper(md);
  if (!sections.length) return md;
  const visees = longueursVisees(sections, total);
  for (let i = 0; i < sections.length; i++) {
    const vise = visees[i];
    if (!vise || mots(sections[i].texte) >= vise * 0.6) continue;
    surPartie?.(sections[i].titre);
    let nouveau: string;
    try {
      nouveau = (
        await rediger(
          CONSIGNE_DEVELOPPER,
          entreeDeveloppement(tete, sections, i, vise),
          Math.min(3500, Math.round(vise * 2.6) + 200),
        )
      )
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```(?:markdown|md)?\s*|```\s*$/g, '')
        .trim();
    } catch {
      continue;
    }
    const debut = nouveau.search(/^##\s+/m);
    if (debut < 0) continue;
    nouveau = nouveau.slice(debut);
    // Une seule partie : on s'arrête à la partie suivante si le rédacteur a continué.
    const suivante = nouveau.slice(3).search(/^##\s+/m);
    if (suivante >= 0) nouveau = nouveau.slice(0, suivante + 3);
    // Le titre de la partie reste celui du plan.
    nouveau = nouveau.replace(/^##\s+.+$/m, `## ${sections[i].titre}`);
    if (mots(nouveau) > mots(sections[i].texte)) sections[i].texte = `${nouveau.trim()}\n\n`;
  }
  return `${tete}\n\n${sections.map((s) => s.texte.trim()).join('\n\n')}\n`;
}
