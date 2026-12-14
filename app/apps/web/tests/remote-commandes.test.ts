import { describe, expect, it } from 'vitest';
import { indicesPartages, messagesAPartager } from '@/lib/cloud';
import { lireCommandeDistante, texteCommande } from '@/lib/remote-direct';
import type { ChatMessage } from '@/lib/types';

describe('commandes du téléphone à l’ordinateur', () => {
  it('aller-retour : relancer, modifier, retirer, envoyer maintenant', () => {
    for (const c of [
      { c: 'relancer', i: 3, contenu: 'fais-moi un drone' },
      { c: 'modifier', i: 0, contenu: 'S500', texte: 'un DJI F450' },
      { c: 'retirer', id: 'f1' },
      { c: 'maintenant', id: 'f2' },
    ] as const)
      expect(lireCommandeDistante(texteCommande(c))).toEqual(c);
  });

  it('un message ordinaire n’est jamais pris pour une commande', () => {
    expect(lireCommandeDistante('{"c":"retirer","id":"f1"}')).toBeNull();
    expect(lireCommandeDistante('relancer')).toBeNull();
    expect(lireCommandeDistante(texteCommande({ c: 'retirer', id: 'x' }).slice(0, 14))).toBeNull();
  });

  it('refuse une commande incomplète', () => {
    const marque = texteCommande({ c: 'retirer', id: 'x' }).split('{')[0];
    expect(lireCommandeDistante(`${marque}{"c":"modifier","i":1,"contenu":"a"}`)).toBeNull();
    expect(lireCommandeDistante(`${marque}{"c":"relancer","i":"1","contenu":"a"}`)).toBeNull();
    expect(lireCommandeDistante(`${marque}pas du json`)).toBeNull();
  });
});

describe('position des messages partagés', () => {
  it('retrouve le message n du téléphone dans la discussion complète', () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: 'un drone S500' },
      { role: 'assistant', content: '' },
      { role: 'system' as ChatMessage['role'], content: 'interne' },
      { role: 'assistant', content: 'Voici le plan.' },
      { role: 'user', content: 'non, un F450' },
    ];
    const partages = messagesAPartager(messages, true);
    const indices = indicesPartages(messages, true);
    expect(partages.map((m) => m.content)).toEqual([
      'un drone S500',
      'Voici le plan.',
      'non, un F450',
    ]);
    expect(indices).toEqual([0, 3, 4]);
    expect(messages[indices[2] ?? -1]?.content).toBe('non, un F450');
  });
});
