import { afterEach, describe, expect, it, vi } from 'vitest';
import { demanderMicro } from '@/lib/autorisations';

afterEach(() => vi.unstubAllGlobals());

describe('micro dans l’app de bureau', () => {
  it('le clic « Autoriser » de Six est retenu par l’app avant la demande du micro (pas de seconde carte)', async () => {
    const ordre: string[] = [];
    vi.stubGlobal('window', {
      sixBureau: {
        version: 2,
        micro: {
          autoriser: async () => {
            ordre.push('autoriser');
          },
        },
      },
    });
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => {
          ordre.push('micro');
          return { getTracks: () => [{ stop: () => {} }] };
        },
      },
    });
    expect(await demanderMicro()).toBe('oui');
    expect(ordre).toEqual(['autoriser', 'micro']);
  });

  it('dans un navigateur, seulement la demande du navigateur', async () => {
    const ordre: string[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => {
          ordre.push('micro');
          return { getTracks: () => [] };
        },
      },
    });
    expect(await demanderMicro()).toBe('oui');
    expect(ordre).toEqual(['micro']);
  });
});
