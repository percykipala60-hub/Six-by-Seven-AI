/**
 * Six Reviso : l'espace pour étudier. Un carnet par matière, les cours qu'on y joint (texte, PDF, photo) et ce que
 * Six en tire : fiches de cours, flashcards, quiz corrigé et explication guidée pas à pas.
 * Ce module est commun au navigateur et au serveur : formes des données, schémas de ce que l'IA renvoie, consignes
 * de l'IA et petites règles (correction du quiz, révision des flashcards, fusion des carnets du compte).
 */
import { z } from 'zod';

/** Plafonds : un cours tient dans une demande, un carnet reste léger sur un petit réseau. */
export const COURS_MAX = 40_000; // caractères envoyés à l'IA pour un outil
export const SOURCE_MAX = 60_000; // caractères gardés par cours joint
export const SOURCES_MAX = 12;
export const CARNETS_MAX = 60;
export const TITRE_MAX = 80;

export type TypeSource = 'texte' | 'pdf' | 'photo';
export type Source = { id: string; nom: string; type: TypeSource; texte: string; ajoute: string };

export const OUTILS = ['fiches', 'flashcards', 'quiz', 'guide'] as const;
export type Outil = (typeof OUTILS)[number];

/* ---------- Ce que l'IA renvoie ---------- */

const texteCourt = z.string().trim().min(1).max(400);
const texteMoyen = z.string().trim().min(1).max(1600);

export const FichesSchema = z.object({
  sections: z
    .array(
      z.object({
        titre: texteCourt,
        points: z.array(texteMoyen).min(1).max(12),
        aRetenir: z.string().trim().max(600).optional(),
      }),
    )
    .min(1)
    .max(12),
  definitions: z
    .array(z.object({ terme: texteCourt, definition: texteMoyen }))
    .max(20)
    .optional(),
});
export type Fiches = z.infer<typeof FichesSchema>;

export const FlashcardsSchema = z.object({
  cartes: z
    .array(z.object({ recto: texteCourt, verso: texteMoyen }))
    .min(1)
    .max(30),
});

export const QuizSchema = z.object({
  questions: z
    .array(
      z
        .object({
          question: texteMoyen,
          choix: z.array(texteCourt).min(2).max(5),
          bonne: z.number().int().min(0),
          explication: texteMoyen,
        })
        .refine((q) => q.bonne < q.choix.length, 'bonne réponse hors des choix'),
    )
    .min(1)
    .max(15),
});
export type QuestionQuiz = z.infer<typeof QuizSchema>['questions'][number];

export const GuideSchema = z.object({
  etapes: z
    .array(
      z.object({
        titre: texteCourt,
        explication: z.string().trim().min(1).max(2400),
        question: texteMoyen,
        reponse: texteMoyen,
      }),
    )
    .min(1)
    .max(10),
});
export type EtapeGuide = z.infer<typeof GuideSchema>['etapes'][number];

export const ReexplicationSchema = z.object({ explication: z.string().trim().min(1).max(2400) });

/* ---------- Le carnet ---------- */

export type Flashcard = {
  id: string;
  recto: string;
  verso: string;
  /** Boîte de révision (0 = à revoir tout de suite … 5 = bien sue). */
  boite: number;
  /** Date (ISO) à partir de laquelle la carte revient. */
  prochaine: string;
};

export type Carnet = {
  id: string;
  titre: string;
  matiere: string;
  /** Teinte de la couverture (0-359). */
  teinte: number;
  cree: string;
  maj: string;
  supprimeLe?: string;
  sources: Source[];
  fiches?: Fiches & { genere: string };
  flashcards: Flashcard[];
  quiz?: { questions: QuestionQuiz[]; genere: string; meilleur?: number; dernier?: number };
  guide?: { etapes: EtapeGuide[]; genere: string; etape: number };
};

const SourceStockee = z.object({
  id: z.string().min(1).max(64),
  nom: z.string().max(200),
  type: z.enum(['texte', 'pdf', 'photo']),
  texte: z.string().max(SOURCE_MAX),
  ajoute: z.string().max(40),
});

/** Forme d'un carnet relu (stockage local ou compte) : un carnet abîmé est écarté plutôt que de casser l'écran. */
export const CarnetSchema = z.object({
  id: z.string().min(1).max(64),
  titre: z.string().max(TITRE_MAX),
  matiere: z.string().max(TITRE_MAX),
  teinte: z.number().min(0).max(360),
  cree: z.string().max(40),
  maj: z.string().max(40),
  supprimeLe: z.iso.datetime().optional(),
  sources: z.array(SourceStockee).max(SOURCES_MAX),
  fiches: FichesSchema.extend({ genere: z.string().max(40) }).optional(),
  flashcards: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        recto: z.string().max(400),
        verso: z.string().max(1600),
        boite: z.number().int().min(0).max(5),
        prochaine: z.string().max(40),
      }),
    )
    .max(200),
  quiz: QuizSchema.extend({
    genere: z.string().max(40),
    meilleur: z.number().min(0).max(100).optional(),
    dernier: z.number().min(0).max(100).optional(),
  }).optional(),
  guide: GuideSchema.extend({
    genere: z.string().max(40),
    etape: z.number().int().min(0),
  }).optional(),
}) satisfies z.ZodType<Carnet>;

