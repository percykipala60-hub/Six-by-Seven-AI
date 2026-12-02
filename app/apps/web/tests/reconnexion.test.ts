import { describe, expect, it } from 'vitest';
import { ESSAIS_MAX, fetchAvecReprises } from '@/lib/reconnexion';

const sansAttente = async () => {};

describe('reconnexion', () => {
  it('refait la demande après des coupures, puis la valide', async () => {
    let n = 0;
    const appeler = (async () => {
      n++;
      if (n < 4) throw new TypeError('Failed to fetch');
      return new Response('ok');
    }) as unknown as typeof fetch;
    const reprises: number[] = [];
    const r = await fetchAvecReprises('/x', {}, (e) => reprises.push(e), appeler, sansAttente);
    expect(await r.text()).toBe('ok');
    expect(n).toBe(4);
    expect(reprises).toEqual([2, 3, 4]);
  });

  it('abandonne après 10 tentatives, avec un message clair', async () => {
    let n = 0;
    const appeler = (async () => {
      n++;
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(fetchAvecReprises('/x', {}, undefined, appeler, sansAttente)).rejects.toThrow(
      '10 tentatives',
    );
    expect(n).toBe(ESSAIS_MAX);
  });

  it('reprend sur une réponse passagère (503), pas sur une vraie erreur (400)', async () => {
    const statuts = [503, 502, 200];
    const appeler = (async () =>
      new Response('', { status: statuts.shift() ?? 200 })) as unknown as typeof fetch;
    expect((await fetchAvecReprises('/x', {}, undefined, appeler, sansAttente)).status).toBe(200);
    let n = 0;
    const refus = (async () => {
      n++;
      return new Response('', { status: 400 });
    }) as unknown as typeof fetch;
    expect((await fetchAvecReprises('/x', {}, undefined, refus, sansAttente)).status).toBe(400);
    expect(n).toBe(1);
  });

  it('ne reprend jamais une demande arrêtée par la personne', async () => {
    const c = new AbortController();
    let n = 0;
    const appeler = (async () => {
      n++;
      c.abort();
      throw new DOMException('Aborted', 'AbortError');
    }) as unknown as typeof fetch;
    await expect(
      fetchAvecReprises('/x', { signal: c.signal }, undefined, appeler, sansAttente),
    ).rejects.toThrow();
    expect(n).toBe(1);
  });
});
