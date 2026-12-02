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

const CONSIGNE_COMPRENDRE =
  "Tu es Six Expression : tu comprends ce que la personne demande, en français. Réécris sa demande en UNE phrase claire et complète, à l'infinitif, qui dit l'action, l'objet exact et le logiciel s'il y en a un (ex. « Modéliser un vérin hydraulique dans SolidWorks, en arrière-plan. »). N'ajoute rien qu'elle n'a pas demandé. Réponds seulement par cette phrase.";

/**
 * Étape 1 — Six Expression comprend la demande (celui qui s'exprime le mieux comprend le mieux) et la reformule
 * en une phrase claire pour le chef. Sans modèle d'expression, ou en cas d'échec : la demande telle quelle.
 */
export async function comprendreDemande(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<string> {
  // Six Expression ne fait que comprendre et reformuler ; c'est le chef qui répond par défaut.
  const modele =
    env('IA_LOCALE_MODELE_COMPRENDRE') ||
    env('IA_LOCALE_MODELE_CONVERSATION') ||
    env('IA_LOCALE_MODELE');
  if (!modele || question.trim().length < 8) return question;
  const t = await appelCourt(modele, CONSIGNE_COMPRENDRE, question, env, appeler, 80, 8000);
  const phrase = (t ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .split(/\r?\n/)[0]
    .trim();
  return phrase.length >= 8 && phrase.length <= 400 ? phrase : question;
}

/**
 * Le chef complet. 1) Six Expression reformule la demande ; 2) le chef (modèle) l'analyse et choisit le
 * spécialiste, avec la proposition des règles comme indice ; 3) sans chef ou en cas d'échec, les règles décident.
 */
export async function classerAvecChef(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<Specialite> {
  const chef = env('IA_LOCALE_MODELE_CHEF');
  const regleBrute = classer(question);
  if (!chef || question.trim().length < 8) return regleBrute;
  const comprise = await comprendreDemande(question, env, appeler);
  const regle = comprise === question ? regleBrute : classer(comprise);
  const consigne =
    'Tu es Six Chef. Tu reçois la demande de la personne, reformulée par Six Expression. Analyse-la et choisis le spécialiste qui doit faire le travail. ' +
    "Toute action se fait d'abord en arrière-plan (par code) ; « ordinateur » seulement pour un geste à l'écran demandé. " +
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
