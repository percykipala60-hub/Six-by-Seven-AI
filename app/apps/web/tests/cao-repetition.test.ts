import { describe, expect, it } from 'vitest';
import { deplierRepetitions } from '@/lib/agent/cao';

const esquisse = (elements: unknown[]) => ({
  operations: [
    { op: 'esquisse', plan: 'dessus', elements },
    { op: 'extrusion', profondeur: 5 },
  ],
});
const elements = (p: { operations: unknown[] }) =>
  (p.operations[0] as { elements: Record<string, unknown>[] }).elements;

describe('SixCAO : répétitions déroulées avant la construction', () => {
  it('6 trous sur un cercle : 6 cercles à 60° d’écart', () => {
    const p = deplierRepetitions(
      esquisse([
        { type: 'cercle', centre: [0, 0], diametre: 100 },
        {
          type: 'repetition',
          nombre: 6,
          element: { type: 'cercle', centre: [35, 0], diametre: 8 },
        },
      ]),
    );
    const e = elements(p);
    expect(e).toHaveLength(7);
    expect(e[2].centre).toEqual([17.5, 30.311]);
    expect(e[6].centre).toEqual([17.5, -30.311]);
  });
  it('rectangle tourné → polygone ; décalage d’un demi-pas', () => {
    const p = deplierRepetitions(
      esquisse([
        {
          type: 'repetition',
          nombre: 4,
          decalage: 45,
          element: { type: 'rectangle', centre: [10, 0], largeur: 2, hauteur: 2 },
        },
      ]),
    );
    const e = elements(p);
    expect(e).toHaveLength(4);
    expect(e.every((x) => x.type === 'polygone')).toBe(true);
  });
  it('répétition en ligne avec « pas »', () => {
    const p = deplierRepetitions(
      esquisse([
        {
          type: 'repetition',
          nombre: 3,
          pas: [20, 0],
          element: { type: 'cercle', centre: [0, 0], diametre: 5 },
        },
      ]),
    );
    expect(elements(p).map((x) => x.centre)).toEqual([
      [0, 0],
      [20, 0],
      [40, 0],
    ]);
  });
  it('trop d’éléments : refusé', () => {
    expect(() =>
      deplierRepetitions(
        esquisse([
          {
            type: 'repetition',
            nombre: 100,
            element: {
              type: 'repetition',
              nombre: 100,
              pas: [1, 0],
              element: { type: 'cercle', centre: [50, 0], diametre: 0.1 },
            },
          },
        ]),
      ),
    ).toThrow(/trop/);
  });
});
