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
