import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fusionner,
  requetesDe,
  rechercheApprofondie,
  rechercherBrave,
} from '@/lib/agent/recherche-approfondie';

afterEach(() => vi.unstubAllGlobals());

describe('fusion des résultats', () => {
  it('une page trouvée par plusieurs requêtes passe devant, sans doublon', () => {
    const a = [
      { titre: 'A', url: 'https://x.fr/a', extrait: '' },
      { titre: 'B', url: 'https://x.fr/b', extrait: '' },
    ];
    const b = [
      { titre: 'B', url: 'https://x.fr/b/', extrait: 'bon extrait' },
      { titre: 'C', url: 'https://x.fr/c', extrait: '' },
    ];
    const f = fusionner([a, b]);
    expect(f.map((r) => r.url)).toEqual(['https://x.fr/b', 'https://x.fr/a', 'https://x.fr/c']);
    expect(f[0].extrait).toBe('bon extrait');
  });
});

describe('sous-requêtes', () => {
  it('la question passe en premier, sans doublon, au plus 4', () => {
    expect(
      requetesDe('Prix du cuivre', ['Prix du cuivre', 'copper price 2026', 'x', 'y', 'z']),
    ).toEqual(['Prix du cuivre', 'copper price 2026', 'x', 'y']);
  });
});

describe('Brave Search', () => {
  it('sans clé : rien, pas d’appel réseau', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await rechercherBrave('x', undefined, '')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('avec une clé : résultats lus et balises retirées', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              web: {
                results: [
                  {
                    title: '<strong>Cuivre</strong>',
                    url: 'https://ex.fr/c',
                    description: 'Le <b>cuivre</b>',
                    age: '1 day ago',
                  },
                ],
              },
            }),
            { status: 200 },
          ),
      ),
    );
    const r = await rechercherBrave('cuivre', 'semaine', 'cle');
    expect(r).toEqual([
      { titre: 'Cuivre', url: 'https://ex.fr/c', extrait: 'Le cuivre', age: '1 day ago' },
    ]);
  });
});

describe('recherche approfondie : sources numérotées', () => {
  it('chaque source porte son numéro, et la consigne de citation suit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              web: { results: [{ title: 'Page', url: 'https://ex.fr/p', description: 'extrait' }] },
            }),
            { status: 200 },
          ),
      ),
    );
    process.env.BRAVE_SEARCH_API_KEY = 'cle';
    const texte = await rechercheApprofondie(
      { question: 'test' },
      async () => 'Texte complet de la page.',
    );
    delete process.env.BRAVE_SEARCH_API_KEY;
    expect(texte).toContain('[1] Page');
    expect(texte).toContain('https://ex.fr/p');
    expect(texte).toContain('Texte complet de la page.');
    expect(texte).toContain('citant [n]');
  });
  it('question vide refusée', async () => {
    expect(await rechercheApprofondie({ question: '  ' }, async () => '')).toBe('Question vide.');
  });
});