export function lireCarnets(brut: unknown): Carnet[] {
  if (!Array.isArray(brut)) return [];
  const sortie: Carnet[] = [];
  for (const b of brut) {
    const p = CarnetSchema.safeParse(b);
    if (p.success) sortie.push(p.data);
  }
  return sortie;
}

const nouvelId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Teinte stable tirée du nom de la matière : deux carnets de maths se ressemblent. */
export function teinteDe(matiere: string): number {
  let h = 0;
  for (const c of matiere.trim().toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function creerCarnet(titre: string, matiere: string, maintenant = new Date()): Carnet {
  const t = titre.trim().slice(0, TITRE_MAX) || matiere.trim().slice(0, TITRE_MAX) || 'Mon carnet';
  const m = matiere.trim().slice(0, TITRE_MAX);
  const iso = maintenant.toISOString();
  return {
    id: nouvelId(),
    titre: t,
    matiere: m,
    teinte: teinteDe(m || t),
    cree: iso,
    maj: iso,
    sources: [],
    flashcards: [],
  };
}

/** Joint un cours au carnet. Renvoie une erreur lisible si ce n'est pas possible. */
export function ajouterSource(
  carnet: Carnet,
  s: { nom: string; type: TypeSource; texte: string },
  maintenant = new Date(),
): Carnet | string {
  const texte = s.texte.replace(/\r\n?/g, '\n').trim();
  if (!texte) return 'Ce cours ne contient pas de texte lisible.';
  if (carnet.sources.length >= SOURCES_MAX)
    return `Un carnet garde ${SOURCES_MAX} cours au plus. Retirez-en un ou créez un autre carnet.`;
  const coupe = texte.length > SOURCE_MAX;
  const source: Source = {
    id: nouvelId(),
    nom: s.nom.trim().slice(0, 200) || 'Cours',
    type: s.type,
    texte: coupe ? `${texte.slice(0, SOURCE_MAX - 40)}\n[… suite du cours non gardée]` : texte,
    ajoute: maintenant.toISOString(),
  };
  return { ...carnet, sources: [...carnet.sources, source], maj: maintenant.toISOString() };
}

/** Texte du cours tel qu'il part à l'IA : chaque source titrée, le tout plafonné. */
export function texteDuCours(carnet: Pick<Carnet, 'sources'>, max = COURS_MAX): string {
  const morceaux = carnet.sources.map((s) => `## ${s.nom}\n${s.texte}`);
  const tout = morceaux.join('\n\n');
  return tout.length > max
    ? `${tout.slice(0, max)}\n[… cours coupé : trop long pour une seule demande]`
    : tout;
}

/* ---------- Flashcards : révision espacée par boîtes ---------- */

/** Délais (en jours) avant le retour d'une carte, selon sa boîte. */
export const DELAIS_BOITES = [0, 1, 2, 4, 8, 16];

export function nouvellesFlashcards(
  cartes: { recto: string; verso: string }[],
  maintenant = new Date(),
): Flashcard[] {
  return cartes.map((c) => ({
    id: nouvelId(),
    recto: c.recto,
    verso: c.verso,
    boite: 0,
    prochaine: maintenant.toISOString(),
  }));
}

/** Je la savais : la carte monte d'une boîte et revient plus tard. Pas encore : elle retourne en boîte 0. */
export function reviserCarte(carte: Flashcard, sue: boolean, maintenant = new Date()): Flashcard {
  const boite = sue ? Math.min(carte.boite + 1, DELAIS_BOITES.length - 1) : 0;
  const prochaine = new Date(maintenant.getTime() + DELAIS_BOITES[boite] * 86_400_000);
  return { ...carte, boite, prochaine: prochaine.toISOString() };
}

/** Cartes à revoir maintenant, les moins sues d'abord. */
export function cartesARevoir(cartes: Flashcard[], maintenant = new Date()): Flashcard[] {
  return cartes
    .filter((c) => Date.parse(c.prochaine) <= maintenant.getTime())
    .sort((a, b) => a.boite - b.boite || Date.parse(a.prochaine) - Date.parse(b.prochaine));
}

/** Part des cartes bien sues (boîte 3 ou plus), en pour cent. */
export function maitrise(cartes: Flashcard[]): number {
  if (!cartes.length) return 0;
  return Math.round((cartes.filter((c) => c.boite >= 3).length / cartes.length) * 100);
}

/* ---------- Quiz ---------- */

export type Correction = {
  bonnes: number;
  total: number;
  note: number; // sur 20, à la demi-point près
  pourcent: number;
  details: { juste: boolean; choisie: number | null; bonne: number }[];
};

export function corrigerQuiz(questions: QuestionQuiz[], reponses: (number | null)[]): Correction {
  const details = questions.map((q, i) => {
    const choisie = reponses[i] ?? null;
    return { juste: choisie === q.bonne, choisie, bonne: q.bonne };
  });
  const bonnes = details.filter((d) => d.juste).length;
  const total = questions.length;
  const ratio = total ? bonnes / total : 0;
  return {
    bonnes,
    total,
    note: Math.round(ratio * 40) / 2,
    pourcent: Math.round(ratio * 100),
    details,
  };
}

/* ---------- Fusion des carnets du téléphone et du compte ---------- */

/**
 * Carnets du téléphone et du compte réunis : pour un même carnet, la version modifiée en dernier gagne ; un carnet
 * effacé sur cet appareil (`effaces`) ne revient pas du compte.
 */
export function fusionnerCarnets(
  locaux: Carnet[],
  distants: Carnet[],
  effaces: ReadonlySet<string> = new Set(),
): Carnet[] {
  const parId = new Map<string, Carnet>();
  for (const c of [...locaux, ...distants]) {
    if (effaces.has(c.id)) continue;
    const deja = parId.get(c.id);
    if (!deja || Date.parse(c.maj) > Date.parse(deja.maj)) parId.set(c.id, c);
  }
  return [...parId.values()].sort((a, b) => Date.parse(b.maj) - Date.parse(a.maj));
}

/* ---------- Consignes données à l'IA ---------- */

const COMMUN = `Tu es Six Reviso, un professeur patient qui aide un élève ou un étudiant (souvent en RDC : cours,
TFC, mémoires, examens d'État) à réviser SON cours. Tu t'appuies d'abord sur le cours fourni ; si le cours est
incomplet, tu peux compléter avec des connaissances sûres et classiques, sans inventer de faits, de dates ni de
chiffres. Écris en français clair, phrases courtes, vocabulaire du cours. Les formules restent en texte simple
(par exemple : v = d / t, x² + 1). Tu réponds UNIQUEMENT par un objet JSON valide, sans texte autour, sans
balises de code.`;

const FORMATS: Record<Outil, string> = {
  fiches: `Rédige des fiches de cours : les notions essentielles, organisées en sections dans l'ordre du cours.
Chaque point est une phrase complète et autonome. Ajoute « aRetenir » (une phrase) pour les sections clés et
la liste des définitions importantes.
Format : {"sections":[{"titre":"…","points":["…"],"aRetenir":"…"}],"definitions":[{"terme":"…","definition":"…"}]}
Entre 3 et 8 sections, 3 à 7 points chacune.`,
  flashcards: `Crée des flashcards pour mémoriser le cours : au recto une question précise ou un terme, au verso une
réponse courte (une à trois phrases). Couvre les définitions, les dates, les formules, les causes et
conséquences, les étapes. Pas deux cartes sur la même chose.
Format : {"cartes":[{"recto":"…","verso":"…"}]}
Entre 10 et 20 cartes.`,
  quiz: `Crée un quiz à choix multiples pour vérifier que le cours est compris (pas seulement appris par cœur).
Quatre choix par question, une seule bonne réponse, des mauvaises réponses plausibles. « bonne » est l'indice
(à partir de 0) de la bonne réponse dans « choix » ; varie sa position. « explication » dit pourquoi c'est la
bonne réponse, en une ou deux phrases.
Format : {"questions":[{"question":"…","choix":["…","…","…","…"],"bonne":0,"explication":"…"}]}
Entre 6 et 10 questions, de la plus simple à la plus difficile.`,
  guide: `Prépare un apprentissage guidé : le cours expliqué pas à pas, comme un professeur qui avance avec
l'élève. Chaque étape explique UNE idée avec un exemple concret (de préférence de la vie courante en RDC),
puis pose une petite question pour vérifier, avec sa réponse attendue.
Format : {"etapes":[{"titre":"…","explication":"…","question":"…","reponse":"…"}]}
Entre 4 et 8 étapes, de la base vers le plus difficile.`,
};

export function consigneOutil(outil: Outil): string {
  return `${COMMUN}\n\n${FORMATS[outil]}`;
}

export const CONSIGNE_REEXPLIQUER = `${COMMUN}

L'élève n'a pas compris une étape. Réexplique-la autrement : plus simplement, avec une autre image ou un autre
exemple concret, en partant de ce qu'il sait déjà. Six phrases au plus.
Format : {"explication":"…"}`;

export function demandeOutil(c: {
  titre: string;
  matiere: string;
  cours: string;
  consigne?: string;
}) {
  return [
    `Matière : ${c.matiere || 'non précisée'}`,
    `Carnet : ${c.titre}`,
    c.consigne ? `Demande de l'élève : ${c.consigne}` : '',
    `Cours :\n"""\n${c.cours}\n"""`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Extrait le premier objet JSON d'une réponse du modèle (balises de code ou texte autour tolérés). */
export function extraireJson(texte: string): unknown {
  const sansBalises = texte.replace(/```(?:json)?/gi, '');
  const debut = sansBalises.indexOf('{');
  const fin = sansBalises.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  try {
    return JSON.parse(sansBalises.slice(debut, fin + 1));
  } catch {
    return null;
  }
}
