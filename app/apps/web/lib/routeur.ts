/**
 * Routeur de Six (le « chef ») : chaque demande est classée, puis confiée au spécialiste le plus fort pour ce
 * travail. En local (Ollama), chaque rôle a son modèle (plan du 29/11, examen dur) :
 *   IA_LOCALE_MODELE_CONVERSATION (expression), _RAPPORT, _ARRIERE_PLAN, _ORDINATEUR (premier plan), _CALCUL,
 *   _WEB, _CULTURE ; à défaut IA_LOCALE_MODELE_AGENT pour l'arrière-plan, l'ordinateur et le web,
 *   IA_LOCALE_MODELE pour le reste.
 * En ligne (Claude, OpenAI), le même modèle fait tout : la spécialité sert alors seulement aux consignes.
 *
 * Le chef, c'est d'abord des règles (instantanées, sans modèle à charger). Quand elles ne reconnaissent rien
 * (« conversation ») et qu'un modèle chef est configuré (IA_LOCALE_MODELE_CHEF, un petit modèle qui tient en
 * mémoire avec un spécialiste), c'est lui qui décide, en quelques secondes au plus.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { classer, SPECIALITES, type Specialite } from './routeur-regles';
import type { SourceSaisie } from './api-schemas';

export { classer, formatsParDefaut, SPECIALITES, type Specialite } from './routeur-regles';

const stockage = new AsyncLocalStorage<Specialite>();

/** À appeler au début du traitement d'une demande : tout ce qui suit (y compris l'agent) suit cette spécialité. */
export function fixerSpecialite(s: Specialite): void {
  stockage.enterWith(s);
}
export function specialiteCourante(): Specialite | undefined {
  return stockage.getStore();
}

type Env = (n: string) => string | undefined;

/** Modèle local (Ollama) du spécialiste de la demande en cours, ou '' (on garde le modèle par défaut). */
export function modeleLocalSpecialiste(env: Env): string {
  const s = specialiteCourante();
  if (!s) return '';
  const propre = env(`IA_LOCALE_MODELE_${s.toUpperCase()}`);
  if (propre) return propre;
  if (s === 'ordinateur' || s === 'web' || s === 'arriere_plan' || s === 'recherche')
    return env('IA_LOCALE_MODELE_AGENT') ?? '';
  return '';
}

const ROLES: Record<Specialite, string> = {
  conversation: 'discussion, question personnelle ou simple échange',
  rapport: 'rédiger un rapport, mémoire, exposé, plan, synthèse',
  arriere_plan: 'travail par code sans écran : modéliser une pièce, fichiers, dossiers, scripts',
  ordinateur: "piloter une application à l'écran avec la souris et le clavier",
  calcul: 'calcul, mathématiques, équation, conversion, pourcentage',
  web: 'chercher ou naviguer sur internet',
  culture: 'question de connaissance générale (histoire, sciences, géographie…)',
  recherche:
    "tâche qu'aucun autre ne sait faire, objet ou notion inconnus, demande qui exige de s'informer d'abord : le chercheur s'informe sur internet et retient ce qu'il apprend",
};

/** Appel court à un modèle local (Ollama), sans réflexion. Null en cas d'échec ou de lenteur. */
async function appelCourt(
  modele: string,
  systeme: string,
  texte: string,
  env: Env,
  appeler: typeof fetch,
  jetons: number,
  delai: number,
): Promise<string | null> {
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const r = await appeler(`${base}/api/chat`, {
      method: 'POST',
      signal: AbortSignal.timeout(delai),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: modele,
        stream: false,
        think: false,
        keep_alive: env('IA_LOCALE_GARDER') || '30m',
        options: { num_predict: jetons, temperature: 0 },
        messages: [
          { role: 'system', content: systeme },
          { role: 'user', content: texte.slice(0, 1500) },
        ],
      }),
    });
    if (!r.ok) return null;
    return ((await r.json()) as { message?: { content?: string } }).message?.content ?? null;
  } catch {
    return null;
  }
}

