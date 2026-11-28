import { describe, expect, it } from 'vitest';
import { enLigne, lienAppairage } from '@/lib/ordinateurs';

describe('ordinateurs du compte', () => {
  it('en ligne si signalé il y a moins de 2 minutes', () => {
    const maintenant = Date.parse('2026-11-28T15:00:00Z');
    expect(enLigne({ vu: '2026-11-28T14:59:10Z' }, maintenant)).toBe(true);
    expect(enLigne({ vu: '2026-11-28T14:57:00Z' }, maintenant)).toBe(false);
  });
  it('le QR contient un lien vers Cosinus avec la demande et le code', () => {
    expect(lienAppairage('https://app.sixbysevenai.com/', 'abc', '012345')).toBe(
      'https://app.sixbysevenai.com/cosinus?appairer=abc&code=012345',
    );
  });
});
