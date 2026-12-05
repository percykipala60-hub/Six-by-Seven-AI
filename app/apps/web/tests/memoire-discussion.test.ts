import { describe, expect, it } from 'vitest';
import { ChatBodySchema, ResumeBodySchema } from '@/lib/api-schemas';
import {
  GARDER_RECENTS,
  SEUIL_COMPACTER,
  aCompacter,
  couverts,
  extraitAResumer,
  messagesMemoire,
  repere,
} from '@/lib/memoire-discussion';
import type { ChatMessage } from '@/lib/types';

const fil = (n: number): ChatMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: `message ${i}`,
    date: 1000 + i,
  }));

describe('mémoire compactée d’une discussion longue', () => {
  it('ne compacte pas une discussion courte', () => {
    expect(aCompacter(fil(SEUIL_COMPACTER))).toBeNull();
  });

  it('résume la partie ancienne et garde les messages récents en entier', () => {
    const m = fil(30);
    expect(aCompacter(m)).toEqual({ de: 0, a: 30 - GARDER_RECENTS });
    const resume = { texte: '- La personne prépare un rapport sur la 5G.', jusqua: repere(m[17]) };
    expect(couverts(m, resume)).toBe(18);
    // Après le résumé : rien à refaire tant que la suite ne dépasse pas le seuil.
    expect(aCompacter(m, resume)).toBeNull();
    const plus = fil(18 + SEUIL_COMPACTER + 2);
    expect(aCompacter(plus, resume)).toEqual({ de: 18, a: plus.length - GARDER_RECENTS });
  });

  it('reste juste quand les plus vieux messages sortent de la liste gardée', () => {
    const m = fil(60);
    const resume = { texte: 'x', jusqua: repere(m[10]) };
    expect(couverts(m.slice(20), resume)).toBe(0); // le repère est sorti : tout ce qui reste est plus récent
    expect(couverts(m.slice(5), resume)).toBe(6);
  });

  it('donne la discussion à résumer en texte, messages longs raccourcis', () => {
    const t = extraitAResumer([
      { role: 'user', content: 'Fais un rapport sur la 5G' },
      { role: 'assistant', content: 'a'.repeat(5000) },
    ]);
    expect(t).toContain('Personne : Fais un rapport sur la 5G');
    expect(t).toContain('Six : ');
    expect(t.length).toBeLessThan(2000);
  });

  it('le résumé passe en tête de la discussion, puis Six confirme s’en souvenir', () => {
    const [u, a] = messagesMemoire('- rapport 5G, 3 pages');
    expect(u.role).toBe('user');
    expect(u.content).toContain('- rapport 5G, 3 pages');
    expect(a.role).toBe('assistant');
    const base = { messages: [{ role: 'user', content: 'et la conclusion ?' }] };
    expect(ChatBodySchema.safeParse({ ...base, resume: '- rapport 5G' }).success).toBe(true);
    expect(ResumeBodySchema.safeParse({ extrait: 'Personne : bonjour' }).success).toBe(true);
    expect(ResumeBodySchema.safeParse({ extrait: '' }).success).toBe(false);
  });
});

describe('compactage « /compacter » et discussions très longues', () => {
  it('à la main : tout est résumé sauf le dernier échange', () => {
    expect(aCompacter(fil(6), undefined, true)).toEqual({ de: 0, a: 4 });
    expect(aCompacter(fil(2), undefined, true)).toBeNull();
  });
  it('peu de messages mais beaucoup de texte : compacte quand même', () => {
    const long = fil(6).map((m) => ({ ...m, content: 'x'.repeat(15_000) }));
    expect(aCompacter(long)).toEqual({ de: 0, a: 4 });
    expect(aCompacter(fil(6))).toBeNull();
  });
  it('accepte une consigne pour le résumé', () => {
    expect(
      ResumeBodySchema.safeParse({ extrait: 'Personne : bonjour', consigne: 'garde les chiffres' })
        .success,
    ).toBe(true);
  });
});
