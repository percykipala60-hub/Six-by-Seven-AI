import { describe, expect, it } from 'vitest';
import {
  INSTRUCTIONS_DOSSIER_MAX,
  INSTRUCTIONS_SIX_MAX,
  InstructionsSchema,
  blocInstructions,
} from '@/lib/travail';

describe('blocInstructions', () => {
  it('rien à dire : bloc vide', () => {
    expect(blocInstructions({})).toBe('');
    expect(blocInstructions({ six: '  ', cosinus: '', dossier: '\n' })).toBe('');
  });

  it('assemble les trois niveaux dans l’ordre Six, Cosinus, dossier', () => {
    const b = blocInstructions({ six: 'court', cosinus: 'vérifie', dossier: 'pnpm seulement' });
    expect(b.indexOf('court')).toBeLessThan(b.indexOf('vérifie'));
    expect(b.indexOf('vérifie')).toBeLessThan(b.indexOf('pnpm seulement'));
    expect(b).toContain('SIX.md');
  });

  it('ne garde que les niveaux remplis', () => {
    const b = blocInstructions({ six: 'court' });
    expect(b).toContain('court');
    expect(b).not.toContain('Cosinus');
    expect(b).not.toContain('SIX.md');
  });

  it('coupe un SIX.md trop long', () => {
    const b = blocInstructions({ dossier: 'x'.repeat(INSTRUCTIONS_DOSSIER_MAX + 500) });
    expect(b.match(/x{10,}/)?.[0].length).toBe(INSTRUCTIONS_DOSSIER_MAX);
  });
});

describe('InstructionsSchema', () => {
  it('refuse des instructions de Six trop longues', () => {
    expect(
      InstructionsSchema.safeParse({ six: 'a'.repeat(INSTRUCTIONS_SIX_MAX + 1), cosinus: '' })
        .success,
    ).toBe(false);
    expect(InstructionsSchema.parse({ six: '  a ', cosinus: '' })).toEqual({
      six: 'a',
      cosinus: '',
    });
  });
});
