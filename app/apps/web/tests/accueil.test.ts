import { describe, expect, it } from 'vitest';
import { accueil, phraseAccueil } from '@/lib/accueil';

describe('accueil', () => {
  it('reste le même pendant l’heure, varie selon les jours', () => {
    const a = phraseAccueil('chat', new Date(2026, 11, 1, 20, 5));
    expect(phraseAccueil('chat', new Date(2026, 11, 1, 20, 55))).toBe(a);
    const soir = new Set(
      Array.from({ length: 30 }, (_, j) => phraseAccueil('chat', new Date(2026, 11, j + 1, 20))),
    );
    expect(soir.size).toBeGreaterThan(2);
    for (const p of soir) expect(p).not.toMatch(/Bonjour|matin/);
  });
  it('jamais « Bonne nuit », qui sonne comme un au revoir', () => {
    for (const e of ['responsive', 'chat', 'cosinus'] as const)
      for (let j = 1; j <= 14; j++)
        for (const h of [23, 0, 2, 4]) {
          const r = accueil(e, new Date(2026, 11, j, h));
          expect(r.salut).toBe('Bonsoir');
          expect(r.phrase).not.toMatch(/Bonne nuit/);
        }
  });
  it('salue par le prénom, et chaque espace parle de son rôle', () => {
    const d = new Date(2026, 11, 8, 15);
    expect(accueil('responsive', d, 'Percy').salut).toMatch(/, Percy$/);
    expect(accueil('responsive', d).phrase).toMatch(/message|réponse|répondre|conversation/i);
    expect(accueil('cosinus', d).phrase).toMatch(/tâche|fais|termine/i);
  });
  it('courtes : une ligne de titre', () => {
    for (let h = 0; h < 24; h++)
      for (const e of ['chat', 'cosinus'] as const)
        expect(phraseAccueil(e, new Date(2026, 11, 1, h), 'Percy').length).toBeLessThan(80);
  });
});
