import { afterEach, describe, expect, it, vi } from 'vitest';
import { dateConnexion, trierAppareils, type Appareil } from '@/lib/appareils';

const deconnecter = vi.fn(async () => true);
const retirerOrdinateur = vi.fn(async () => {});
const courriels: { objet: string; html: string }[] = [];
vi.mock('@/lib/emails-auth', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  envoyerParResend: async (_cle: string, _a: string, objet: string, html: string) => {
    courriels.push({ objet, html });
    return true;
  },
}));
vi.mock('@/lib/supabase-serveur', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  adminDisponible: () => true,
  utilisateurDeRequete: async (req: Request) =>
    ['Bearer test-token', 'Bearer jeton-qr'].includes(req.headers.get('authorization') ?? '')
      ? { id: 'moi', email: 'moi@exemple.test', prenom: '', nom: '' }
      : null,
  compteAMotDePasse: async () => true,
  verifierMotDePasse: async (_e: string, m: string) => m === 'bon-mot-de-passe',
  supprimerOrdinateur: (...args: unknown[]) => retirerOrdinateur(...(args as [])),
  presenceOrdinateurs: async () => new Map([['principal1', '2026-11-29T08:00:00Z']]),
  // Deux appareils : « principal1 » (Google, session s1) et « qr000001 » (code QR, session s2).
  listerAppareils: async () => [
    {
      appareil: 'principal1',
      nom: 'PC',
      methode: 'Google',
      cree_le: '',
      derniere_connexion: '2026-11-26T09:00:00Z',
      connecte: true,
    },
    {
      appareil: 'qr000001',
      nom: 'Téléphone',
      methode: 'Code QR',
      cree_le: '',
      derniere_connexion: '2026-11-26T10:00:00Z',
      connecte: true,
    },
  ],
  sessionsDesAppareils: async () =>
    new Map([
      ['principal1', 's1'],
      ['qr000001', 's2'],
    ]),
  sessionDuJeton: (jeton: string) =>
    jeton === 'test-token' ? 's1' : jeton === 'jeton-qr' ? 's2' : null,
  deconnecterAppareil: (...args: unknown[]) => deconnecter(...(args as [])),
}));

afterEach(() => {
  deconnecter.mockClear();
  retirerOrdinateur.mockClear();
});
process.env.RESEND_API_KEY = 'test';

const appareil = (id: string, jour: string, connecte = true): Appareil => ({
  appareil: id,
  nom: id,
  methode: 'Google',
  cree_le: `2026-11-${jour}T10:00:00Z`,
  derniere_connexion: `2026-11-${jour}T10:00:00Z`,
  connecte,
});

describe('appareils connectés', () => {
  it('cet appareil d’abord, puis les plus récents ; les sessions fermées disparaissent', () => {
    const liste = [
      appareil('ancien', '20'),
      appareil('ferme', '24', false),
      appareil('ici', '21'),
      appareil('recent', '25'),
    ];
    expect(trierAppareils(liste, 'ici').map((a) => a.appareil)).toEqual([
      'ici',
      'recent',
      'ancien',
    ]);
  });

  it('montre la date de la dernière connexion simplement', () => {
    const maintenant = new Date(2026, 10, 25, 18, 0);
    expect(dateConnexion(new Date(2026, 10, 25, 14, 5).toISOString(), maintenant)).toBe(
      'Aujourd’hui, 14:05',
    );
    expect(dateConnexion(new Date(2026, 10, 24, 9, 12).toISOString(), maintenant)).toBe(
      'Hier, 09:12',
    );
    expect(dateConnexion(new Date(2026, 10, 23, 16, 11).toISOString(), maintenant)).toMatch(
      /^23 nov\.?, 16:11$/,
    );
    expect(dateConnexion('pas une date', maintenant)).toBe('');
  });
});

