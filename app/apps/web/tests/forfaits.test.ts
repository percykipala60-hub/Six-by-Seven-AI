import { afterEach, describe, expect, it } from 'vitest';
import {
  FORFAITS,
  LIMITES,
  SESSION_MS,
  coutDemande,
  economieAnnuelle,
  prixAnnuel,
  prixForfait,
  semaineEnCours,
} from '@/lib/forfaits';
import { consommer, etatUsage, limiteAtteinte, viderUsage } from '@/lib/usage-forfait';
import { emailRecu, numeroRecu, recuPdf } from '@/lib/recu';
import type { Paiement } from '@/lib/supabase-serveur';

afterEach(() => viderUsage());

describe('forfaits', () => {
  it('prix : lancement puis prix normal, annuel moins cher', () => {
    const pro = FORFAITS[1];
    expect(prixForfait(pro, 'mois', true)).toBe(14.99);
    expect(prixForfait(pro, 'an', true)).toBe(11.99);
    expect(prixForfait(FORFAITS[2], 'an', true)).toBe(38.24);
    expect(prixForfait(FORFAITS[3], 'an', true)).toBe(76.49);
    expect(prixForfait(pro, 'mois', false)).toBe(14.99);
    expect(prixForfait(pro, 'an', false)).toBe(11.99);
    expect(economieAnnuelle(pro, false)).toBe(20);
    expect(prixAnnuel(pro, false)).toBe(143.88);
  });

  it('coût réel : moteur local gratuit, petit moteur peu cher, grand moteur cher', () => {
    expect(coutDemande('qwen3.5:9b', 5000, 1000)).toBe(0);
    expect(coutDemande('claude-haiku-4-5', 2000, 500)).toBeCloseTo(4.5);
    expect(coutDemande('claude-opus-4-6', 2000, 500)).toBeCloseTo(22.5);
  });

  it('Plus offre au moins 4 fois l’usage gratuit par session', () => {
    expect(LIMITES.plus.session / LIMITES.gratuit.session).toBeGreaterThanOrEqual(4);
    expect(LIMITES.ultra.semaine).toBeGreaterThan(LIMITES.plus.semaine * 3);
  });

  it('semaine : fin dans le futur, au plus 7 jours', () => {
    const t = Date.UTC(2026, 11, 3, 12);
    const { fin } = semaineEnCours(5 * 3_600_000, t);
    expect(fin).toBeGreaterThan(t);
    expect(fin - t).toBeLessThanOrEqual(7 * 86_400_000);
  });
});

describe('limites de session et de semaine', () => {
  it('bloque une fois la session pleine, puis la renouvelle 5 h après le premier message', async () => {
    const t = Date.UTC(2026, 11, 3, 10);
    expect(await limiteAtteinte('u:a', 'gratuit', t)).toBeNull();
    await consommer('u:a', LIMITES.gratuit.session, t);
    expect(await limiteAtteinte('u:a', 'gratuit', t + 60_000)).toMatch(/limite de cette session/);
    expect(await limiteAtteinte('u:a', 'plus', t + 60_000)).toBeNull();
    expect(await limiteAtteinte('u:a', 'gratuit', t + SESSION_MS + 1)).toBeNull();
    const e = await etatUsage('u:a', 'gratuit', false, t + 60_000);
    expect(e.session.part).toBe(100);
    expect(e.session.fin).toBe(t + SESSION_MS);
    expect(e.semaine.part).toBe(
      Math.round((100 * LIMITES.gratuit.session) / LIMITES.gratuit.semaine),
    );
  });

  it('bloque une fois la semaine pleine', async () => {
    const t = Date.UTC(2026, 11, 3, 10);
    for (let i = 0; i < 3; i++) await consommer('u:b', 84, t + i * SESSION_MS);
    expect(await limiteAtteinte('u:b', 'gratuit', t + 3 * SESSION_MS)).toMatch(
      /limite de la semaine/,
    );
  });
});

