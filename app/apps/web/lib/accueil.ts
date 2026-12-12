/**
 * Phrases d'accueil d'une discussion vide, pour les trois espaces (12/12 : les anciennes sonnaient creuses, et
 * « Bonne nuit » faisait au revoir). Elles suivent le moment de la journée et le jour de la semaine, parlent du rôle de
 * l'espace (Responsive : répondre à un message ; Chat : discuter ; Cosinus : confier une tâche), et saluent la personne
 * par son prénom quand on le connaît. Le choix reste le même pendant une heure (pas de saut à l'écran).
 */

export type EspaceAccueil = 'responsive' | 'chat' | 'cosinus';
type Moment = 'matin' | 'aprem' | 'soir' | 'nuit';

function momentDe(heure: number): Moment {
  if (heure >= 5 && heure < 12) return 'matin';
  if (heure >= 12 && heure < 18) return 'aprem';
  if (heure >= 18 && heure < 23) return 'soir';
  return 'nuit';
}

/** Salutation : jamais « Bonne nuit » (c'est un au revoir), un clin d'œil au jour de la semaine quand il s'y prête. */
function salut(d: Date, m: Moment, g: number): string {
  const jour = d.getDay(); // 0 dimanche … 6 samedi
  if (m === 'matin' && jour === 1 && g % 2 === 0) return 'Bon début de semaine';
  if (jour === 6 && (m === 'matin' || m === 'aprem') && g % 3 === 0) return 'Bon samedi';
  if (jour === 0 && (m === 'matin' || m === 'aprem') && g % 3 === 0) return 'Bon dimanche';
  if (jour === 5 && m === 'soir' && g % 2 === 0) return 'Bon vendredi soir';
  return { matin: 'Bonjour', aprem: 'Bon après-midi', soir: 'Bonsoir', nuit: 'Bonsoir' }[m];
}

const PHRASES: Record<EspaceAccueil, Record<Moment, string[]>> = {
  responsive: {
    matin: [
      'Un message à régler avant que la journée démarre ? Collez-le ici.',
      'Commencez la journée avec des réponses claires : collez le message reçu.',
      'Un message reçu cette nuit ? Six vous aide à y répondre avec justesse.',
    ],
    aprem: [
      'Un message vous attend ? Collez-le, nous trouvons les bons mots ensemble.',
      'Une réponse délicate à écrire ? Six la prépare avec vous.',
      'Répondez vite et bien : collez la conversation, Six s’occupe du ton.',
    ],
    soir: [
      'Un dernier message à régler avant la soirée ? Collez-le ici.',
      'Une conversation à reprendre ? Six propose une réponse posée.',
      'Fermez la journée l’esprit léger : réglons ce message ensemble.',
    ],
    nuit: [
      'Préparez votre réponse maintenant, envoyez-la demain à tête reposée.',
      'Un message qui vous trotte dans la tête ? Posons les mots ensemble.',
      'Rien ne presse : écrivez la réponse ce soir, décidez demain.',
    ],
  },
  chat: {
    matin: [
      'Qu’est-ce qui vous occupe ce matin ?',
      'Une idée à creuser avant de commencer ?',
      'Par quoi voulez-vous ouvrir la journée ?',
    ],
    aprem: [
      'Qu’est-ce qui vous trotte dans la tête ?',
      'Une question, un texte, une idée : je vous écoute.',
      'Sur quoi réfléchit-on cet après-midi ?',
    ],
    soir: [
      'Qu’est-ce qu’on explore ce soir ?',
      'Une question qui vous a suivi toute la journée ?',
      'Prenons le temps : de quoi voulez-vous parler ?',
    ],
    nuit: [
      'Une idée qui vous empêche de dormir ?',
      'Les meilleures questions arrivent tard. La vôtre ?',
      'Je suis là. Qu’est-ce qui vous tient éveillé ?',
    ],
  },
  cosinus: {
    matin: [
      'Quelle tâche je prends en main ce matin ?',
      'Donnez-moi la première tâche de la journée.',
      'Qu’est-ce qu’on fait avancer aujourd’hui ?',
    ],
    aprem: [
      'Une tâche qui traîne ? Confiez-la-moi.',
      'Qu’est-ce que je fais à votre place cet après-midi ?',
      'Qu’est-ce qu’on termine aujourd’hui ?',
    ],
    soir: [
      'Qu’est-ce que je règle pendant que vous soufflez ?',
      'Une tâche à boucler ce soir ? Je m’en charge.',
      'Confiez-moi ce qui reste sur la liste.',
    ],
    nuit: [
      'Une tâche à lancer pour la retrouver faite demain ?',
      'Je travaille pendant que vous dormez : laquelle ?',
      'Laissez-moi la suite, vous la retrouverez demain.',
    ],
  },
};

/** Tirage stable pendant une heure : même date et même heure → même phrase. */
function graine(d: Date, sel: number): number {
  const n =
    d.getFullYear() * 1_000_000 + (d.getMonth() + 1) * 10_000 + d.getDate() * 100 + d.getHours();
  let x = (n ^ (sel * 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

const SEL: Record<EspaceAccueil, number> = { responsive: 3, chat: 1, cosinus: 2 };

/** Accueil en deux parties : la salutation (avec le prénom) et la phrase propre à l'espace. */
export function accueil(
  espace: EspaceAccueil,
  maintenant = new Date(),
  prenom = '',
): { salut: string; phrase: string } {
  const m = momentDe(maintenant.getHours());
  const g = graine(maintenant, SEL[espace]);
  const phrases = PHRASES[espace][m];
  const p = prenom.trim();
  const s = salut(maintenant, m, g >>> 4);
  return { salut: p ? `${s}, ${p}` : s, phrase: phrases[g % phrases.length] };
}

/** Une seule ligne (Chat, Cosinus) : la phrase seule, ou précédée de la salutation une fois sur deux. */
export function phraseAccueil(espace: EspaceAccueil, maintenant = new Date(), prenom = ''): string {
  const { salut: s, phrase } = accueil(espace, maintenant, prenom);
  const g = graine(maintenant, SEL[espace]);
  return (g >>> 9) % 2 === 0 ? phrase : `${s}. ${phrase}`;
}
