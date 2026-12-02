import { describe, expect, it } from 'vitest';
import { intentionCao, nomObjet, pieceALaisserChoisir } from '@/lib/agent/cao';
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

  it('« invente » ou « va voir sur internet » reprend la pièce demandée juste avant', () => {
    const fil = [
      { role: 'user', content: 'Fais-moi un cube sur SolidWorks' },
      { role: 'assistant', content: 'Quelles dimensions voulez-vous pour cette pièce (en mm) ?' },
      { role: 'user', content: 'Soit invente soit va voir sur internet' },
    ];
    expect(pieceALaisserChoisir(fil, 'Soit invente soit va voir sur internet')).toBe(
      'Fais-moi un cube sur SolidWorks',
    );
    expect(pieceALaisserChoisir(fil.slice(1), 'Soit invente soit va voir sur internet')).toBeNull();
  });
});

describe('demi-sphère', () => {
  it('programme exact : quart de disque tourné, boîte 2R × R × 2R', async () => {
    const { programmeConnu, intentionCao } = await import('@/lib/agent/cao');
    expect(programmeConnu('Va modéliser une demisphère sur solidwork')?.attendu?.boite_mm).toEqual([
      100, 50, 100,
    ]);
    expect(programmeConnu('une demi-sphère de rayon 30')?.attendu?.boite_mm).toEqual([60, 30, 60]);
    expect(programmeConnu('une demi-sphère de 80 mm')?.attendu?.boite_mm).toEqual([80, 40, 80]);
    expect(programmeConnu('une sphère de 50 mm')).toBeNull();
    expect(intentionCao('Va modéliser une demisphère sur solidwork')).toBe('cotes_manquantes');
  });
});

describe('remarque sur une pièce', () => {
  it('« il suffit de dessiner un quart de cercle » reconstruit la pièce demandée juste avant', async () => {
    const { remarqueSurPiece, refusSolidWorks } = await import('@/lib/agent/cao');
    const fil = [
      { role: 'user', content: 'Va modéliser une demisphère sur solidwork' },
      { role: 'assistant', content: 'C’est fait : …' },
      { role: 'user', content: 'Ce que tu as réalisé est une sphère.' },
      {
        role: 'assistant',
        content: 'Je ne peux pas utiliser SolidWorks car je ne peux pas ouvrir SolidWorks.',
      },
      { role: 'user', content: 'Pour une démisphère, il suffit de dessiner un quart de cercle.' },
    ];
    expect(remarqueSurPiece(fil, fil[4].content)).toContain('Va modéliser une demisphère');
    expect(remarqueSurPiece(fil.slice(2), 'Bonjour')).toBeNull();
    expect(refusSolidWorks(fil[3].content)).toBe(true);
  });
});

describe('pavé', () => {
  it('« parallepipède » mal écrit : reconnu, et construit exactement', async () => {
    const { programmeConnu, concernePiece, intentionCao } = await import('@/lib/agent/cao');
    const q = 'Va faire un parallepipède rectangle L = 10mm, l = 5, h = 3';
    expect(concernePiece(q)).toBe(true);
    expect(intentionCao(q)).toBe('construire');
    expect(programmeConnu(q)?.attendu?.boite_mm).toEqual([10, 5, 3]);
    expect(programmeConnu('fais un pavé de 40 x 20 x 10')?.attendu?.boite_mm).toEqual([40, 20, 10]);
    expect(programmeConnu('un cube de 25 mm')?.attendu?.boite_mm).toEqual([25, 25, 25]);
    expect(programmeConnu('un bloc 80 x 60 x 20 avec une poche')).toBeNull();
  });
});

describe('suite de conversation sur une pièce', () => {
  it('« Un bras du drone DJI F450 » puis « Vas sur internet » reprennent l’objet', async () => {
    const { objetEnCours, estNomDObjet, pieceALaisserChoisir } = await import('@/lib/agent/cao');
    const fil = [
      { role: 'user', content: 'Fais un bras de drone S500 sur SolidWorks' },
      { role: 'assistant', content: '…' },
      { role: 'user', content: 'Un bras du drone DJI F450' },
      { role: 'assistant', content: '…' },
      { role: 'user', content: 'Vas sur internet' },
    ];
    expect(estNomDObjet('Un bras du drone DJI F450')).toBe(true);
    expect(objetEnCours([...fil.slice(0, 3), { role: 'user', content: '' }])).toBe(
      'Fais un bras du drone DJI F450',
    );
    expect(pieceALaisserChoisir(fil, 'Vas sur internet')).toBe('Fais un bras du drone DJI F450');
  });
});

describe('refus injustifié', () => {
  it('reconnaît « je n’ai pas les outils nécessaires » et laisse passer une vraie réponse', async () => {
    const { refusInjustifie } = await import('@/lib/agent/boucle');
    expect(
      refusInjustifie(
        "Je ne peux pas créer un rapport de 10 pages car je n'ai pas les outils nécessaires. Je peux seulement utiliser les documents.",
      ),
    ).toBe(true);
    expect(
      refusInjustifie('Voici le rapport sur les infections sexuellement transmissibles.'),
    ).toBe(false);
  });
});

describe('relais entre spécialistes', () => {
  it('reconnaît une demande en plusieurs étapes', async () => {
    const { demandeEnPlusieursEtapes } = await import('@/lib/routeur-regles');
    expect(
      demandeEnPlusieursEtapes(
        "Cherche les cotes d'un vérin hydraulique, modélise-le puis fais-moi un rapport",
      ),
    ).toBe(true);
    expect(demandeEnPlusieursEtapes('Fais un cube de 40 mm')).toBe(false);
    expect(demandeEnPlusieursEtapes('Rédige un rapport sur les IST')).toBe(false);
  });
});

describe('environnements', () => {
  it('un même dossier ne s’affiche qu’une fois', async () => {
    const { sansDoublons } = await import('@/lib/environnements');
    const e = (id: string, d: string, maj: number) => ({ id, nom: 'siteg7', dossiers: [d], maj });
    const l = sansDoublons([
      e('a', 'C:/Users/omen/Downloads/siteg7', 2),
      e('b', 'C:/Users/omen/Downloads/siteg7/', 1),
      e('c', 'C:/Users/omen/Downloads/CV', 0),
    ]);
    expect(l.map((x) => x.id)).toEqual(['a', 'c']);
  });
});
