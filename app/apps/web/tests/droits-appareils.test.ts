import { beforeEach, describe, expect, it } from 'vitest';
import { appareilsRetirables, peutRetirer, type LigneAppareil } from '@/lib/droits-appareils';
import {
  creerCodeRetrait,
  echecRetrait,
  lireJetonsAppareils,
  noterJetonsAppareil,
  verifierCodeRetrait,
} from '@/lib/appareils-serveur';
import { viderStockageCourt } from '@/lib/stockage-court';
import { enLigne, nomsDistincts, presence } from '@/lib/appareils';

const ligne = (appareil: string, methode: string, connecte = true): LigneAppareil => ({
  appareil,
  methode,
  derniere_connexion: new Date(2026, 10, 26, 9).toISOString(),
  connecte,
});

describe('appareils égaux', () => {
  const liste = [
    ligne('telephone1', 'Google'),
    ligne('pc', 'Code QR'),
    ligne('telephone2', 'Code QR'),
    ligne('ancien', 'Mot de passe', false),
  ];

  it('tout appareil connecté peut retirer les autres, quelle que soit sa méthode de connexion', () => {
    expect(peutRetirer(liste, 'pc', 'telephone1')).toBe(true);
    expect(peutRetirer(liste, 'telephone2', 'pc')).toBe(true);
    expect(peutRetirer(liste, 'telephone1', 'pc')).toBe(true);
  });

  it('un appareil ne se retire jamais lui-même', () => {
    expect(peutRetirer(liste, 'pc', 'pc')).toBe(false);
    expect(appareilsRetirables(liste, 'pc')).toEqual(['telephone1', 'telephone2']);
  });

  it('un appareil non reconnu ou déconnecté ne retire personne ; un appareil déconnecté ne se retire pas', () => {
    expect(peutRetirer(liste, null, 'pc')).toBe(false);
    expect(peutRetirer(liste, 'ancien', 'pc')).toBe(false);
    expect(peutRetirer(liste, 'pc', 'ancien')).toBe(false);
  });
});

describe('code de retrait à 6 chiffres', () => {
  beforeEach(() => viderStockageCourt());

  it('le bon code, pour la même demande, passe', async () => {
    const code = await creerCodeRetrait('u1', 'pc', ['tel']);
    expect(code).toMatch(/^\d{6}$/);
    expect(await verifierCodeRetrait('u1', 'pc', ['tel'], code ?? '')).toBe('ok');
  });

  it('refusé pour un autre appareil demandeur ou une autre cible', async () => {
    const code = (await creerCodeRetrait('u1', 'pc', ['tel'])) ?? '';
    expect(await verifierCodeRetrait('u1', 'autre', ['tel'], code)).toBe('faux');
    expect(await verifierCodeRetrait('u1', 'pc', ['tel2'], code)).toBe('faux');
    expect(await verifierCodeRetrait('u2', 'pc', ['tel'], code)).toBe('absent');
  });

  it('5 erreurs (code ou mot de passe) détruisent le code', async () => {
    const code = (await creerCodeRetrait('u1', 'pc', ['tel'])) ?? '';
    const faux = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 3; i++)
      expect(await verifierCodeRetrait('u1', 'pc', ['tel'], faux)).toBe('faux');
    await echecRetrait('u1'); // mauvais mot de passe
    expect(await verifierCodeRetrait('u1', 'pc', ['tel'], faux)).toBe('epuise');
    expect(await verifierCodeRetrait('u1', 'pc', ['tel'], code)).toBe('absent');
  });

  it('au plus 5 codes par heure', async () => {
    for (let i = 0; i < 5; i++) expect(await creerCodeRetrait('u1', 'pc', ['tel'])).not.toBeNull();
    expect(await creerCodeRetrait('u1', 'pc', ['tel'])).toBeNull();
  });
});

describe('jetons par appareil', () => {
  beforeEach(() => viderStockageCourt());
  it('additionne les jetons de chaque appareil du compte', async () => {
    await noterJetonsAppareil('u1', 'pc', 120);
    await noterJetonsAppareil('u1', 'pc', 30);
    await noterJetonsAppareil('u1', 'tel', 50);
    await noterJetonsAppareil('u2', 'pc', 999);
    expect(await lireJetonsAppareils('u1')).toEqual({ pc: 150, tel: 50 });
  });
});

describe('affichage', () => {
  it('distingue deux appareils au même nom', () => {
    const n = nomsDistincts([
      { appareil: 'aaaa1111', nom: 'Windows · App de bureau Six', cree_le: '2026-11-20T10:00:00Z' },
      { appareil: 'bbbb2222', nom: 'Windows · App de bureau Six', cree_le: '2026-11-28T10:00:00Z' },
      { appareil: 'cccc3333', nom: 'iPhone · App Six' },
    ]);
    expect(n.get('cccc3333')).toBe('iPhone · App Six');
    expect(n.get('aaaa1111')).not.toBe(n.get('bbbb2222'));
    expect(n.get('aaaa1111')).toMatch(/^Windows · App de bureau Six \(depuis le 20 nov/);
  });

  it('même jour : les 4 derniers caractères de l’identifiant', () => {
    const n = nomsDistincts([
      { appareil: 'aaaa1111', nom: 'PC', cree_le: '2026-11-28T10:00:00Z' },
      { appareil: 'bbbb2222', nom: 'PC', cree_le: '2026-11-28T11:00:00Z' },
    ]);
    expect(n.get('aaaa1111')).toBe('PC (n° 1111)');
  });

  it('« En ligne » ou « Vu pour la dernière fois … »', () => {
    const maintenant = new Date(2026, 10, 29, 15, 0);
    expect(enLigne(new Date(2026, 10, 29, 14, 59).toISOString(), maintenant.getTime())).toBe(true);
    expect(presence(new Date(2026, 10, 29, 14, 59).toISOString(), maintenant)).toBe('En ligne');
    expect(presence(new Date(2026, 10, 29, 9, 5).toISOString(), maintenant)).toBe(
      'Vu pour la dernière fois aujourd’hui, 09:05',
    );
    expect(presence(undefined, maintenant)).toBe('Hors ligne');
  });
});
