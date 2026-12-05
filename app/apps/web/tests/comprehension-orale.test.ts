import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demandeNavigateurInterne } from '@/lib/agent/demande-navigation';
import { demandeOrdinateur } from '@/lib/agent/pont-ordinateur';
import { classer } from '@/lib/routeur-regles';
import {
  CONSIGNE_INTERPRETE,
  entreeInterprete,
  estUneSuite,
  interpreterEtClasser,
} from '@/lib/routeur';
import { ChatBodySchema } from '@/lib/api-schemas';

// Recherche d'application de la vraie app de bureau (avec un faux Electron).
const exiger = createRequire(path.resolve('../bureau/ordinateur.cjs'));
const cheminElectron = exiger.resolve('electron');
exiger.cache[cheminElectron] = {
  id: cheminElectron,
  filename: cheminElectron,
  loaded: true,
  exports: { dialog: {}, desktopCapturer: {}, globalShortcut: {} },
} as unknown as NodeJS.Module;
const { trouverApplication } = exiger('../bureau/ordinateur.cjs') as {
  trouverApplication: (l: { nom: string; id: string }[], d: string) => { nom: string };
};
const MENU = [
  'Bloc-notes',
  'Word',
  'Excel',
  'PowerPoint',
  'Calculatrice',
  'Explorateur de fichiers',
  'SOLIDWORKS 2025',
  'SOLIDWORKS 2025 Routing Library Manager',
  'SOLIDWORKS Rx 2025',
  'Paint',
].map((nom, i) => ({ nom, id: String(i) }));

describe('comprendre ce que la personne veut dire, comme à l’oral', () => {
  it('« solide », « SW », « exel », « la calculette »… sont les bonnes applications', () => {
    const attendu: [string, string][] = [
      ['solide', 'SOLIDWORKS 2025'],
      ['Solide', 'SOLIDWORKS 2025'],
      ['solid', 'SOLIDWORKS 2025'],
      ['SW', 'SOLIDWORKS 2025'],
      ['solide works', 'SOLIDWORKS 2025'],
      ['exel', 'Excel'],
      ['la calculette', 'Calculatrice'],
      ['le bloc', 'Bloc-notes'],
      ['l’explo', 'Explorateur de fichiers'],
      ['powerpont', 'PowerPoint'],
      ['calculatrise', 'Calculatrice'],
    ];
    for (const [oral, nom] of attendu) expect(trouverApplication(MENU, oral).nom, oral).toBe(nom);
  });

  it('une faute ne fait jamais deviner entre plusieurs applications', () => {
    expect(() => trouverApplication(MENU, 'solidwroks')).toThrow();
    expect(() => trouverApplication(MENU, 'zorglub')).toThrow();
  });

  it('« touche la souris », « prends la main » : le premier plan (ordinateur)', () => {
    for (const q of [
      'Va sur solide, touche la souris',
      "J'insiste, va directement sur solide, touche la souris",
      'Non, prends la souris toi-même',
      'Fais-le à la souris',
      'Prends la main et ouvre exel',
      'Va sur solide et crée une nouvelle pièce, fais-le devant moi',
    ]) {
      expect(classer(q), q).toBe('ordinateur');
      expect(demandeOrdinateur(q), q).toBe(true);
    }
  });

  it('« va directement sur solide » : une application, pas un site', () => {
    for (const q of [
      'Va directement sur solide',
      'va sur exel',
      'Mets-toi sur la calculette',
      'Lance SW',
    ]) {
      expect(demandeNavigateurInterne(q), q).toBe(false);
      expect(demandeOrdinateur(q), q).toBe(true);
      expect(['arriere_plan', 'ordinateur'], q).toContain(classer(q));
    }
    // Un vrai site reste au navigateur.
    expect(demandeNavigateurInterne('Va sur github.com')).toBe(true);
  });
});

