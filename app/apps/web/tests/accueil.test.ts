import { describe, expect, it } from 'vitest';
import { phraseAccueil } from '@/lib/accueil';

describe('accueil', () => {
  it('reste la même pendant l’heure, change selon l’heure et le moment', () => {
    const a = phraseAccueil('chat', new Date(2026, 11, 1, 20, 5));
    expect(phraseAccueil('chat', new Date(2026, 11, 1, 20, 55))).toBe(a);
    const soir = new Set(
      Array.from({ length: 30 }, (_, j) => phraseAccueil('chat', new Date(2026, 11, j + 1, 20))),
    );
    expect(soir.size).toBeGreaterThan(2);
    for (const p of soir) expect(p).not.toMatch(/Bonjour|matinée/);
  });
  it('court, sans description de tout ce que Six sait faire', () => {
    for (let h = 0; h < 24; h++) {
      const p = phraseAccueil('cosinus', new Date(2026, 11, 1, h));
      expect(p.length).toBeLessThan(60);
    }
  });
});
