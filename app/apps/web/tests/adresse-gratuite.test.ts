import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoriserDemande, noterUsage, MESSAGE_ADRESSE } from '@/lib/credits';
import { viderUsage } from '@/lib/usage-forfait';
import { LIMITES, COMPTES_GRATUITS_PAR_ADRESSE } from '@/lib/forfaits';
import type { Appelant } from '@/lib/premium';
import { viderFauxUsage } from './faux-usage-forfait';

vi.mock('@/lib/supabase-serveur', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  lireCreditsCompte: async () => ({ solde: 0, actif: true }),
  ...(await import('./faux-usage-forfait')).fauxUsageForfait,
}));

const compte = (id: string, adresse = '41.243.0.1'): Appelant => ({
  utilisateur: { id } as Appelant['utilisateur'],
  premium: false,
  jusquA: null,
  illimite: false,
  cle: `u:${id}`,
  forfait: 'gratuit',
  adresse,
});

beforeEach(() => {
  vi.stubEnv('APPLE_ACHATS', 'oui');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  viderUsage();
  viderFauxUsage();
});
afterEach(() => vi.unstubAllEnvs());

describe('comptes gratuits d’une même adresse', () => {
  it('partagent un plafond commun de 3 comptes', async () => {
    const semaine = LIMITES.gratuit.semaine;
    // Trois comptes vident chacun leur semaine depuis la même adresse.
    for (const id of ['a', 'b', 'c']) await noterUsage(compte(id), semaine);
    const quatrieme = await autoriserDemande(compte('d'));
    expect(quatrieme).toEqual({ ok: false, message: expect.stringContaining(MESSAGE_ADRESSE) });
    expect(COMPTES_GRATUITS_PAR_ADRESSE).toBe(3);
  });
  it('une autre adresse n’est pas touchée', async () => {
    for (const id of ['a', 'b', 'c']) await noterUsage(compte(id), LIMITES.gratuit.semaine);
    expect((await autoriserDemande(compte('e', '41.243.9.9'))).ok).toBe(true);
  });
  it('un compte payant n’est pas concerné', async () => {
    for (const id of ['a', 'b', 'c']) await noterUsage(compte(id), LIMITES.gratuit.semaine);
    expect((await autoriserDemande({ ...compte('p'), forfait: 'plus' })).ok).toBe(true);
  });
});
