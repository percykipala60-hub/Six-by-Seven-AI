import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GroupeScripts } from '@/components/ReglagesPlus';

const rendu = (garder: boolean) =>
  renderToStaticMarkup(
    createElement(GroupeScripts, {
      scripts: { garder, dossier: 'C:\\Users\\moi\\Documents\\Six\\Scripts de Six' },
      changer: () => {},
    }),
  );

describe('Réglages : scripts de Six', () => {
  it('gardés : interrupteur coché, dossier et bouton pour l’ouvrir', () => {
    const html = rendu(true);
    expect(html).toContain('Garder les scripts de Six');
    expect(html).toMatch(/id="bureau-scripts"[^>]*checked/);
    expect(html).toContain('Scripts de Six</span>');
    expect(html).toContain('Ouvrir le dossier des scripts');
  });
  it('non gardés : effacés après chaque tâche, pas de dossier', () => {
    const html = rendu(false);
    expect(html).toContain('Effacés à la fin de chaque tâche');
    expect(html).not.toContain('Ouvrir le dossier des scripts');
  });
});
