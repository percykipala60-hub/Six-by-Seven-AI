import { describe, expect, it } from 'vitest';
import { extraireArtefacts } from '@/lib/artefacts';
import { fermerFichierCoupe } from '@/lib/providers';

describe('fermerFichierCoupe', () => {
  it('laisse intacte une réponse dont les fichiers sont complets', () => {
    const r = 'Voici le site.\n\n```html filename="site.html"\n<h1>Café</h1>\n```';
    expect(fermerFichierCoupe(r)).toBe(r);
    expect(fermerFichierCoupe('Bonjour')).toBe('Bonjour');
  });

  it('ferme un fichier coupé, qui devient un artefact, et prévient la personne', () => {
    const r = fermerFichierCoupe(
      'Voici le site.\n\n```html filename="site.html"\n<h1>Café</h1>\n<p>Ouvert de',
    );
    const { artefacts, texte } = extraireArtefacts(r);
    expect(artefacts).toHaveLength(1);
    expect(artefacts[0].nom).toBe('site.html');
    expect(texte).toContain('Le fichier est incomplet');
  });
});
