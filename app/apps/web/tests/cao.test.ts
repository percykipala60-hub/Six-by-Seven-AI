import { describe, expect, it } from 'vitest';
import {
  DEMANDE_CAO,
  FERMER_SOLIDWORKS,
  demandePieceAvecCorrection,
  dimensionsConformes,
  extraireProgramme,
} from '@/lib/agent/cao';

describe('modélisation par code (arrière-plan)', () => {
  it('reconnaît une demande de pièce, pas un simple rangement de fichiers', () => {
    expect(DEMANDE_CAO.test('Modélise une plaque de 100 x 50 percée')).toBe(true);
    expect(DEMANDE_CAO.test('Fais un tube Ø40/Ø28 de 150 de long')).toBe(true);
    expect(DEMANDE_CAO.test('Range mes photos par année')).toBe(false);
  });
  it('extrait le programme SixCAO de la réponse du modèle', () => {
    const p = extraireProgramme(
      'Voici :\n```json\n{"operations": [{"op": "esquisse", "plan": "face", "elements": []}, {"op": "extrusion", "profondeur": 5}]}\n```',
    );
    expect(p?.operations).toHaveLength(2);
    expect(extraireProgramme('Je ne sais pas.')).toBeNull();
    expect(extraireProgramme('{"autre": 1}')).toBeNull();
  });
  it('vérifie les dimensions mesurées contre celles de la demande', () => {
    expect(dimensionsConformes('Plaque 100 x 50 x 20 percée', [100, 50, 20])).toBe(true);
    expect(dimensionsConformes('Plaque 100 x 50 x 20 percée', [50, 50, 20])).toBe(false);
    // Base de 10 + plot de 15 : 25 de haut, somme de deux cotes de la demande.
    expect(
      dimensionsConformes('Socle 50 x 50 épais de 10 avec un plot Ø20 haut de 15', [50, 50, 25]),
    ).toBe(true);
    // Un diamètre occupe deux dimensions de la boîte.
    expect(dimensionsConformes('Fais un tube Ø40/Ø28 de 150 de long', [40, 150, 40])).toBe(true);
    expect(dimensionsConformes('Fais un tube Ø40/Ø28 de 150 de long', [60, 150, 60])).toBe(false);
    expect(dimensionsConformes('Une pièce', [10, 10, 10])).toBeNull();
    // Un cube : une seule cote pour trois dimensions.
    expect(dimensionsConformes('Fais un cube de 23 mm de côté', [23, 23, 23])).toBe(true);
    expect(dimensionsConformes('Fais un cube de 23 mm de côté', [40, 40, 40])).toBe(false);
  });
});

describe('correction courte après une demande de pièce', () => {
  const messages = (q: string) => [
    { role: 'user', content: 'Va sur solidworks et fais moi un cube de 40 mm de côté' },
    { role: 'assistant', content: 'Cube construit : 40 x 40 x 40 mm.' },
    { role: 'user', content: q },
  ];
  it('reprend la demande d’origine avec la correction', () => {
    const r = demandePieceAvecCorrection(messages("J'ai dit 23mm"), "J'ai dit 23mm");
    // Une cote avant, une cote dans la correction : elle est remplacée dans la demande même.
    expect(r).toBe('Va sur solidworks et fais moi un cube de 23 mm de côté');
    expect(demandePieceAvecCorrection(messages('45'), '45')).toBe(
      'Va sur solidworks et fais moi un cube de 45 mm de côté',
    );
    // Plusieurs cotes : la correction est ajoutée à la demande.
    const plaque = [
      { role: 'user', content: 'Modélise une plaque de 100 x 50 x 20' },
      { role: 'user', content: 'plutôt 30 d’épaisseur' },
    ];
    expect(demandePieceAvecCorrection(plaque, 'plutôt 30 d’épaisseur')).toContain('Correction');
  });
  it('ignore un message sans chiffre ou sans pièce avant', () => {
    expect(demandePieceAvecCorrection(messages('merci'), 'merci')).toBeNull();
    expect(
      demandePieceAvecCorrection(
        [
          { role: 'user', content: 'Bonjour' },
          { role: 'user', content: '45' },
        ],
        '45',
      ),
    ).toBeNull();
  });
});

describe('actions SolidWorks par code', () => {
  it('reconnaît « ferme SolidWorks », pas une pièce', () => {
    expect(FERMER_SOLIDWORKS.test('Ferme SolidWorks')).toBe(true);
    expect(FERMER_SOLIDWORKS.test('Peux-tu quitter solidworks stp')).toBe(true);
    expect(FERMER_SOLIDWORKS.test('Va sur SolidWorks et fais un cube de 40')).toBe(false);
  });
});
