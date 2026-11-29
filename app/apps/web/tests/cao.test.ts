import { describe, expect, it } from 'vitest';
import { DEMANDE_CAO, dimensionsConformes, extraireProgramme } from '@/lib/agent/cao';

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
  });
});
