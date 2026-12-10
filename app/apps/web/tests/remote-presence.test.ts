import { describe, expect, it } from 'vitest';
import { discussionsAnnoncees } from '../lib/remote-presence';

describe('discussionsAnnoncees', () => {
  it('réunit les discussions annoncées par chaque appareil, sans doublon', () => {
    const s = discussionsAnnoncees({
      a: [{ discussions: ['d1', 'd2'] }],
      b: [{ discussions: ['d2', 'd3'] }, { discussions: [] }],
    });
    expect([...s].sort()).toEqual(['d1', 'd2', 'd3']);
  });
  it('ignore ce qui n’est pas une liste de textes', () => {
    const s = discussionsAnnoncees({
      a: [{ discussions: 'd1' }, { discussions: [1, null, 'd4'] }, {}],
    });
    expect([...s]).toEqual(['d4']);
  });
});

describe('discussions servies après un rechargement de la page', () => {
  it('sont relues depuis la fenêtre (sessionStorage), puis retirées normalement', async () => {
    const stock = new Map<string, string>();
    const sessionStorage = {
      getItem: (k: string) => stock.get(k) ?? null,
      setItem: (k: string, v: string) => void stock.set(k, v),
      removeItem: (k: string) => void stock.delete(k),
    };
    Object.assign(globalThis, { sessionStorage });
    stock.set('six-remote-servies', JSON.stringify(['d1', 42, 'd2']));
    const { vi } = await import('vitest');
    vi.resetModules();
    const m = await import('../lib/remote-presence');
    expect(m.estAnnoncee('d1')).toBe(true);
    expect(m.estAnnoncee('d2')).toBe(true);
    m.retirerDiscussion('d1');
    expect(JSON.parse(stock.get('six-remote-servies') ?? '[]')).toEqual(['d2']);
    m.retirerDiscussion('d2');
    expect(stock.has('six-remote-servies')).toBe(false);
    Reflect.deleteProperty(globalThis, 'sessionStorage');
  });
});