describe('reçu', () => {
  const p: Paiement = {
    reference: 'apple:2000000123456789',
    user_id: 'u1',
    offre: 'plus-mois',
    jours: 31,
    montant: 12,
    devise: 'USD',
    canal: 'apple',
    operateur: 'Production',
    statut: 'REUSSI',
    cree: '2026-12-03T10:00:00Z',
  };
  it('numéro, e-mail et PDF', () => {
    expect(numeroRecu(p)).toBe('SIX-2026-23456789');
    const m = emailRecu(p, 'Ana');
    expect(m.objet).toContain('SIX-2026-23456789');
    expect(m.html).toContain('Six Plus');
    const pdf = recuPdf(p, 'a@exemple.com');
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-');
  });
});

describe('crédits d’utilisation', () => {
  it('packs sans durée, reconnus comme offres', async () => {
    const { offre, packsCredits, estCredits, forfaitDeLOffre } = await import('@/lib/premium');
    expect(packsCredits().map((o) => o.montant)).toEqual([30, 50, 100]);
    expect(offre('credits-50')).toMatchObject({ jours: 0, montant: 50, devise: 'USD' });
    // « Autre » : montant libre, entier, à partir de 5 $, sans plafond voulu.
    expect(offre('credits-900')).toMatchObject({ jours: 0, montant: 900 });
    expect(offre('credits-5')).toMatchObject({ montant: 5 });
    for (const refuse of [
      'credits-4',
      'credits-1',
      'credits-0',
      'credits-07',
      'credits-5.5',
      'credits--5',
    ])
      expect(offre(refuse)).toBeNull();
    expect(estCredits('credits-25')).toBe(true);
    expect(estCredits('plus-mois')).toBe(false);
    expect(forfaitDeLOffre('ultra-an')).toBe('ultra');
    expect(forfaitDeLOffre('ultraplus-mois')).toBe('ultraplus');
  });
  it('prix sur le solde : coût réel majoré, une question Mercure coûte un peu plus d’un centime', async () => {
    const { prixCredits } = await import('@/lib/credits');
    const question = prixCredits(coutDemande('claude-haiku', 2000, 500));
    expect(question).toBeGreaterThan(0);
    expect(question).toBeLessThan(15);
  });
  it('reçu des crédits : libellé et PDF sans période', () => {
    const p: Paiement = {
      reference: 'apple:2000000999999999',
      user_id: 'u1',
      offre: 'credits-10',
      jours: 0,
      montant: 10,
      devise: 'USD',
      canal: 'apple',
      operateur: 'Production',
      statut: 'REUSSI',
      cree: '2026-12-03T10:00:00Z',
    };
    expect(emailRecu(p, '').html).toContain('crédits d’utilisation (10 $)');
    expect(Buffer.from(recuPdf(p, 'a@exemple.com').slice(0, 5)).toString()).toBe('%PDF-');
  });
});

describe('promesses des forfaits', () => {
  it('les limites réelles donnent toujours un peu plus que ce qui est annoncé', async () => {
    const { LIMITES, PROMESSES } = await import('@/lib/forfaits');
    const g = LIMITES.gratuit;
    const marge = 1.02;
    expect(LIMITES.plus.session).toBeGreaterThanOrEqual(g.session * PROMESSES.plusSession * marge);
    expect(LIMITES.plus.semaine).toBeGreaterThanOrEqual(g.semaine * PROMESSES.plusSemaine * marge);
    expect(LIMITES.ultra.semaine).toBeGreaterThanOrEqual(
      LIMITES.plus.semaine * PROMESSES.ultraSurPlus * marge,
    );
    expect(LIMITES.ultra.semaine).toBeGreaterThanOrEqual(
      g.semaine * PROMESSES.ultraSemaine * marge,
    );
    expect(LIMITES.ultra.session).toBeGreaterThanOrEqual(
      LIMITES.plus.session * PROMESSES.ultraSurPlus * marge,
    );
    expect(LIMITES.ultraplus.semaine).toBeGreaterThanOrEqual(
      LIMITES.ultra.semaine * PROMESSES.ultraplusSurUltra * marge,
    );
    expect(LIMITES.ultraplus.semaine).toBeGreaterThanOrEqual(
      g.semaine * PROMESSES.ultraplusSemaine * marge,
    );
    // Ultra+ : pas de limite de 5 heures (la session vaut toute la semaine).
    expect(LIMITES.ultraplus.session).toBe(LIMITES.ultraplus.semaine);
  });

  it('proportionnel au prix : Ultra ne donne pas plus que son prix ne le permet par rapport à Plus', () => {
    const rapportPrix = FORFAITS[2].prix.mois / FORFAITS[1].prix.mois;
    expect(LIMITES.ultra.semaine / LIMITES.plus.semaine).toBeLessThanOrEqual(rapportPrix);
    expect(LIMITES.ultra.session / LIMITES.plus.session).toBeLessThanOrEqual(rapportPrix);
    expect(LIMITES.ultra.session).toBeLessThan(LIMITES.ultra.semaine);
  });
});

