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
  if (b.length < a.length * 0.5 || b.length > a.length * 1.4 + 20) return false;
  return gardeSesMots(a, b);
}

const HESITATIONS = new Set(['euh', 'heu', 'bah', 'ben', 'bon', 'hum', 'hmm', 'ah', 'eh']);
const motsSimples = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Ses mots restent les siens (13/12 : le modèle passait parfois du « tu » au « vous » ou reformulait) : au moins 60 %
 * des mots dictés (hésitations à part) se retrouvent dans la correction, au pluriel ou à l'accord près.
 */
export function gardeSesMots(dicte: string, corrige: string, seuil = 0.6): boolean {
  const mots = motsSimples(dicte).filter((m) => !HESITATIONS.has(m));
  if (mots.length < 3) return true;
  const sortie = motsSimples(corrige);
  const trouve = (m: string) =>
    sortie.some(
      (o) => o === m || (Math.min(o.length, m.length) >= 4 && (o.startsWith(m) || m.startsWith(o))),
    );
  return mots.filter(trouve).length >= mots.length * seuil;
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

/**
 * Correction en continu (13/12, demandé : « qu'elle puisse corriger en continu quand il parle, pendant et à la fin »).
 * Pendant la dictée, le début déjà dit est corrigé par morceaux ; l'aperçu affiche ce début corrigé suivi des mots
 * encore bruts. La fin de la dictée reprend le tout (CONSIGNE_CORRECTION_DICTEE).
 */
export type CorrectionEnCours = { brut: string; propre: string };

const motsDe = (t: string) => t.trim().split(/\s+/).filter(Boolean);
const normaliser = (mot: string) =>
  mot
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Le texte à afficher : si l'aperçu brut commence par le morceau déjà corrigé (aux majuscules et à la ponctuation
 * près, la transcription reprend tout à chaque fois), ce morceau est remplacé par sa version corrigée.
 */
export function appliquerCorrection(brut: string, c: CorrectionEnCours | null): string {
  if (!c) return brut;
  const mots = motsDe(brut);
  const debut = motsDe(c.brut);
  if (!debut.length || mots.length < debut.length) return brut;
  for (let i = 0; i < debut.length; i++)
    if (normaliser(mots[i] ?? '') !== normaliser(debut[i] ?? '')) return brut;
  const reste = mots.slice(debut.length).join(' ');
  return reste ? `${c.propre} ${reste}` : c.propre;
}

/**
 * Le prochain morceau à corriger pendant la dictée, ou null : seulement des phrases terminées (une phrase coupée au
 * milieu, le modèle la complète), au moins 4 mots nouveaux. `jusqua` est l'aperçu brut jusqu'à la fin de ces phrases,
 * `nouveau` les seuls mots pas encore corrigés : le début déjà corrigé n'est jamais renvoyé, donc jamais réécrit.
 */
export function morceauACorriger(
  brut: string,
  c: CorrectionEnCours | null,
): { jusqua: string; nouveau: string } | null {
  const mots = motsDe(brut);
  const deja = c && appliquerCorrection(brut, c) !== brut ? motsDe(c.brut).length : 0;
  // La dernière phrase de l'aperçu peut encore changer : on s'arrête à une fin de phrase avant le dernier mot.
  for (let i = mots.length - 2; i >= deja; i--)
    if (/[.!?…]$/.test(mots[i] ?? '')) {
      if (i + 1 - deja < 4) return null;
      return {
        jusqua: mots.slice(0, i + 1).join(' '),
        nouveau: mots.slice(deja, i + 1).join(' '),
      };
    }
  return null;
}

/**
 * Plus strict qu'à la fin : une phrase corrigée pendant la dictée garde à peu près ses mots (rien de complété,
 * pas de remarque ajoutée entre parenthèses).
 */
export function correctionEnDirectAcceptable(dicte: string, corrige: string): boolean {
  if (!correctionAcceptable(dicte, corrige)) return false;
  const a = motsDe(dicte).length;
  const b = motsDe(corrige).length;
  if (b < a * 0.6 || b > a * 1.25 + 1) return false;
  // Dans les deux sens : ses mots sont gardés, et la correction n'en invente presque pas.
  if (!gardeSesMots(dicte, corrige, 0.75) || !gardeSesMots(corrige, dicte, 0.6)) return false;
  return !(/[()[\]]/.test(corrige) && !/[()[\]]/.test(dicte));
}
