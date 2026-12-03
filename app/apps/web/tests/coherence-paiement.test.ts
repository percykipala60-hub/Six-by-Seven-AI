import { afterEach, describe, expect, it, vi } from 'vitest';
import { coherencePaiement, paysReseau } from '@/lib/coherence-paiement';

afterEach(() => vi.unstubAllEnvs());

describe('cohérence carte, réseau, facturation', () => {
  it('tout du même pays : accepté', () => {
    expect(
      coherencePaiement({ paysCarte: 'CD', paysReseau: 'cd', paysFacturation: 'CD' }).verdict,
    ).toBe('ok');
  });
  it('carte et facturation de pays différents : refusé', () => {
    expect(
      coherencePaiement({ paysCarte: 'US', paysReseau: 'CD', paysFacturation: 'CD' }).verdict,
    ).toBe('refuser');
  });
  it('réseau d’un autre pays : vérification renforcée', () => {
    expect(
      coherencePaiement({ paysCarte: 'CD', paysReseau: 'FR', paysFacturation: 'CD' }).verdict,
    ).toBe('verifier');
  });
  it('pays inconnus ou Tor : vérification renforcée', () => {
    expect(coherencePaiement({ paysReseau: 'T1' }).verdict).toBe('verifier');
  });
  it('en-tête de pays lu seulement derrière un relais de confiance', () => {
    const req = new Request('https://x.test', { headers: { 'cf-ipcountry': 'CD' } });
    expect(paysReseau(req)).toBeNull();
    vi.stubEnv('TRUST_PROXY', '1');
    expect(paysReseau(req)).toBe('CD');
  });
});