describe('coût prudent', () => {
  it('un modèle inconnu est compté au tarif le plus cher', () => {
    expect(coutDemande('modele-inconnu', 2000, 500)).toBeCloseTo(45);
    expect(coutDemande('claude-fable-5-1', 2000, 500)).toBeCloseTo(45);
    // Les autres au vrai prix d'Anthropic (les limites sont en dollars réels).
    expect(coutDemande('claude-opus-5-5', 2000, 500)).toBeCloseTo(18);
    expect(coutDemande('claude-sonnet-5-5', 2000, 500)).toBeCloseTo(9);
    expect(coutDemande('claude-haiku-5-5', 2000, 500)).toBeCloseTo(0.45);
    // Haiku 5.5 au-delà de 100 000 jetons d'entrée : 0,50 / 2,50 $.
    expect(coutDemande('claude-haiku-5-5', 2000, 500, 150_000)).toBeCloseTo(2.25);
    expect(coutDemande('claude-haiku-4-5-20251001', 2000, 500)).toBeCloseTo(4.5);
  });
});

describe('rentabilité dans le pire cas', () => {
  it('chaque abonné nous laisse au moins le profit minimum, à tous les prix, même par Apple avec TVA', async () => {
    const { FORFAITS, PROFIT_MINIMUM, profitPireCas } = await import('@/lib/forfaits');
    for (const f of FORFAITS.filter((x) => x.id !== 'gratuit')) {
      for (const periode of ['mois', 'an'] as const) {
        const reduit = f.lancement?.[periode];
        const prix = [f.prix[periode], ...(reduit ? [reduit] : [])];
        for (const p of prix)
          expect(
            profitPireCas(f.id, p, periode),
            `${f.id} ${periode} ${p} $`,
          ).toBeGreaterThanOrEqual(PROFIT_MINIMUM);
      }
    }
  });
  it('crédits : ce qu’Apple nous reverse couvre le coût réel avec une marge', async () => {
    const { MARGE_CREDITS, PIRE_CAS } = await import('@/lib/forfaits');
    const net = (1 / (1 + PIRE_CAS.tva)) * (1 - PIRE_CAS.commission);
    expect(net - 1 / MARGE_CREDITS).toBeGreaterThan(0.1);
  });
});

describe('cache compté à son vrai prix', () => {
  it('le contexte relu coûte 10 fois moins à l’utilisateur, l’écriture du cache est comptée au prix fort', async () => {
    const { mesurerJetons, surCoutDemande, compterJetons } = await import('@/lib/jetons-serveur');
    const vus: number[] = [];
    mesurerJetons(() => {
      surCoutDemande((entree) => vus.push(entree));
      compterJetons(10_000, 500, 1000 + 9000 * 0.1);
      compterJetons(2000, 500, 2000 * 2);
      compterJetons(2000, 500);
    });
    expect(vus).toEqual([1900, 4000, 2000]);
  });
});

describe('offre de lancement', () => {
  it('une semaine seulement, à partir du début ou avant la fin', async () => {
    const { vi } = await import('vitest');
    const { lancementOuvert } = await import('@/lib/premium');
    const debut = Date.UTC(2027, 0, 10);
    vi.stubEnv('OFFRE_LANCEMENT_DEBUT', new Date(debut).toISOString());
    expect(lancementOuvert(debut - 1)).toBe(false);
    expect(lancementOuvert(debut + 6 * 86_400_000)).toBe(true);
    expect(lancementOuvert(debut + 7 * 86_400_000)).toBe(false);
    vi.stubEnv('OFFRE_LANCEMENT_DEBUT', '');
    vi.stubEnv('OFFRE_LANCEMENT_FIN', new Date(debut).toISOString());
    expect(lancementOuvert(debut - 8 * 86_400_000)).toBe(false);
    expect(lancementOuvert(debut - 86_400_000)).toBe(true);
    vi.unstubAllEnvs();
  });
});
