/**
 * Phrase d'accueil d'une discussion vide : courte, variée, selon l'heure (bonjour, bonsoir…). Pas de description de
 * tout ce que Six sait faire. Elle change à chaque heure, et reste la même pendant l'heure (pas de saut à l'écran).
 */

type Espace = 'chat' | 'cosinus';

const SALUTS: Record<'matin' | 'aprem' | 'soir' | 'nuit', string[]> = {
  matin: ['Bonjour', 'Bonjour à vous', 'Belle matinée'],
  aprem: ['Bon après-midi', 'Bonjour', 'Re-bonjour'],
  soir: ['Bonsoir', 'Bonne soirée', 'Bonsoir à vous'],
  nuit: ['Encore debout ?', 'Bonsoir', 'Une idée nocturne ?'],
};

const QUESTIONS: Record<Espace, string[]> = {
  chat: [
    'En quoi puis-je vous aider ?',
    'Que voulez-vous faire aujourd’hui ?',
    'De quoi parle-t-on ?',
    'Une question en tête ?',
    'On discute ?',
    'Je vous écoute.',
  ],
  cosinus: [
    'On se met au travail ?',
    'Que fait-on aujourd’hui ?',
    'Quelle tâche pour moi ?',
    'Par quoi commence-t-on ?',
    'Je suis prêt, et vous ?',
    'Quel est le programme ?',
  ],
};

function moment(heure: number): keyof typeof SALUTS {
  if (heure >= 5 && heure < 12) return 'matin';
  if (heure >= 12 && heure < 18) return 'aprem';
  if (heure >= 18 && heure < 23) return 'soir';
  return 'nuit';
}

/** Tirage stable pendant une heure : même date et même heure → même phrase. */
function graine(d: Date, sel: number): number {
  const n =
    d.getFullYear() * 1_000_000 + (d.getMonth() + 1) * 10_000 + d.getDate() * 100 + d.getHours();
  let x = (n ^ (sel * 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** « Bonsoir. Que fait-on aujourd’hui ? », ou seulement la question une fois sur deux. */
export function phraseAccueil(espace: Espace, maintenant = new Date()): string {
  const saluts = SALUTS[moment(maintenant.getHours())];
  const questions = QUESTIONS[espace];
  const g = graine(maintenant, espace === 'chat' ? 1 : 2);
  const question = questions[g % questions.length];
  if ((g >>> 8) % 2 === 0) return question;
  const salut = saluts[(g >>> 4) % saluts.length];
  return /[?!]$/.test(salut) ? salut : `${salut}. ${question}`;
}
