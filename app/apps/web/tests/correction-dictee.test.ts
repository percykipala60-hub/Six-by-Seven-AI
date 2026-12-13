import { describe, expect, it } from 'vitest';
import {
  appliquerCorrection,
  CONSIGNE_CORRECTION_DICTEE,
  correctionAcceptable,
  correctionEnDirectAcceptable,
  morceauACorriger,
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

  it('refuse une réécriture qui change ses mots (tu devenu vous, phrase reformulée)', () => {
    expect(
      correctionAcceptable(
        'euh bonjour six est-ce que tu peux ouvrir ex elle',
        "Bonjour, s'il vous plaît, pouvez-vous ouvrir Excel ?",
      ),
    ).toBe(false);
    expect(
      correctionAcceptable(
        'et me faire un tableau des dépense du mois',
        'Établir un tableau de mes dépenses pour ce mois-ci.',
      ),
    ).toBe(false);
    expect(
      correctionAcceptable(
        'euh bonjour six est-ce que tu peux ouvrir ex elle',
        'Bonjour Six, est-ce que tu peux ouvrir Excel ?',
      ),
    ).toBe(true);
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

describe('correction pendant la dictée', () => {
  const c = { brut: 'euh ouvre ex elle et fait moi', propre: 'Ouvre Excel et fais-moi' };

  it('affiche le début corrigé, suivi des mots encore bruts', () => {
    expect(appliquerCorrection('euh ouvre ex elle et fait moi un tableau', c)).toBe(
      'Ouvre Excel et fais-moi un tableau',
    );
    // La transcription reprend tout : majuscules et ponctuation peuvent changer, le début reste reconnu.
    expect(appliquerCorrection('Euh, ouvre ex elle, et fait moi un tableau', c)).toBe(
      'Ouvre Excel et fais-moi un tableau',
    );
  });

  it('garde le texte brut si le début a changé', () => {
    expect(appliquerCorrection('ouvre word et fait moi un tableau', c)).toBe(
      'ouvre word et fait moi un tableau',
    );
    expect(appliquerCorrection('euh ouvre', c)).toBe('euh ouvre');
    expect(appliquerCorrection('un deux trois', null)).toBe('un deux trois');
  });

  it('ne corrige que des phrases terminées, et seulement les mots nouveaux', () => {
    expect(morceauACorriger('un deux trois quatre cinq six sept huit', null)).toBeNull();
    expect(morceauACorriger('bonjour je voudrais un tableau. et aussi un', null)).toEqual({
      jusqua: 'bonjour je voudrais un tableau.',
      nouveau: 'bonjour je voudrais un tableau.',
    });
    // Le dernier mot peut encore changer : une phrase qui vient de finir attend l'aperçu suivant.
    expect(morceauACorriger('bonjour je voudrais un tableau.', null)).toBeNull();
    const c2 = { brut: 'euh ouvre ex elle.', propre: 'Ouvre Excel.' };
    expect(morceauACorriger('euh ouvre ex elle. Fait moi un tableau. Et', c2)).toEqual({
      jusqua: 'euh ouvre ex elle. Fait moi un tableau.',
      nouveau: 'Fait moi un tableau.',
    });
    expect(morceauACorriger('euh ouvre ex elle. Et puis. Et', c2)).toBeNull();
  });

  it('refuse une phrase complétée ou commentée', () => {
    expect(
      correctionEnDirectAcceptable(
        'fait moi un tableau des dépense.',
        'Fais-moi un tableau des dépenses.',
      ),
    ).toBe(true);
    expect(
      correctionEnDirectAcceptable(
        'fait moi un tableau des dépense.',
        'Fais-moi un tableau des dépenses du mois de mai pour la réunion de demain.',
      ),
    ).toBe(false);
    expect(
      correctionEnDirectAcceptable(
        'et me faire un tableau des',
        'Et me faire un tableau des… (réponse non fournie)',
      ),
    ).toBe(false);
  });
});
