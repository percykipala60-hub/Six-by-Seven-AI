import { describe, expect, it } from 'vitest';
import { modelisateurClaude, modeliser } from '@/lib/agent/cao';

const avecCle = (n: string) => (n === 'ANTHROPIC_API_KEY' ? 'cle-de-test' : undefined);
const sansCle = () => undefined;

describe('modélisation SolidWorks : qui écrit le programme', () => {
  it('objet réel (grenade) : Claude, s’il y a une clé', () => {
    expect(modelisateurClaude('modélise une grenade', avecCle, false)).toBe(true);
  });
  it('forme simple aussi : Claude (Opus) dès qu’il y a une clé, même avec un modèle local', () => {
    const local = (n: string) =>
      n === 'ANTHROPIC_API_KEY'
        ? 'cle'
        : n === 'IA_LOCALE_MODELE_CAO'
          ? 'six-modelisateur-6'
          : undefined;
    expect(modelisateurClaude('un tube Ø50 longueur 100', local, false)).toBe(true);
    expect(modelisateurClaude('un tube Ø50 longueur 100', local, true)).toBe(true);
  });
  it('sans clé Anthropic ou désactivé : toujours le modèle local', () => {
    expect(modelisateurClaude('modélise une grenade', sansCle, true)).toBe(false);
    const coupe = (n: string) =>
      n === 'ANTHROPIC_API_KEY' ? 'cle' : n === 'IA_LOCALE_CAO_CLAUDE' ? '0' : undefined;
    expect(modelisateurClaude('modélise une grenade', coupe, true)).toBe(false);
  });
});

describe('Six en ligne : pièce écrite par le serveur, construite par l’app de bureau', () => {
  it('sur le serveur (aucun modèle local) : toujours Claude, même pour une forme simple', () => {
    expect(modelisateurClaude('un tube Ø50 longueur 100', avecCle, false)).toBe(true);
  });
  it('sur l’ordinateur avec un modèle local : Claude quand même (le petit modèle n’écrit plus les pièces)', () => {
    const local = (n: string) =>
      n === 'ANTHROPIC_API_KEY'
        ? 'cle'
        : n === 'IA_LOCALE_MODELE_CAO'
          ? 'six-modelisateur-6'
          : undefined;
    expect(modelisateurClaude('un tube Ø50 longueur 100', local, false)).toBe(true);
  });
  it('la pièce passe par l’exécuteur de l’app de bureau, sans SolidWorks sur le serveur', async () => {
    const recus: unknown[] = [];
    const p = await modeliser(
      'un cube de 20 mm',
      sansCle,
      undefined,
      fetch,
      true,
      async (programme) => {
        recus.push(programme);
        return {
          ok: true,
          volume_cm3: 8,
          aire_cm2: 24,
          boite_mm: [20, 20, 20],
          corps: 1,
          erreur: null,
          etape: null,
          dossier: 'C:/pieces',
        };
      },
    );
    expect(recus).toHaveLength(1);
    expect(p?.dossier).toBe('C:/pieces');
    expect(p?.resultat.ok).toBe(true);
  });
});
