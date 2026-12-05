/**
 * « Commencer faible pour finir fort » (décidé le 04/12) : chaque demande part avec Vénus (Sonnet), qui écrit bien
 * et coûte moins. Quand la personne montre qu'elle n'est pas satisfaite de la réponse précédente (« c'est pas ça »,
 * « refais », « tu n'as pas compris »…), cette demande passe à Pluton (Opus), le plus puissant, et Six le dit, car
 * elle compte davantage sur le forfait. Un choix explicite de la personne (Mercure, Pluton) est toujours respecté.
 */

/** Expression entre deux limites de mot, accents compris (\b ne voit pas « ça » ni « raté »). */
const mot = (motif: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${motif})(?![\\p{L}\\p{N}])`, 'iu');

const MECONTENT = [
  mot("c['’]?est (?:nul|naze|mauvais|faux|horrible|catastrophique)"),
  mot("n['’]importe quoi"),
  mot(
    "(?:c['’]?est )?pas (?:du tout )?(?:ça|ce que (?:je|j['’]ai)|bon|terrible|top|correct|juste)",
  ),
  mot("(?:tu (?:n['’]as|as) pas|t['’]as pas) (?:bien )?(?:compris|lu|écouté|respecté|fait ce que)"),
  mot('refais|recommence|reprends tout|reprends-le|refait'),
  mot('toujours pas'),
  mot('(?:encore|toujours) (?:raté|faux|mauvais|nul|une erreur)'),
  mot('(?:ça|ca) (?:ne )?(?:marche|fonctionne) (?:toujours )?pas'),
  mot('déçu|déçue|décevant|pas content|pas contente|pas satisfait|mécontent'),
  mot("tu te trompes|t['’]es (?:nul|à côté)|à côté de la plaque|hors sujet|mal fait|bâclé"),
  mot("(?:this is|that['’]?s) (?:wrong|bad|not what)"),
];

/** La demande se plaint de la réponse précédente (« pas mal » n'est pas une plainte). */
export function mecontent(texte: string): boolean {
  const t = texte.replace(/\bpas mal\b/gi, '');
  return MECONTENT.some((r) => r.test(t));
}

/**
 * Gamme à utiliser pour cette demande : Pluton si la personne, restée sur Vénus (le réglage par défaut), se plaint
 * de la réponse précédente ; sinon la gamme choisie.
 */
export function gammePourDemande<G extends string>(
  gamme: G | undefined,
  question: string,
  dejaUneReponse: boolean,
): { gamme: G | 'pluton' | undefined; montee: boolean } {
  if ((gamme === undefined || gamme === 'venus') && dejaUneReponse && mecontent(question))
    return { gamme: 'pluton', montee: true };
  return { gamme, montee: false };
}

/** Pluton est réservé aux forfaits payants : un compte gratuit qui le choisit reste sur Vénus. */
export function gammeGratuite<G extends string>(gamme: G | undefined): G | 'venus' | undefined {
  return gamme === 'pluton' ? 'venus' : gamme;
}

/** Annonce affichée (étape de la tâche, ou fin de la réponse) quand Six passe à Pluton. */
export const ANNONCE_MONTEE =
  'Six passe à Pluton, son modèle le plus puissant, pour corriger le tir : cette demande compte davantage sur votre forfait.';
