import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  estAppWindows,
  estBureau,
  estElectron,
  navigateurIntegre,
  plateforme,
} from '@/lib/plateforme';

afterEach(() => vi.unstubAllGlobals());

describe('plateforme', () => {
  it('navigateur ordinaire : ni app d’ordinateur, ni navigateur intégré', async () => {
    vi.stubGlobal('window', {});
    expect(estBureau()).toBe(false);
    expect(estElectron()).toBe(false);
    expect(estAppWindows()).toBe(false);
    expect(navigateurIntegre()).toBe(false);
    expect(await plateforme()).toBe('web');
  });

  it('app Electron : app d’ordinateur avec navigateur intégré', async () => {
    vi.stubGlobal('window', { sixBureau: { version: 2, navigateur: {} } });
    expect(estBureau()).toBe(true);
    expect(estElectron()).toBe(true);
    expect(estAppWindows()).toBe(false);
    expect(navigateurIntegre()).toBe(true);
    expect(await plateforme()).toBe('bureau');
  });

  it('Six pour Windows : app d’ordinateur jumelle (environnements), sans navigateur intégré pour l’instant', async () => {
    vi.stubGlobal('window', { sixBureau: { app: 'windows', version: 2, terminal: {} } });
    expect(estBureau()).toBe(true);
    expect(estElectron()).toBe(false);
    expect(estAppWindows()).toBe(true);
    expect(navigateurIntegre()).toBe(false);
    expect(await plateforme()).toBe('bureau');
  });
});
