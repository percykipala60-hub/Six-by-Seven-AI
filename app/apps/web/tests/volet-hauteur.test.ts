import { afterEach, describe, expect, it, vi } from 'vitest';
import { lireNombre } from '@/components/Volet';

function stockage(valeurs: Record<string, string>) {
  vi.stubGlobal('localStorage', { getItem: (c: string) => valeurs[c] ?? null });
}
afterEach(() => vi.unstubAllGlobals());

describe('hauteur du terminal empilé', () => {
  it('relit le nombre gardé (avant : « {} », le séparateur ne bougeait plus)', () => {
    stockage({ h: '340' });
    expect(lireNombre('h', 260)).toBe(340);
  });
  it('valeur abîmée par une ancienne version (null, NaN, objet, texte) : valeur par défaut', () => {
    for (const v of ['null', '{}', '"x"', 'pas du json']) {
      stockage({ h: v });
      expect(lireNombre('h', 260)).toBe(260);
    }
    stockage({});
    expect(lireNombre('h', 260)).toBe(260);
  });
});
