import { describe, expect, it } from 'vitest';
import {
  CONSIGNE_CORRECTION_DICTEE,
  correctionAcceptable,
  nettoyerCorrection,
} from '@/lib/correction-dictee';

describe('correction de fin de dictée', () => {
  const dit = 'euh ouvre ex elle et fait moi un tableau des dépense du mois';

  it('accepte une vraie correction, de la même longueur à peu près', () => {
    expect(
      correctionAcceptable(dit, 'Ouvre Excel et fais-moi un tableau des dépenses du mois.'),
    ).toBe(true);
  });

  it('refuse ce qui n’est pas la dictée corrigée : réponse, texte vide, inventé ou tronqué', () => {
    expect(correctionAcceptable(dit, 'Voici le texte corrigé : …')).toBe(false);
    expect(correctionAcceptable(dit, 'Bien sûr ! J’ouvre Excel.')).toBe(false);
    expect(correctionAcceptable(dit, '')).toBe(false);
    expect(correctionAcceptable(dit, 'Ouvre Excel.')).toBe(false); // la moitié a disparu
    expect(correctionAcceptable(dit, `${dit} ${dit} ${dit}`)).toBe(false); // inventé
    expect(correctionAcceptable(dit, dit)).toBe(false); // rien à changer
  });

  it('nettoie la réponse du modèle', () => {
    expect(nettoyerCorrection('<think>…</think>« Ouvre Excel. »')).toBe('Ouvre Excel.');
    expect(nettoyerCorrection('Texte corrigé : Ouvre Excel.')).toBe('Ouvre Excel.');
  });

  it('ne reformule pas et ne répond pas', () => {
    expect(CONSIGNE_CORRECTION_DICTEE).toContain('ne reformule pas');
    expect(CONSIGNE_CORRECTION_DICTEE).toContain('ne réponds pas');
  });
});
