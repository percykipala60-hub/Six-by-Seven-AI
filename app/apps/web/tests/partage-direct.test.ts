import { beforeEach, expect, it, vi } from 'vitest';

const requetes = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: async () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => ({
      insert: (ligne: unknown) => {
        requetes.insert(ligne);
        return { select: () => ({ single: async () => ({ data: { id: 'p-1' }, error: null }) }) };
      },
      update: (ligne: unknown) => {
        requetes.update(ligne);
        return { eq: () => ({ select: async () => ({ data: [{ id: 'p-1' }], error: null }) }) };
      },
    }),
  }),
}));
import { partageDeDiscussion, partagerDiscussion } from '@/lib/cloud';
import type { ChatMessage } from '@/lib/types';

const stock = new Map<string, string>();
beforeEach(() => {
  stock.clear();
  requetes.insert.mockClear();
  requetes.update.mockClear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stock.get(k) ?? null,
    setItem: (k: string, v: string) => void stock.set(k, v),
  });
});

const fil = (n: number): ChatMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: `message ${i}`,
  })) as ChatMessage[];

it('partage gratuit et en direct : un seul lien par discussion, mis à jour ensuite', async () => {
  const premier = await partagerDiscussion('Rapport 5G', fil(2), 'chat-1');
  expect(premier).toEqual({ lien: 'https://app.sixbysevenai.com/partage/p-1' });
  expect(requetes.insert).toHaveBeenCalledTimes(1);
  expect(partageDeDiscussion('chat-1')).toBe('p-1');

  const second = await partagerDiscussion('Rapport 5G', fil(4), 'chat-1');
  expect(second).toEqual(premier); // même lien, donné une fois aux gens
  expect(requetes.insert).toHaveBeenCalledTimes(1);
  expect(requetes.update).toHaveBeenCalledTimes(1);
});