describe('Six Interprète : traduit la façon de parler, la traduction va au spécialiste', () => {
  const env = (valeurs: Record<string, string>) => (n: string) => valeurs[n];

  it('a son propre modèle, reçoit la demande d’avant, et le chef choisit sur sa traduction', async () => {
    const vus: { model: string; contenu: string }[] = [];
    const appeler = (async (_u: string, init: RequestInit) => {
      const corps = JSON.parse(String(init.body)) as {
        model: string;
        messages: { role: string; content: string }[];
      };
      vus.push({ model: corps.model, contenu: corps.messages.at(-1)?.content ?? '' });
      const contenu =
        corps.model === 'interprete' ? 'Ouvrir SolidWorks, au premier plan.' : 'ordinateur';
      return new Response(JSON.stringify({ message: { content: contenu } }));
    }) as unknown as typeof fetch;
    const r = await interpreterEtClasser(
      "j'insiste, touche la souris",
      env({
        IA_LOCALE_MODELE_INTERPRETE: 'interprete',
        IA_LOCALE_MODELE_COMPRENDRE: 'expression',
        IA_LOCALE_MODELE_CHEF: 'chef',
      }),
      appeler,
      'va directement sur solide',
    );
    expect(r).toEqual({
      specialite: 'ordinateur',
      comprise: 'Ouvrir SolidWorks, au premier plan.',
      suite: true,
    });
    expect(vus.map((v) => v.model)).toEqual(['interprete', 'chef']);
    expect(vus[0].contenu).toBe(
      entreeInterprete("j'insiste, touche la souris", 'va directement sur solide'),
    );
    expect(vus[0].contenu).toContain(
      'Avant, la personne avait demandé : va directement sur solide',
    );
  });

  it('sans modèle chef, la traduction de l’interprète suffit aux règles', async () => {
    const appeler = (async () =>
      new Response(
        JSON.stringify({ message: { content: 'Ouvrir SolidWorks, au premier plan.' } }),
      )) as unknown as typeof fetch;
    const r = await interpreterEtClasser(
      'ouvre moi sol id works devant moi stp',
      env({ IA_LOCALE_MODELE_INTERPRETE: 'interprete' }),
      appeler,
    );
    expect(r.specialite).toBe('ordinateur');
  });

  it('sait comment la demande a été saisie : dictée du navigateur, du téléphone, app de bureau ou clavier', async () => {
    const recus: string[] = [];
    const appeler = (async (_u: string, init: RequestInit) => {
      const corps = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      recus.push(corps.messages.at(-1)?.content ?? '');
      return new Response(JSON.stringify({ message: { content: 'Ouvrir Excel.' } }));
    }) as unknown as typeof fetch;
    const e = env({ IA_LOCALE_MODELE_INTERPRETE: 'interprete' });
    await interpreterEtClasser('Ouvre ex elle', e, appeler, undefined, 'dictee-telephone');
    await interpreterEtClasser('Ouvre XL.', e, appeler, undefined, 'transcription-bureau');
    await interpreterEtClasser('ouvre le dossier Solidarite', e, appeler, undefined, 'clavier');
    await interpreterEtClasser('ouvre ex elle stp', e, appeler); // source inconnue : rien d'inventé
    expect(recus).toEqual([
      'Saisie : dictée vocale du téléphone\nOuvre ex elle',
      "Saisie : voix transcrite par l'app de bureau\nOuvre XL.",
      'Saisie : tapée au clavier\nouvre le dossier Solidarite',
      'ouvre ex elle stp',
    ]);
    // La ligne de saisie vient avant la demande d'avant (comme dans les exercices d'entraînement).
    expect(entreeInterprete("j'insiste", 'ouvre exel', 'dictee-navigateur')).toBe(
      "Saisie : dictée vocale du navigateur\nAvant, la personne avait demandé : ouvre exel\nMaintenant : j'insiste",
    );
    expect(CONSIGNE_INTERPRETE).toContain('Tapée au clavier');
  });

  it('relie un message à celui d’avant quand il le continue, pas quand c’est une autre demande', async () => {
    // La suite (phrase coupée, complément, précision) :
    expect(estUneSuite('solide', 'va sur')).toBe(true);
    expect(estUneSuite('et fais-moi un tableau des dépenses', 'ouvre Excel')).toBe(true);
    expect(estUneSuite('en PDF', 'Fais un rapport sur le feu de circulation')).toBe(true);
    expect(estUneSuite('au premier plan', 'ouvre Word')).toBe(true);
    expect(estUneSuite('non plutôt sur 3 pages', 'fais un rapport sur la 5G')).toBe(true);
    expect(estUneSuite('sur la sécurité routière', 'Fais un rapport')).toBe(true);
    // Sans lien : une nouvelle demande complète, une politesse, une question.
    expect(estUneSuite('ouvre la Calculatrice', 'ouvre Excel.')).toBe(false);
    expect(estUneSuite('merci', 'ouvre Excel')).toBe(false);
    expect(estUneSuite('Quelle est la capitale du Kenya ?', 'fais un rapport sur la 5G.')).toBe(
      false,
    );
    expect(estUneSuite('solide')).toBe(false); // rien avant
    // Sans modèle interprète, les deux messages reliés servent quand même à choisir et à comprendre.
    const r = await interpreterEtClasser(
      'et fais-en un rapport de 3 pages',
      env({}),
      fetch,
      'cherche les causes des accidents à Kinshasa',
    );
    expect(r.suite).toBe(true);
    expect(r.comprise).toBe(
      'cherche les causes des accidents à Kinshasa et fais-en un rapport de 3 pages',
    );
    expect(r.specialite).toBe('rapport');
    expect(CONSIGNE_INTERPRETE).toContain(
      'relie les deux : c’est UNE seule demande'.replace('’', "'"),
    );
  });

  it('le chat accepte la source de la saisie, et refuse une source inconnue', () => {
    const base = { messages: [{ role: 'user', content: 'ouvre ex elle' }] };
    expect(ChatBodySchema.safeParse({ ...base, saisie: 'dictee-navigateur' }).success).toBe(true);
    expect(ChatBodySchema.safeParse(base).success).toBe(true);
    expect(ChatBodySchema.safeParse({ ...base, saisie: 'telepathie' }).success).toBe(false);
  });
});