/** Identique à ia/outils/apprendre/interprete.py (ce qui est appris sert tel quel dans Six). */
export const CONSIGNE_INTERPRETE =
  "Tu es Six Interprète : tu traduis la façon de parler de la personne en une demande claire, en français. Elle parle souvent comme à l'oral, par dictée vocale ou avec des fautes : comprends ce qu'elle veut dire (« solide » ou « sol id works » = SolidWorks, « exel » ou « ex elle » = Excel, « ouorde » = Word, « la calculette » = la Calculatrice). La ligne « Saisie : » dit comment elle a écrit. Dictée ou voix transcrite : les mots sont écrits comme ils se prononcent, sans ponctuation, et chaque moteur (navigateur, téléphone, app de bureau) se trompe à sa façon. Tapée au clavier : ce sont des fautes de frappe ; un nom que tu ne connais pas (dossier, fichier, personne) est sûrement le vrai : garde-le tel quel. Ne devine jamais plus que nécessaire. « Touche la souris », « prends la main », « fais-le toi-même », « devant moi » veulent dire au premier plan : garde-le. « Avant » est son message précédent : elle écrit parfois une demande en plusieurs messages. Si « Maintenant » la continue, la complète, la précise ou la corrige (un bout de phrase, « et aussi… », « au premier plan », « non, plutôt… », « j'insiste »), relie les deux : c'est UNE seule demande. Si c'est une nouvelle demande sans lien, ignore « Avant ». Réécris en UNE phrase claire et complète, à l'infinitif, qui dit l'action, l'objet exact et le logiciel s'il y en a un (ex. « Modéliser un vérin hydraulique dans SolidWorks, en arrière-plan. », « Ouvrir SolidWorks, au premier plan. »). N'ajoute rien qu'elle n'a pas demandé. Réponds seulement par cette phrase.";

