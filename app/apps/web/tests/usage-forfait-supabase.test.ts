import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_MS, SEMAINE_MS } from '@/lib/forfaits';
import { viderFauxUsage } from './faux-usage-forfait';

vi.mock('@/lib/supabase-serveur', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...(await import('./faux-usage-forfait')).fauxUsageForfait,
}));

beforeEach(() => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  viderFauxUsage();
});
afterEach(() => vi.unstubAllEnvs());

describe('compteurs du forfait dans Supabase', () => {
  it('survivent au serveur (rien en mémoire) : session de 5 h, puis semaine', async () => {
    const { consommer, compteursForfait, viderUsage } = await import('@/lib/usage-forfait');
    const t0 = 1_800_000_000_000;
    await consommer('u:a', 100, t0);
    await consommer('u:a', 50, t0 + 60_000);
    viderUsage(); // « redémarrage » du serveur : la mémoire est vide, Supabase garde tout
    let c = await compteursForfait('u:a', 'plus', t0 + 120_000);
    expect(c?.session).toBe(150);
    expect(c?.semaine).toBe(150);
    expect(c?.finSession).toBe(t0 + SESSION_MS);
    // 5 h plus tard : nouvelle session, la semaine continue (si elle n'a pas changé entre-temps).
    await consommer('u:a', 10, t0 + SESSION_MS + 1);
    c = await compteursForfait('u:a', 'plus', t0 + SESSION_MS + 2);
    expect(c?.session).toBe(10);
    // Une semaine plus tard : tout repart de zéro.
    c = await compteursForfait('u:a', 'plus', t0 + SEMAINE_MS + SESSION_MS * 2);
    expect(c?.semaine).toBe(0);
    expect(c?.session).toBe(0);
    // Un autre compte n'est pas touché.
    expect((await compteursForfait('u:b', 'plus', t0))?.session).toBe(0);
  });
});
