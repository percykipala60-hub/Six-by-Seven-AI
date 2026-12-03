import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerJetonPaiement, lireJetonPaiement } from '@/lib/lien-paiement';

afterEach(() => vi.unstubAllEnvs());

describe('lien de paiement', () => {
  it('signé, propre au compte, valable 15 minutes', () => {
    vi.stubEnv('PAIEMENT_LIEN_SECRET', 'secret-de-test-assez-long');
    const t0 = 1_000_000;
    const jeton = creerJetonPaiement('compte-1', t0);
    expect(lireJetonPaiement(jeton, t0 + 60_000)).toBe('compte-1');
    expect(lireJetonPaiement(jeton, t0 + 16 * 60_000)).toBeNull();
    const [corps] = (jeton ?? '').split('.');
    expect(lireJetonPaiement(`${corps}.faux`, t0)).toBeNull();
    expect(lireJetonPaiement('n importe quoi', t0)).toBeNull();
  });
  it('sans secret, pas de lien', () => {
    vi.stubEnv('PAIEMENT_LIEN_SECRET', '');
    vi.stubEnv('RATE_LIMIT_HASH_SECRET', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    expect(creerJetonPaiement('compte-1')).toBeNull();
  });
});
