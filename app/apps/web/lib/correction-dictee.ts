/**
 * Correction de fin de dictée (03/12, demandé : « je peux avoir pensé des choses, mais c'est mal écrit ; et puis
 * directement, boum, ça se réécrit correctement »). Quand la personne a fini de dicter, le texte brut s'affiche dans la
 * barre, puis se réécrit tout seul, proprement : orthographe, ponctuation, mots mal entendus, hésitations retirées.
 * Ses mots et son sens restent les siens : rien n'est reformulé ni ajouté. Partagé page / serveur.
 */
export const CONSIGNE_CORRECTION_DICTEE =
  "Tu corriges une dictée vocale, en français. Réécris le texte tel que la personne voulait l'écrire : orthographe, accords, ponctuation, majuscules, mots mal reconnus par la dictée (« ex elle » = Excel, « sol id works » ou « solide » = SolidWorks, « ouorde » = Word), hésitations et faux départs retirés (« euh », « bon bah », un mot répété par erreur, une phrase recommencée : garde la version finale). Garde ses mots, son ton, le tutoiement ou le vouvoiement, et l'ordre de ses idées : ne reformule pas, ne résume pas, n'ajoute rien, ne réponds pas à ce qu'elle demande. Un nom que tu ne connais pas reste tel quel. Ne traduis jamais : le texte reste dans la langue où il a été dicté. Réponds seulement par le texte corrigé.";

/** Le texte corrigé est-il acceptable ? Sinon on garde la dictée telle quelle (jamais pire qu'avant). */
export function correctionAcceptable(dicte: string, corrige: string): boolean {
  const a = dicte.trim();
  const b = corrige.trim();
  if (!b || b === a) return false;
  // Pas une réponse à la demande, pas un texte inventé ou tronqué.
  if (/^(voici|bien s[ûu]r|d['’]accord|je (vais|peux)|texte corrig[ée])/i.test(b)) return false;
  return b.length >= a.length * 0.5 && b.length <= a.length * 1.4 + 20;
}

/** Nettoie la réponse du modèle (réflexion, guillemets, préfixe). */
export function nettoyerCorrection(t: string): string {
  return t
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^(texte corrig[ée]\s*:\s*)/i, '')
    .replace(/^[«"“]\s*|\s*[»"”]$/g, '')
    .trim();
}
