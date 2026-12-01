import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { classer, classerAvecChef, formatsParDefaut } from '@/lib/routeur';
import { executerPython, extraireCode } from '@/lib/calcul-code';

describe('routeur de Six', () => {
  it('confie chaque demande au bon spécialiste (7 rôles)', () => {
    expect(classer('Ouvre Word et corrige le titre')).toBe('arriere_plan');
    expect(classer('Clique sur le bouton Enregistrer à l’écran')).toBe('ordinateur');
    expect(classer('Va sur SolidWorks et modélise un cube')).toBe('arriere_plan');
    expect(classer('Va sur solidworks et fais moi un cude de 40 mm de côté')).toBe('arriere_plan');
    expect(classer('Va sur SolidWorks et clique sur Fichier')).toBe('ordinateur');
    expect(
      classer('Fais une sphère en commençant par faire un demi cercle fermé puis vas dans bossage'),
    ).toBe('arriere_plan');
    expect(classer('Crée un dossier Photos 2026 et renomme mes images')).toBe('arriere_plan');
    expect(classer('Fais-moi un rapport de 10 pages sur le solaire en RDC')).toBe('rapport');
    expect(classer('Cherche en ligne le prix du cuivre')).toBe('web');
    expect(classer('Calcule les intérêts composés de 200 000 FC à 5 % sur 3 ans')).toBe('calcul');
    expect(classer('Combien font 17 × 23 ?')).toBe('calcul');
    expect(classer('Pourquoi le ciel est-il bleu ?')).toBe('culture');
    expect(classer('Ça va ?')).toBe('conversation');
  });
  it('un rapport sans format part en Word ; « en PDF » est respecté ; « va sur Word » ne crée pas de fichier', () => {
    expect(formatsParDefaut('Rédige un rapport sur Kinshasa', [])).toEqual(['docx']);
    expect(formatsParDefaut('Rapport en PDF sur Kinshasa', ['pdf'])).toEqual(['pdf']);
    expect(formatsParDefaut('Va sur Word et modifie le titre', [])).toEqual([]);
  });
});

describe('chef (modèle) pour les demandes que les règles ne reconnaissent pas', () => {
  const env = (valeurs: Record<string, string>) => (n: string) => valeurs[n];
  const reponse = (mot: string) =>
    (async () =>
      new Response(JSON.stringify({ message: { content: mot } }))) as unknown as typeof fetch;

  it('sans réponse du chef, la règle décide (arrière-plan d’abord)', async () => {
    const appeler = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    expect(
      await classerAvecChef(
        'Ouvre Word et corrige le titre',
        env({ IA_LOCALE_MODELE_CHEF: 'c' }),
        appeler,
      ),
    ).toBe('arriere_plan');
  });
  it('Six Expression reformule, puis le chef choisit à partir de la reformulation', async () => {
    const vus: string[] = [];
    const appeler = (async (_u: string, init: RequestInit) => {
      const corps = JSON.parse(String(init.body)) as {
        model: string;
        messages: { content: string }[];
      };
      vus.push(corps.model);
      const contenu =
        corps.model === 'expr'
          ? 'Modéliser un vérin hydraulique dans SolidWorks, en arrière-plan.'
          : 'arriere_plan';
      return new Response(JSON.stringify({ message: { content: contenu } }));
    }) as unknown as typeof fetch;
    expect(
      await classerAvecChef(
        'fais moi vérin hydraulik sur solidworks en arriere plan',
        env({ IA_LOCALE_MODELE_CHEF: 'chef', IA_LOCALE_MODELE_CONVERSATION: 'expr' }),
        appeler,
      ),
    ).toBe('arriere_plan');
    expect(vus).toEqual(['expr', 'chef']);
  });
  it('le modèle chef tranche une demande ambiguë', async () => {
    const q = 'Aide-moi à préparer la soutenance de mon travail de fin de cycle';
    expect(await classerAvecChef(q, env({ IA_LOCALE_MODELE_CHEF: 'c' }), reponse('rapport'))).toBe(
      'rapport',
    );
    expect(
      await classerAvecChef(q, env({ IA_LOCALE_MODELE_CHEF: 'c' }), reponse('Arrière-plan')),
    ).toBe('arriere_plan');
  });
  it('sans modèle chef, ou s’il répond mal, on reste sur la conversation', async () => {
    const q = 'Aide-moi à préparer la soutenance de mon travail de fin de cycle';
    expect(await classerAvecChef(q, env({}), reponse('rapport'))).toBe('conversation');
    expect(await classerAvecChef(q, env({ IA_LOCALE_MODELE_CHEF: 'c' }), reponse('banane'))).toBe(
      'conversation',
    );
  });
});

const python = spawnSync('python', ['--version']).status === 0;

describe('calcul par code', () => {
  it('extrait le programme d’un bloc ```python', () => {
    expect(extraireCode('Voici :\n```python\nprint(1+1)\n```')).toBe('print(1+1)');
    expect(extraireCode('print(2)')).toBe('print(2)');
  });
  it.runIf(python)(
    'exécute un calcul permis et refuse fichiers, système et attributs cachés',
    async () => {
      const env = () => undefined;
      expect(
        await executerPython(
          'from fractions import Fraction\nprint(Fraction(1,3)+Fraction(1,6))',
          env,
        ),
      ).toBe('1/2');
      expect(await executerPython('import math\nprint(round(200000*1.05**3))', env)).toBe('231525');
      expect(await executerPython('import os\nprint(os.listdir())', env)).toBeNull();
      expect(await executerPython("print(open('x').read())", env)).toBeNull();
      expect(await executerPython('print((1).__class__.__bases__)', env)).toBeNull();
      expect(await executerPython('while True: pass', env)).toBeNull();
    },
    20_000,
  );
});
