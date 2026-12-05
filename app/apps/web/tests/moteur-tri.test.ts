import { describe, expect, it } from 'vitest';
import { demandeCao } from '@/lib/routeur-regles';
import { demandeNavigateurInterne } from '@/lib/agent/demande-navigation';

// Cosinus de l'app de bureau : ce qui reste à l'agent en ligne (il a SolidWorks par code et le navigateur).
describe('tri entre le moteur de l’ordinateur et l’agent en ligne', () => {
  it('une pièce SolidWorks part à l’agent en ligne', () => {
    expect(demandeCao('Va sur SolidWorks et fais-moi un cube de 50 mm')).toBe(true);
    expect(demandeCao('Ouvre le Bloc-notes et écris bonjour')).toBe(false);
  });
  it('le navigateur de Cosinus aussi ; les fichiers et applications restent au moteur', () => {
    expect(demandeNavigateurInterne('Va sur github.com et ouvre mes dépôts')).toBe(true);
    expect(demandeNavigateurInterne('Renomme les fichiers du dossier en minuscules')).toBe(false);
  });
});
