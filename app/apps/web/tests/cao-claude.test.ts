import { describe, expect, it } from 'vitest';
import { modelisateurClaude } from '@/lib/agent/cao';

const avecCle = (n: string) => (n === 'ANTHROPIC_API_KEY' ? 'cle-de-test' : undefined);
const sansCle = () => undefined;

describe('modélisation SolidWorks : qui écrit le programme', () => {
  it('objet réel (grenade) : Claude, s’il y a une clé', () => {
    expect(modelisateurClaude('modélise une grenade', avecCle, false)).toBe(true);
  });
  it('forme simple : modèle local, sauf avec Pluton', () => {
    expect(modelisateurClaude('un tube Ø50 longueur 100', avecCle, false)).toBe(false);
    expect(modelisateurClaude('un tube Ø50 longueur 100', avecCle, true)).toBe(true);
  });
  it('sans clé Anthropic ou désactivé : toujours le modèle local', () => {
    expect(modelisateurClaude('modélise une grenade', sansCle, true)).toBe(false);
    const coupe = (n: string) =>
      n === 'ANTHROPIC_API_KEY' ? 'cle' : n === 'IA_LOCALE_CAO_CLAUDE' ? '0' : undefined;
    expect(modelisateurClaude('modélise une grenade', coupe, true)).toBe(false);
  });
});
