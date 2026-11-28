import { describe, expect, it } from 'vitest';
import { classer, formatsParDefaut } from '@/lib/routeur';

describe('routeur de Six', () => {
  it('confie chaque demande au bon spécialiste', () => {
    expect(classer('Ouvre Word et corrige le titre')).toBe('ordinateur');
    expect(classer('Va sur SolidWorks et modélise un cube')).toBe('ordinateur');
    expect(classer('Fais-moi un rapport de 10 pages sur le solaire en RDC')).toBe('rapport');
    expect(classer('Cherche en ligne le prix du cuivre')).toBe('web');
    expect(classer('Pourquoi le ciel est-il bleu ?')).toBe('culture');
    expect(classer('Ça va ?')).toBe('conversation');
  });
  it('un rapport sans format part en Word ; « en PDF » est respecté ; « va sur Word » ne crée pas de fichier', () => {
    expect(formatsParDefaut('Rédige un rapport sur Kinshasa', [])).toEqual(['docx']);
    expect(formatsParDefaut('Rapport en PDF sur Kinshasa', ['pdf'])).toEqual(['pdf']);
    expect(formatsParDefaut('Va sur Word et modifie le titre', [])).toEqual([]);
  });
});
