import { describe, expect, it, vi } from 'vitest';
import { contenuNotificationFin, notifierFinReponse } from '@/lib/preferences';

describe('notification de fin', () => {
  it('prévient sur le bureau quand Six est visible derrière une autre fenêtre', () => {
    const afficher = vi.fn();
    const NotificationEssai = Object.assign(
      function (...args: unknown[]) {
        afficher(...args);
      },
      { permission: 'granted' },
    );
    const hasFocus = vi.fn(() => false);
    vi.stubGlobal('Notification', NotificationEssai);
    vi.stubGlobal('document', { hidden: false, hasFocus });
    vi.stubGlobal('window', { sixBureau: { app: 'windows' } });
    vi.stubGlobal('localStorage', { getItem: () => null });
    try {
      notifierFinReponse('La réponse est prête.', 'Discussion');
      expect(afficher).toHaveBeenCalledOnce();
      hasFocus.mockReturnValue(true);
      notifierFinReponse('Une autre réponse est prête.', 'Discussion');
      expect(afficher).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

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
