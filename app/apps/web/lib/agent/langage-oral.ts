/**
 * Ce que la personne veut dire, pas seulement les mots exacts : on parle à Six comme à l'oral.
 * « Va directement sur solide » = ouvrir SolidWorks ; « touche la souris », « prends la main », « j'insiste, fais-le
 * toi-même » = le faire soi-même à l'écran (premier plan), sous ses yeux.
 * Partagé par les règles du chef (lib/routeur-regles.ts), l'agent (pont-ordinateur) et le navigateur interne
 * (demande-navigation : « va sur solide » n'est pas un site).
 */

/** Applications nommées comme on les dit ou les tape (fautes, raccourcis, noms familiers). */
export const APPLI_ORALE =
  /(?<![\wÀ-ÿ])(solid ?works?|solides?|solid|sw|catia|freecad|fusion 360|ltspice|word|ms word|excel|exel|excell|power ?points?|ppt|bloc[- ]?notes?|le bloc|notepad|calculatrice|calculette|calc|explorateur(?: de fichiers)?|explo|paint|outlook|teams|vlc|spotify)(?![\wÀ-ÿ])/i;

/** « touche la souris », « prends la main », « fais-le toi-même », « à la souris », « devant moi », « je veux te voir ». */
export const SOURIS =
  /(?<![\wÀ-ÿ])((?:touche|prends|prend|utilise|bouge|attrape|saisis|tiens)[- ](?:la |ta )?souris|(?:à|a|avec) la souris|au clavier|prends la main|prend la main|prends le contr[ôo]le|fais[- ]le (?:toi[- ]m[êe]me|à la main|devant moi)|toi[- ]m[êe]me (?:à|a|sur) l['’]?[ée]cran|à la main|devant moi|sous mes yeux|je veux (?:te )?voir|que je (?:te )?voie)(?![\wÀ-ÿ])/i;

/**
 * Format de fichier, pas application (03/12, demandé : « fais le rapport en Word, ça ne veut pas dire fais le rapport
 * sur Word ; en PDF, en MD, en TXT ») : « en Word », « au format Excel », « un fichier Word », « version PDF », « .docx »
 * disent la forme du fichier rendu. « Sur Word », « dans Word », « ouvre Word » disent l'application.
 */
const FORMAT_FICHIER =
  /(?<![\wÀ-ÿ])(?:en|au format|sous format|sous forme(?: d['’]un)?(?: fichier)?|format|version|(?:un |le |en )?fichier|(?:un |le )?document|export(?:e|er)? en|converti[rs]? en|enregistre(?:-le)? en)\s+(?:\.?)(word|docx?|excel|xlsx?|power ?point|pptx?|pdf|md|markdown|txt|texte|html|csv|odt)(?![\wÀ-ÿ])|(?<![\wÀ-ÿ])\.(docx?|xlsx?|pptx?|pdf|md|txt|csv|odt)(?![\wÀ-ÿ])/gi;

/** La demande sans ses mentions de format (« en Word », « en PDF ») : ce qui reste dit s'il faut une application. */
export function sansFormat(q: string): string {
  return q.replace(FORMAT_FICHIER, ' ');
}

/** « Va sur solide », « mets-toi sur exel », « entre dans word » : aller DANS une application, pas sur un site. */
const ALLER_DANS_APPLI = new RegExp(
  String.raw`(?<![\wÀ-ÿ])(?:va|vas|aller|allons|file|passe|entre|mets[- ]toi|rends[- ]toi|ouvre(?:[- ]moi)?|lance(?:[- ]moi)?|d[ée]marre)\s+(?:directement\s+|vite\s+|tout de suite\s+)?(?:sur|dans|en)?\s*(?:le |la |l['’]|mon |ma )?` +
    String.raw`(?:${APPLI_ORALE.source.replace('(?<![\\wÀ-ÿ])', '')}|(?:les\s+)?(?:param[èe]tres?|r[ée]glages|settings)(?![\wÀ-ÿ])(?:\s+(?:de\s+)?Windows\b|(?!\s+(?:de\b|du\b|d['’]|sur\b|GitHub\b|Google\b|Six\b))))`,
  'i',
);

export function demandeApplication(q: string): boolean {
  return ALLER_DANS_APPLI.test(q);
}

export function demandeSouris(q: string): boolean {
  return SOURIS.test(q);
}