describe('route des appareils', () => {
  const appel = async (
    methode: 'GET' | 'POST' | 'DELETE',
    requete = '',
    jeton = 'test-token',
    corps?: Record<string, unknown>,
  ) => {
    const route = await import('@/app/api/compte/appareils/route');
    const req = new Request(`http://localhost/api/compte/appareils${requete}`, {
      method: methode,
      headers: {
        origin: 'http://localhost',
        'content-type': 'application/json',
        ...(jeton ? { authorization: `Bearer ${jeton}` } : {}),
      },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    return methode === 'DELETE' ? route.DELETE() : route[methode](req);
  };
  const dernierCode = () =>
    /letter-spacing:8px[^>]*>(\d{6})</.exec(courriels.at(-1)?.html ?? '')?.[1] ?? '';

  // Premier test : charge la route à froid (lente quand la machine est occupée), d'où le délai plus long.
  it('demande d’être connecté', { timeout: 20_000 }, async () => {
    expect((await appel('GET', '', '')).status).toBe(401);
    expect(
      (await appel('POST', '?appareil=principal1', '', { action: 'code', cible: 'qr000001' }))
        .status,
    ).toBe(401);
  });

  it('tous les appareils sont égaux : chacun peut retirer les autres, pas lui-même', async () => {
    const r = await appel('GET', '?appareil=qr000001', 'jeton-qr');
    expect(r.status).toBe(200);
    const d = (await r.json()) as {
      appareils: { appareil: string; retirable: boolean; vu: string }[];
    };
    expect(d.appareils.find((a) => a.appareil === 'principal1')).toMatchObject({
      retirable: true,
      vu: '2026-11-29T08:00:00Z',
    });
    expect(d.appareils.find((a) => a.appareil === 'qr000001')?.retirable).toBe(false);
  });

  it('l’ancienne déconnexion sans preuve est refusée', async () => {
    expect((await appel('DELETE', '?appareil=principal1&cible=qr000001')).status).toBe(403);
    expect(deconnecter).not.toHaveBeenCalled();
  });

  it('retirer demande le code par e-mail et le mot de passe ; faux appareil et soi-même refusés', async () => {
    const cible = { cible: 'principal1' };
    expect(
      (await appel('POST', '?appareil=qr000001', 'jeton-qr', { action: 'code', cible: '../x' }))
        .status,
    ).toBe(400);
    // Se retirer soi-même : non (il faut « Se déconnecter »).
    expect(
      (await appel('POST', '?appareil=qr000001', 'jeton-qr', { action: 'code', cible: 'qr000001' }))
        .status,
    ).toBe(403);
    // Se faire passer pour un autre appareil avec sa propre session : non reconnu.
    expect(
      (
        await appel('POST', '?appareil=principal1', 'jeton-qr', {
          action: 'code',
          cible: 'qr000001',
        })
      ).status,
    ).toBe(403);
    const envoi = await appel('POST', '?appareil=qr000001', 'jeton-qr', {
      action: 'code',
      ...cible,
    });
    expect(envoi.status).toBe(200);
    expect(((await envoi.json()) as { motDePasse: boolean }).motDePasse).toBe(true);
    const code = dernierCode();
    expect(code).toMatch(/^\d{6}$/);
    const faux = code === '000000' ? '111111' : '000000';
    const retirer = (c: string, m?: string) =>
      appel('POST', '?appareil=qr000001', 'jeton-qr', {
        action: 'retirer',
        ...cible,
        code: c,
        motDePasse: m,
      });
    expect((await retirer(code)).status).toBe(400); // sans mot de passe
    expect((await retirer(faux, 'bon-mot-de-passe')).status).toBe(400);
    expect((await retirer(code, 'mauvais')).status).toBe(400);
    expect(deconnecter).not.toHaveBeenCalled();
    expect((await retirer(code, 'bon-mot-de-passe')).status).toBe(200);
    expect(deconnecter).toHaveBeenCalledWith('moi', 'principal1');
    expect(retirerOrdinateur).toHaveBeenCalledWith('moi', 'principal1');
    // Le code ne sert qu'une fois.
    expect((await retirer(code, 'bon-mot-de-passe')).status).toBe(400);
  });
});
