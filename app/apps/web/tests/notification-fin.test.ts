import { describe, expect, it } from 'vitest';
import { contenuNotificationFin } from '@/lib/preferences';

describe('notification de fin', () => {
  it('titre de la discussion, puis la première phrase de la réponse', () => {
    const c = contenuNotificationFin(
      'Rapport sur la 5G',
      '## Fait\n\nLe **rapport** est enregistré dans resultats/rapport-5G.docx. Il compte 3 000 mots.',
    );
    expect(c.titre).toBe('Rapport sur la 5G');
    expect(c.texte).toBe('Le rapport est enregistré dans resultats/rapport-5G.docx.');
  });

  it('jamais « Six a fini son travail » ; coupe les longues réponses', () => {
    const c = contenuNotificationFin('', 'a'.repeat(300));
    expect(c.titre).toBe('Six');
    expect(c.texte.length).toBeLessThanOrEqual(110);
    expect(c.texte.endsWith('…')).toBe(true);
    expect(contenuNotificationFin('X', '```\ncode\n```').texte).toBe('Réponse prête.');
  });
});
