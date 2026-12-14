import { describe, expect, it, vi } from 'vitest';
import {
  lireCarnetsLocaux,
  mettreEnCorbeille,
  restaurerCarnet,
  sauverCarnet,
} from '@/lib/reviso-stockage';
import {
  CarnetSchema,
  FichesSchema,
  QuizSchema,
  SOURCES_MAX,
  SOURCE_MAX,
  ajouterSource,
  cartesARevoir,
  consigneOutil,
  corrigerQuiz,
  creerCarnet,
  extraireJson,
  fusionnerCarnets,
  lireCarnets,
  maitrise,
  nouvellesFlashcards,
  reviserCarte,
  teinteDe,
  texteDuCours,
  type Carnet,
} from '@/lib/reviso';

const T0 = new Date('2026-12-11T08:00:00.000Z');
const jours = (n: number) => new Date(T0.getTime() + n * 86_400_000);

describe('carnets', () => {
  it('restaure sur le même appareil un carnet mis en corbeille hors ligne', () => {
    const stockage = new Map<string, string>();
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('localStorage', {
      getItem: (cle: string) => stockage.get(cle) ?? null,
      setItem: (cle: string, valeur: string) => stockage.set(cle, valeur),
    });
    try {
      const carnet = creerCarnet('Statique', 'Ingénierie', T0);
      expect(sauverCarnet(carnet)).toBeNull();
      expect(mettreEnCorbeille(carnet.id)).toBeNull();
      expect(lireCarnetsLocaux()[0]?.supprimeLe).toBeDefined();
      expect(sauverCarnet(carnet)).toBe('Ce carnet est dans la corbeille.');
      expect(restaurerCarnet(carnet.id)).toBeNull();
      expect(lireCarnetsLocaux()[0]).toMatchObject({ id: carnet.id, titre: carnet.titre });
      expect(lireCarnetsLocaux()[0]?.supprimeLe).toBeUndefined();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('synchronise la mise en corbeille puis la restauration avec le contenu intact', () => {
    const carnet = creerCarnet('Statique', 'Ingénierie', T0);
    const archive = { ...carnet, maj: jours(1).toISOString(), supprimeLe: jours(1).toISOString() };
    const restaure = { ...archive, maj: jours(2).toISOString(), supprimeLe: undefined };
    expect(fusionnerCarnets([carnet], lireCarnets([archive]))).toEqual([archive]);
    expect(fusionnerCarnets([archive], lireCarnets([restaure]))).toEqual([restaure]);
  });

  it('crée un carnet par matière, avec une teinte stable', () => {
    const c = creerCarnet('  Chapitre 3  ', 'Biologie', T0);
    expect(c.titre).toBe('Chapitre 3');
    expect(c.matiere).toBe('Biologie');
    expect(c.teinte).toBe(teinteDe('Biologie'));
    expect(c.cree).toBe(T0.toISOString());
    expect(CarnetSchema.safeParse(c).success).toBe(true);
    expect(creerCarnet('', 'Histoire').titre).toBe('Histoire');
    expect(creerCarnet('', '').titre).toBe('Mon carnet');
  });

  it('joint des cours, refuse le vide et coupe le trop long', () => {
    const c = creerCarnet('Maths', 'Maths', T0);
    expect(ajouterSource(c, { nom: 'vide', type: 'texte', texte: '   ' })).toMatch(/texte lisible/);
    const r = ajouterSource(
      c,
      { nom: 'Long', type: 'pdf', texte: 'a'.repeat(SOURCE_MAX + 500) },
      jours(1),
    );
    if (typeof r === 'string') throw new Error(r);
    expect(r.sources).toHaveLength(1);
    expect(r.sources[0].texte.length).toBeLessThanOrEqual(SOURCE_MAX);
    expect(r.sources[0].texte).toMatch(/non gardée/);
    expect(r.maj).toBe(jours(1).toISOString());
    let plein: Carnet = c;
    for (let i = 0; i < SOURCES_MAX; i++) {
      const s = ajouterSource(plein, { nom: `c${i}`, type: 'texte', texte: 'cours' });
      if (typeof s === 'string') throw new Error(s);
      plein = s;
    }
    expect(ajouterSource(plein, { nom: 'trop', type: 'texte', texte: 'x' })).toMatch(/au plus/);
  });

  it('assemble le texte du cours, titré et plafonné', () => {
    let c: Carnet = creerCarnet('Physique', 'Physique');
    for (const [nom, texte] of [
      ['Cours 1', 'La vitesse est v = d / t.'],
      ['Cours 2', 'La force est F = m × a.'],
    ]) {
      const r = ajouterSource(c, { nom, type: 'texte', texte });
      if (typeof r === 'string') throw new Error(r);
      c = r;
    }
    expect(texteDuCours(c)).toBe(
      '## Cours 1\nLa vitesse est v = d / t.\n\n## Cours 2\nLa force est F = m × a.',
    );
    expect(texteDuCours(c, 20)).toMatch(/^## Cours 1\nLa vitess\n\[… cours coupé/);
  });

  it('écarte un carnet abîmé à la relecture', () => {
    const bon = creerCarnet('A', 'A');
    expect(lireCarnets([bon, { id: 'x' }, null, 'texte'])).toEqual([bon]);
    expect(lireCarnets('pas une liste')).toEqual([]);
  });
});

describe('flashcards', () => {
  it('monte d’une boîte quand la carte est sue, revient en boîte 0 sinon', () => {
    const [carte] = nouvellesFlashcards([{ recto: 'Capitale de la RDC ?', verso: 'Kinshasa' }], T0);
    expect(carte.boite).toBe(0);
    const sue = reviserCarte(carte, true, T0);
    expect(sue.boite).toBe(1);
    expect(sue.prochaine).toBe(jours(1).toISOString());
    const encore = reviserCarte({ ...sue, boite: 4 }, true, T0);
    expect(encore.boite).toBe(5);
    expect(reviserCarte(encore, true, T0).boite).toBe(5);
    const ratee = reviserCarte(encore, false, T0);
    expect(ratee.boite).toBe(0);
    expect(ratee.prochaine).toBe(T0.toISOString());
  });

  it('ne propose que les cartes à revoir, les moins sues d’abord', () => {
    const cartes = nouvellesFlashcards(
      [
        { recto: 'a', verso: 'a' },
        { recto: 'b', verso: 'b' },
        { recto: 'c', verso: 'c' },
      ],
      T0,
    );
    const [a, b, c] = cartes;
    const liste = [reviserCarte(a, true, T0), { ...b, boite: 2 }, c];
    expect(cartesARevoir(liste, T0).map((x) => x.recto)).toEqual(['c', 'b']);
    expect(cartesARevoir(liste, jours(2)).map((x) => x.recto)).toEqual(['c', 'a', 'b']);
    expect(maitrise([{ ...a, boite: 3 }, b])).toBe(50);
    expect(maitrise([])).toBe(0);
  });
});

describe('quiz', () => {
  const questions = QuizSchema.parse({
    questions: [
      {
        question: '1 + 1 ?',
        choix: ['1', '2', '3'],
        bonne: 1,
        explication: 'Un plus un font deux.',
      },
      { question: '2 × 3 ?', choix: ['6', '5'], bonne: 0, explication: 'Deux fois trois.' },
      { question: '10 / 2 ?', choix: ['4', '5'], bonne: 1, explication: 'La moitié de dix.' },
      { question: '3² ?', choix: ['6', '9'], bonne: 1, explication: 'Trois fois trois.' },
    ],
  }).questions;

  it('corrige et note sur 20', () => {
    const r = corrigerQuiz(questions, [1, 0, 0, null]);
    expect(r.bonnes).toBe(2);
    expect(r.total).toBe(4);
    expect(r.note).toBe(10);
    expect(r.pourcent).toBe(50);
    expect(r.details[2]).toEqual({ juste: false, choisie: 0, bonne: 1 });
    expect(r.details[3].choisie).toBeNull();
    expect(corrigerQuiz(questions, [1, 0, 1, 1]).note).toBe(20);
  });

  it('refuse une bonne réponse hors des choix', () => {
    const r = QuizSchema.safeParse({
      questions: [{ question: 'q', choix: ['a', 'b'], bonne: 2, explication: 'e' }],
    });
    expect(r.success).toBe(false);
  });
});

describe('réponses de l’IA', () => {
  it('extrait le JSON même entouré de texte ou de balises', () => {
    const json = '{"sections":[{"titre":"Intro","points":["La cellule est l’unité du vivant."]}]}';
    expect(FichesSchema.safeParse(extraireJson(json)).success).toBe(true);
    expect(
      FichesSchema.safeParse(extraireJson('Voici :\n```json\n' + json + '\n```')).success,
    ).toBe(true);
    expect(extraireJson('pas de JSON')).toBeNull();
    expect(extraireJson('{ cassé ')).toBeNull();
  });

  it('demande du JSON pour chaque outil', () => {
    for (const o of ['fiches', 'flashcards', 'quiz', 'guide'] as const)
      expect(consigneOutil(o)).toMatch(/JSON/);
  });
});

describe('fusion avec le compte', () => {
  it('garde la version la plus récente et oublie les carnets effacés', () => {
    const a = creerCarnet('A', 'A', T0);
    const b = creerCarnet('B', 'B', T0);
    const aCompte = { ...a, titre: 'A modifié', maj: jours(1).toISOString() };
    const c = { ...creerCarnet('C', 'C', T0), maj: jours(2).toISOString() };
    const r = fusionnerCarnets([a, b], [aCompte, c], new Set([b.id]));
    expect(r.map((x) => x.titre)).toEqual(['C', 'A modifié']);
    const r2 = fusionnerCarnets([{ ...a, maj: jours(3).toISOString(), titre: 'local' }], [aCompte]);
    expect(r2).toHaveLength(1);
    expect(r2[0].titre).toBe('local');
  });
});
