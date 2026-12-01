import { describe, expect, it } from 'vitest';
import { intentionCao, nomObjet } from '@/lib/agent/cao';
import { classer } from '@/lib/routeur-regles';
import { parleDeSesDocuments } from '@/lib/agent/boucle';

describe('réflexes de Six', () => {
  it('garde seulement le nom de l’objet pour la recherche', () => {
    expect(nomObjet('Fais-moi un vérin hydraulique sur SolidWorks en arrière-plan')).toBe(
      'vérin hydraulique',
    );
    expect(nomObjet('peux-tu créer une bouteille dans SolidWorks stp')).toBe('bouteille');
  });

  it('un objet inconnu sans cotes : il s’informe (plan à valider) au lieu de demander des cotes', () => {
    expect(intentionCao('Fais-moi un vérin hydraulique sur SolidWorks en arrière-plan')).toBe(
      'hors_portee',
    );
    expect(intentionCao('fais une bouteille sur SolidWorks')).toBe('hors_portee');
    expect(intentionCao('fais un cube sur SolidWorks')).toBe('cotes_manquantes');
  });

  it('arrière-plan d’abord ; premier plan seulement pour un geste à l’écran ou s’il est demandé', () => {
    expect(classer('ouvre Word')).toBe('arriere_plan');
    expect(classer('ouvre Word et clique sur Fichier')).toBe('ordinateur');
    expect(classer('ouvre Word au premier plan')).toBe('ordinateur');
  });

  it('ne regarde ses documents que s’il en parle', () => {
    expect(parleDeSesDocuments('reprends mon ancien rapport')).toBe(true);
    expect(parleDeSesDocuments('fais un vérin hydraulique')).toBe(false);
  });
});