/** Comment la demande a été saisie, en mots (identique à ia/outils/apprendre/interprete.py, SAISIES). */
export const SAISIES: Record<SourceSaisie, string> = {
  clavier: 'tapée au clavier',
  'dictee-navigateur': 'dictée vocale du navigateur',
  'dictee-telephone': 'dictée vocale du téléphone',
  'transcription-bureau': "voix transcrite par l'app de bureau",
  'transcription-web': 'voix transcrite par Six',
};

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Mots qui laissent la phrase en suspens (« va sur », « ouvre le… ») : le message suivant la termine. */
const FIN_EN_SUSPENS =
  /(?:^|\s)(et|ou|mais|puis|de|du|des|le|la|les|l'|un|une|sur|pour|avec|dans|a|au|aux|en|par|que|qui|ouvre|lance|va|aller|fais|cree|ecris|mets|met)\s*$/;
/** Début d'un message qui continue le précédent (« et aussi… », « en PDF », « non, plutôt… », « au premier plan »). */
const DEBUT_DE_SUITE =
  /^(et|ou|mais|puis|ensuite|aussi|egalement|avec|sans|en|sur|pour|dans|a|au|aux|de|du|des|par|plutot|pareil|meme chose|non,? plutot|ah,? et|oh,? et|j'ai oublie|j'oubliais|sauf|ainsi que|plus|car|parce qu|donc|qui|que|dont|devant moi|j'insiste|je repete)(?![a-z])/;
/** Messages courts qui sont une réponse ou une politesse, pas un bout de demande. */
const PAS_UNE_SUITE =
  /^(bonjour|bonsoir|salut|coucou|merci|ok|okay|oui|non|ouais|d'accord|super|parfait|top|cool|genial|stop|arrete|annule|c'est bon|vas-y|go)(?![a-z])/;

/**
 * La personne écrit parfois une demande en plusieurs messages (03/12, demandé : « je peux écrire une partie du message
 * avant, je l'écris après… il faut les relier au lieu de continuer comme si c'était une nouvelle phrase ; bien sûr, il
 * y a ce qui n'a pas de lien »). Vrai quand ce message continue le précédent : phrase d'avant laissée en suspens, début
 * de suite (« et aussi… », « en PDF »), ou un bout de phrase de un à trois mots. Une nouvelle demande complète : faux.
 */
export function estUneSuite(question: string, avant?: string): boolean {
  if (!avant?.trim()) return false;
  const q = sansAccents(question).replace(/^[\s.,;:!?…-]+/, '');
  const a = sansAccents(avant);
  if (!q) return false;
  if (!/[.!?…]$/.test(a) && FIN_EN_SUSPENS.test(a)) return true;
  if (DEBUT_DE_SUITE.test(q)) return true; // avant les politesses : « non, plutôt… » est une suite
  if (PAS_UNE_SUITE.test(q)) return false;
  // Commence par un verbe d'action (« ouvre la Calculatrice ») : une nouvelle demande, même courte.
  if (
    /^(ouvre|ouvrir|lance|va|aller|fais|faire|cree|ecris|cherche|ferme|mets|met|montre|donne|calcule|traduis|redige|explique|dis|aide|trouve|envoie|joue|prends|modelise|supprime|copie|range|lis)(?![a-z])/.test(
      q,
    )
  )
    return false;
  return q.split(/\s+/).length <= 3 && !/[?]$/.test(q);
}

/** Les deux messages, reliés en une seule demande. */
export function relierMessages(question: string, avant: string): string {
  return `${avant.trim().replace(/[\s,;:…-]+$/, '')} ${question.trim()}`;
}

/**
 * Ce que Six Interprète reçoit : comment la demande a été saisie (chaque moteur de voix fait ses propres fautes, le
 * clavier fait des fautes de frappe), la précédente quand elle aide (« j'insiste », « pareil mais… »), puis la demande.
 */
export function entreeInterprete(question: string, avant?: string, saisie?: SourceSaisie): string {
  const corps = avant
    ? `Avant, la personne avait demandé : ${avant}\nMaintenant : ${question}`
    : question;
  return saisie ? `Saisie : ${SAISIES[saisie]}\n${corps}` : corps;
}

/**
 * Étape 1 — Six Interprète traduit la façon de parler de la personne (oral, dictée vocale, fautes, « j'insiste »)
 * en une phrase claire. Six Expression, lui, s'exprime ; l'interprète comprend. Modèle : IA_LOCALE_MODELE_INTERPRETE,
 * sinon celui qui comprenait jusqu'ici (Expression). Sans modèle, ou en cas d'échec : la demande telle quelle.
 */
export async function interpreterDemande(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
  avant?: string,
  saisie?: SourceSaisie,
): Promise<string> {
  const modele =
    env('IA_LOCALE_MODELE_INTERPRETE') ||
    env('IA_LOCALE_MODELE_COMPRENDRE') ||
    env('IA_LOCALE_MODELE_CONVERSATION') ||
    env('IA_LOCALE_MODELE');
  if (!modele || question.trim().length < 8) return question;
  const t = await appelCourt(
    modele,
    CONSIGNE_INTERPRETE,
    entreeInterprete(question, avant, saisie),
    env,
    appeler,
    80,
    8000,
  );
  const phrase = (t ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .split(/\r?\n/)[0]
    .trim();
  return phrase.length >= 8 && phrase.length <= 400 ? phrase : question;
}
/** Ancien nom (Six Expression comprenait). */
export const comprendreDemande = interpreterDemande;

/**
 * Le chef complet. 1) Six Interprète traduit la demande ; 2) le chef (modèle) l'analyse et choisit le spécialiste,
 * avec la proposition des règles comme indice ; 3) sans chef ou en cas d'échec, les règles décident.
 * Renvoie aussi la traduction, transmise au spécialiste (il travaille sur ce que la personne veut dire).
 */
export async function interpreterEtClasser(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
  avant?: string,
  saisie?: SourceSaisie,
): Promise<{ specialite: Specialite; comprise: string; suite: boolean }> {
  const chef = env('IA_LOCALE_MODELE_CHEF');
  // Message qui continue le précédent : on travaille sur les deux reliés, même sans modèle interprète.
  const suite = estUneSuite(question, avant);
  const base = suite && avant ? relierMessages(question, avant) : question;
  const regleBrute = classer(base);
  if ((!chef && !env('IA_LOCALE_MODELE_INTERPRETE')) || base.trim().length < 8)
    return { specialite: regleBrute, comprise: base, suite };
  const traduite = await interpreterDemande(question, env, appeler, avant, saisie);
  // L'interprète a échoué (demande renvoyée telle quelle) : au moins les deux messages reliés.
  const comprise = traduite === question ? base : traduite;
  const regle = comprise === base ? regleBrute : classer(comprise);
  if (!chef) return { specialite: regle, comprise, suite };
  return {
    specialite: await choisirAvecChef(chef, question, comprise, regle, env, appeler),
    comprise,
    suite,
  };
}

export async function classerAvecChef(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<Specialite> {
  return (await interpreterEtClasser(question, env, appeler)).specialite;
}

async function choisirAvecChef(
  chef: string,
  question: string,
  comprise: string,
  regle: Specialite,
  env: Env,
  appeler: typeof fetch,
): Promise<Specialite> {
  const consigne =
    'Tu es Six Chef. Tu reçois la demande de la personne, traduite par Six Interprète. Analyse-la et choisis le spécialiste qui doit faire le travail. ' +
    "Toute action se fait d'abord en arrière-plan (par code) ; « ordinateur » seulement pour un geste à l'écran demandé " +
    '(souris, clavier, « prends la main », « au premier plan »). ' +
    "Si aucun spécialiste ne sait faire la tâche, ou s'il faut d'abord s'informer, choisis « recherche » (le chercheur). " +
    `Les règles proposent : ${regle}. Réponds par UN SEUL mot parmi : ` +
    SPECIALITES.map((s) => `${s} (${ROLES[s]})`).join(' ; ') +
    '.';
  const texte = await appelCourt(
    chef,
    consigne,
    comprise === question
      ? question
      : `Demande : ${question}
Reformulée : ${comprise}`,
    env,
    appeler,
    8,
    6000,
  );
  if (texte === null) return regle;
  const mot = texte
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-\s]+/g, '_');
  return SPECIALITES.find((s) => mot.includes(s)) ?? regle;
}
