import { describe, expect, it } from 'vitest';
import { decouper, developperRapport, longueursVisees } from '@/lib/agent/developper-rapport';

const COURT = `# La 5G

## Introduction
La 5G succède à la 4G.

## Technologies de la 5G
### Fréquences
Bandes basses et hautes (Dupont, 2020).

## Applications
Les usages sont nombreux.

## Conclusion
La 5G change les réseaux.

## Références
Dupont, A. (2020). La 5G. Éditions X.
`;

describe('rapport développé partie par partie', () => {
  it('répartit la longueur : chapitres plus longs, références jamais réécrites', () => {
    const { sections } = decouper(COURT);
    expect(sections.map((s) => s.role)).toEqual([
      'intro',
      'chapitre',
      'chapitre',
      'conclusion',
      'refs',
    ]);
    const v = longueursVisees(sections, 1500);
    expect(v[4]).toBe(0);
    expect(v[1]).toBeGreaterThan(v[0]);
  });

  it('chaque partie trop courte est réécrite à part, avec le plan et les références', async () => {
    const recus: string[] = [];
    const md = await developperRapport(COURT, 1500, async (_s, texte) => {
      recus.push(texte);
      const titre = /Partie à développer[^\n]*\n## (.+)/.exec(texte)?.[1] ?? '?';
      return `## ${titre}\n${'Un paragraphe argumenté et développé. '.repeat(60)}\n## Partie en trop\nà ignorer`;
    });
    expect(recus).toHaveLength(4); // introduction, deux chapitres, conclusion
    expect(recus[1]).toContain('- Technologies de la 5G\n   - Fréquences');
    expect(recus[1]).toContain('Dupont, A. (2020)');
    expect(md).toContain('## Références\nDupont, A. (2020)');
    expect(md).not.toContain('Partie en trop');
    expect(md.split(/\s+/).length).toBeGreaterThan(1000);
  });

  it('une réécriture ratée garde la partie d’origine', async () => {
    const md = await developperRapport(COURT, 1500, async () => 'Désolé, je ne peux pas.');
    expect(md).toContain('La 5G succède à la 4G.');
    expect(md).toContain('## Technologies de la 5G');
  });
});
