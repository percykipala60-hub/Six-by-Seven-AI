import { afterEach, describe, expect, it, vi } from 'vitest';
import { estAppWindows, estBureau, plateforme } from '@/lib/plateforme';

afterEach(() => vi.unstubAllGlobals());

describe('plateforme', () => {
  it('navigateur ordinaire : ni bureau ni Windows', async () => {
    vi.stubGlobal('window', {});
    expect(estBureau()).toBe(false);
    expect(estAppWindows()).toBe(false);
    expect(await plateforme()).toBe('web');
  });

  it('app Electron : bureau complet', async () => {
    vi.stubGlobal('window', { sixBureau: { version: 2, navigateur: {} } });
    expect(estBureau()).toBe(true);
    expect(estAppWindows()).toBe(false);
    expect(await plateforme()).toBe('bureau');
  });

  it('Six pour Windows : app d’ordinateur, sans les fonctions de l’app Electron', async () => {
    vi.stubGlobal('window', { sixBureau: { app: 'windows', version: 0, connexion: {} } });
    expect(estBureau()).toBe(false);
    expect(estAppWindows()).toBe(true);
    expect(await plateforme()).toBe('bureau');
  });
});
