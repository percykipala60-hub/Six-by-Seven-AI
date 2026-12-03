import { describe, expect, it } from 'vitest';
import {
  demandeRapportComplet,
  normaliserRapport,
  sansRepetitions,
  structurer,
  titreDepuisDemande,
} from '@/lib/agent/documents';
import { controlerRapport, longueurVoulue } from '@/lib/agent/qualite-rapport';

// Ce que Six avait produit le 03/12 pour « fais un rapport sur la 5G » (abrégé) : titres en gras, « Développement »,
// une partie par article, « Prochaine étape : » à la fin, moins d'une page.
const MAUVAIS = `**Rapport sur la 5G**
**Introduction**
### Contexte
La 5G représente la dernière étape de l'évolution des réseaux mobiles.

### Problématique
La 5G doit-elle être déployée massivement ?

**Développement**
### Analyse du problème
Vasilyev, Levichev et Acosta (2020) montrent que les modèles de diffusion sont essentiels.

### Résultats
Les signaux 5G doivent être modélisés.

**Conclusion**
### Perspectives
La 5G ouvre la voie à de nouvelles applications.

**Références**
Vasilyev, S. A., Levichev, I. G., & Acosta, D. P. (2020). Network asymmetries and pricing in 5G telecommunications. ICUMT.

Prochaine étape :`;

describe('un vrai rapport, pas une fiche', () => {
  it('les lignes en gras deviennent de vrais titres ; « Développement » et le bavardage disparaissent', () => {
    const md = normaliserRapport(MAUVAIS, 'fais un rapport sur la 5G');
    expect(md).toMatch(/^# Rapport sur la 5G\n/);
    expect(md).toContain('## Introduction\n### Contexte');
    expect(md).toContain('## Analyse du problème'); // chapitre, plus sous « Développement »
    expect(md).toContain('## Résultats');
    expect(md).toContain('## Conclusion\n### Perspectives');
    expect(md).toContain('## Références');
    expect(md).not.toMatch(/Développement|Prochaine étape|\*\*/);
    const s = structurer(md, 'x.md', true);
    expect(s.titre).toBe('Rapport sur la 5G');
    expect(s.blocs.filter((b) => b.type === 'titre').map((b) => b.texte)).toContain(
      '1. Analyse du problème',
    );
  });

  it('le titre vient de la demande, jamais la phrase telle quelle', () => {
    expect(titreDepuisDemande('fais un rapport sur la 5G')).toBe('Rapport sur la 5G');
    expect(titreDepuisDemande('rédige-moi un exposé sur le paludisme stp')).toBe(
      'Exposé sur le paludisme',
    );
    expect(structurer('## Introduction\nTexte', 'fais un rapport sur la 5G.docx').titre).toBe(
      'Rapport sur la 5G',
    );
    // Un rapport qui a déjà son titre le garde.
    expect(normaliserRapport('# La 5G\n\n## Introduction\nTexte', 'fais un rapport')).toMatch(
      /^# La 5G\n/,
    );
  });

  it('le rapport complet n’est qu’un cas : une introduction, un résumé, un devis gardent leur forme', () => {
    expect(demandeRapportComplet('fais un rapport sur la 5G')).toBe(true);
    expect(demandeRapportComplet('rédige mon mémoire sur le paludisme')).toBe(true);
    expect(demandeRapportComplet("fais l'introduction de mon rapport sur la 5G")).toBe(false);
    expect(demandeRapportComplet('juste la conclusion du rapport')).toBe(false);
    expect(demandeRapportComplet('fais un résumé du rapport de stage')).toBe(false);
    expect(demandeRapportComplet('fais un devis pour 3 ordinateurs')).toBe(false);
    expect(longueurVoulue('fais un rapport sur la 5G')).toBe(3000);
    expect(longueurVoulue('fais un mini rapport sur la 5G')).toBe(700);
    expect(longueurVoulue('rapport de 4 pages')).toBe(1800);
    const intro = controlerRapport(
      '# X\n\n## Introduction\nCourt.\n\n## Partie\nTexte.\n\n## Conclusion\nFin.',
      "fais l'introduction de mon rapport",
    );
    expect(intro.some((p) => p.texte.startsWith('Trop court'))).toBe(false);
  });

  it('un paragraphe recopié n’apparaît qu’une fois', () => {
    const p = 'La 5G améliore les télécommunications mobiles et permet des appels plus clairs.';
    expect(sansRepetitions(`${p}\n\n${p}\n\n${p}\n\nAutre chose.`)).toBe(`${p}\n\nAutre chose.`);
  });

  it('trop court : le contrôle qualité le refuse, selon la longueur demandée', () => {
    const md = normaliserRapport(MAUVAIS, 'fais un rapport sur la 5G');
    const pb = controlerRapport(md, 'fais un rapport sur la 5G');
    expect(pb.find((p) => p.texte.startsWith('Trop court'))?.grave).toBe(true);
    const cinq = controlerRapport(md, 'fais un rapport de 5 pages sur la 5G');
    expect(cinq.find((p) => p.texte.startsWith('Trop court'))?.texte).toContain('pour 5 pages');
  });
});
