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
  if (s === 'ordinateur' || s === 'web' || s === 'arriere_plan')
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
};

/**
 * Le chef complet : les règles d'abord ; si elles ne trouvent rien de précis et qu'un modèle chef est configuré,
 * il choisit parmi les rôles (réponse d'un seul mot). En cas d'échec ou de lenteur : « conversation ».
 */
export async function classerAvecChef(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<Specialite> {
  const regle = classer(question);
  const chef = env('IA_LOCALE_MODELE_CHEF');
  if (regle !== 'conversation' || !chef || question.trim().length < 25) return regle;
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const consigne =
    'Tu es le chef de Six. Choisis le spécialiste de cette demande. Réponds par UN SEUL mot parmi : ' +
    SPECIALITES.map((s) => `${s} (${ROLES[s]})`).join(' ; ') +
    '.';
  try {
    const r = await appeler(`${base}/api/chat`, {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: chef,
        stream: false,
        think: false,
        keep_alive: env('IA_LOCALE_GARDER') || '30m',
        options: { num_predict: 8, temperature: 0 },
        messages: [
          { role: 'system', content: consigne },
          { role: 'user', content: question.slice(0, 1500) },
        ],
      }),
    });
    if (!r.ok) return regle;
    const texte = ((await r.json()) as { message?: { content?: string } }).message?.content ?? '';
    const mot = texte
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[-\s]+/g, '_');
    return SPECIALITES.find((s) => mot.includes(s)) ?? regle;
  } catch {
    return regle;
  }
}
