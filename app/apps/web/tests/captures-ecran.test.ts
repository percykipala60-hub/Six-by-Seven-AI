import { describe, expect, it } from 'vitest';
import { CONSIGNE_CAPTURE, allegerCaptures, separerCapture } from '@/lib/agent/captures';
import { lienSeul } from '@/components/TexteMis';
import type { MessageAgent } from '@/lib/agent/types';

const IMG = 'data:image/jpeg;base64,QUJD';

describe("captures d'écran de l'outil ordinateur", () => {
  it("sépare l'image (pour l'IA) et la vignette (pour la conversation) du texte", () => {
    const r = separerCapture(JSON.stringify({ fait: 'clic', image: IMG, apercu: IMG }));
    expect(r.image).toEqual({ type: 'image/jpeg', data: 'QUJD' });
    expect(r.apercu).toBe(IMG);
    expect(r.texte).not.toContain('QUJD');
    expect(JSON.parse(r.texte)).toMatchObject({ fait: 'clic' });
  });

  it('laisse un résultat sans capture intact', () => {
    expect(separerCapture('Action non accomplie : refus')).toEqual({
      texte: 'Action non accomplie : refus',
    });
    expect(separerCapture('{"image":"https://ailleurs/x.png"}').image).toBeUndefined();
  });

  it("ne garde que les deux dernières captures dans la discussion envoyée à l'IA", () => {
    const capture = (): MessageAgent => ({
      role: 'user',
      content: CONSIGNE_CAPTURE,
      images: [{ type: 'image/jpeg', data: 'QUJD' }],
    });
    const messages = [capture(), capture(), capture()];
    allegerCaptures(messages);
    expect(messages.map((m) => (m.role === 'user' ? (m.images?.length ?? 0) : -1))).toEqual([
      0, 1, 1,
    ]);
  });
});

describe('carte « Ouvrir » des liens', () => {
  it('reconnaît un lien seul sur sa ligne', () => {
    expect(lienSeul('[Gmail](https://mail.google.com)')).toEqual({
      url: 'https://mail.google.com',
      titre: 'Gmail',
    });
    expect(lienSeul('  https://six.example/page  ')).toEqual({ url: 'https://six.example/page' });
  });

  it('laisse les liens dans une phrase, les citations et les autres adresses', () => {
    expect(lienSeul('Allez sur https://a.com pour voir')).toBeNull();
    expect(lienSeul('[3](https://a.com)')).toBeNull();
    expect(lienSeul('javascript:alert(1)')).toBeNull();
    expect(lienSeul('[x](ftp://a.com)')).toBeNull();
  });
});

describe('affichage', () => {
  it('montre la vignette de la capture dans la ligne des actions sur l’ordinateur', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { ActionsAgent } = await import('@/components/ActionsAgent');
    const html = renderToStaticMarkup(
      createElement(ActionsAgent, {
        actions: [{ genre: 'ordinateur', texte: 'Six travaille dans « Bloc-notes »', apercu: IMG }],
      }),
    );
    expect(html).toContain('six-vignette');
    expect(html).toContain(`src="${IMG}"`);
  });

  it('met un lien seul en carte avec un bouton Ouvrir', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { TexteMis } = await import('@/components/TexteMis');
    const html = renderToStaticMarkup(
      createElement(TexteMis, {
        texte: 'Connectez-vous ici :\n\n[Gmail](https://mail.google.com)',
      }),
    );
    expect(html).toContain('six-carte-lien');
    expect(html).toContain('>Ouvrir</a>');
    expect(html).toContain('href="https://mail.google.com"');
  });
});
