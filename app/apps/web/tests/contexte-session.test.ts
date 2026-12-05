import { describe, expect, it } from 'vitest';
import { contexteDe, fenetreContexte } from '@/lib/contexte-session';
import { coutDemande } from '@/lib/forfaits';
import type { ChatMessage } from '@/lib/types';

describe('bloc Contexte du panneau de session', () => {
  it('connaît la vraie mémoire des modèles de Six', () => {
    expect(fenetreContexte('claude-sonnet-5-5')).toBe(1_000_000);
    expect(fenetreContexte('claude-opus-5-5')).toBe(1_000_000);
    expect(fenetreContexte('claude-haiku-5-5')).toBe(1_000_000);
    expect(fenetreContexte('claude-3-5-haiku')).toBe(200_000);
  });

  it('compte la conversation au dernier appel, pas la somme des étapes d’une tâche', () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: 'Fais-moi un CV.' },
      {
        role: 'assistant',
        content: 'Voici ton CV.',
        modele: 'claude-sonnet-5-5',
        // 12 étapes d'agent : 124 329 jetons au total, mais 15 000 en mémoire au dernier appel.
        usage: { entree: 120_000, sortie: 4_329, contexte: 15_000 },
      },
    ];
    const c = contexteDe(messages, 'claude-sonnet-5-5');
    expect(c.max).toBe(1_000_000);
    expect(c.utilise).toBe(15_000);
    expect(c.pct).toBe(1.5);
  });

  it('les anciennes réponses (sans mesure du dernier appel) gardent l’ancien calcul', () => {
    const c = contexteDe(
      [{ role: 'assistant', content: 'ok', usage: { entree: 900, sortie: 100 } }],
      'claude-sonnet-5-5',
    );
    expect(c.utilise).toBe(1000);
  });
});

describe('prix d’un appel selon le modèle réellement utilisé', () => {
  it('le modèle local ne coûte rien, Sonnet est compté au tarif Sonnet', () => {
    expect(coutDemande('qwen3.5:9b', 1_000_000, 0)).toBe(0);
    expect(coutDemande('claude-sonnet-5-5', 1_000_000, 0)).toBe(2000);
    // Sans nom de modèle : le tarif le plus cher (on ne sous-estime jamais).
    expect(coutDemande(undefined, 1_000_000, 0)).toBe(10_000);
  });
});

describe('chaque appel est payé au prix de son propre modèle', () => {
  it('le premier appel n’est plus compté au tarif le plus cher, la relecture garde son prix', async () => {
    const { mesurerJetons, surCoutDemande, compterJetons, noterModele } =
      await import('@/lib/jetons-serveur');
    const prix: (string | undefined)[] = [];
    await mesurerJetons(async (_lire, lireModele) => {
      surCoutDemande((_e, _s, modele) => prix.push(modele));
      compterJetons(100, 10, undefined, 'claude-sonnet-5-5'); // réponse, avant que le modèle soit noté
      noterModele('claude-sonnet-5-5');
      compterJetons(50, 5, undefined, 'claude-haiku-5-5'); // relecture par un petit modèle
      expect(lireModele()).toBe('claude-sonnet-5-5');
    });
    expect(prix).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
  });
});
