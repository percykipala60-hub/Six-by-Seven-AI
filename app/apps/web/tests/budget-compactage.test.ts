import { describe, expect, it } from 'vitest';
import { compacter, pointDeCoupe, tailleContexte } from '@/lib/agent/compactage';
import type { MessageAgent } from '@/lib/agent/types';
import { gammeGratuite, gammePourDemande, mecontent } from '@/lib/montee-modele';
import { marquerCache, modeleAgent } from '@/lib/ai';
import {
  compteursForfait,
  consommer,
  jaugeEnDirect,
  resteForfait,
  viderUsage,
} from '@/lib/usage-forfait';
import { LIMITES } from '@/lib/forfaits';

const etape = (n: number): MessageAgent[] => [
  {
    role: 'assistant',
    content: `étape ${n}`,
    appels: [{ id: `a${n}`, nom: 'lire_page', args: {} }],
  },
  { role: 'tool', id: `a${n}`, nom: 'lire_page', content: 'x'.repeat(1000) },
];

describe('compactage pendant une tâche', () => {
  const messages: MessageAgent[] = [
    { role: 'user', content: 'Rapport de 20 pages', images: [{ type: 'image/png', data: 'AAA' }] },
    ...[1, 2, 3, 4, 5].flatMap(etape),
  ];

  it('coupe au début d’une réponse de l’agent, en gardant les 3 dernières étapes', () => {
    const coupe = pointDeCoupe(messages);
    expect(coupe).toBe(5);
    expect(messages[coupe ?? 0]?.role).toBe('assistant');
    expect(pointDeCoupe(messages.slice(0, 5))).toBeNull();
  });

  it('remplace le début par un bloc résumé, garde la demande et les photos', async () => {
    let recu = '';
    const r = await compacter(messages, 'Rapport de 20 pages', async (_c, texte) => {
      recu = texte;
      return 'Déjà lu : deux sources sur le solaire à Goma (https://exemple.org).';
    });
    expect(recu).toContain('étape 1');
    expect(r).not.toBeNull();
    const [bloc, ...suite] = r ?? [];
    expect(bloc?.role).toBe('user');
    expect(bloc?.content).toContain('Demande en cours : Rapport de 20 pages');
    expect(bloc?.content).toContain('https://exemple.org');
    expect(bloc?.role === 'user' && bloc.images?.length).toBe(1);
    expect(suite[0]?.role).toBe('assistant');
    expect(suite).toHaveLength(6);
    expect(tailleContexte(r ?? [])).toBeLessThan(tailleContexte(messages));
  });

  it('un résumé vide ne compacte rien', async () => {
    expect(await compacter(messages, 'x', async () => '')).toBeNull();
  });
});

describe('commencer faible pour finir fort', () => {
  it('reconnaît une plainte, pas un compliment', () => {
    for (const t of [
      'c’est nul, refais',
      "Tu n'as pas compris ce que je voulais",
      'non, c’est pas ça',
      'toujours pas bon',
      'ça marche pas',
      'je suis déçu',
    ])
      expect(mecontent(t)).toBe(true);
    for (const t of ['pas mal du tout, merci', 'fais un rapport sur Goma', 'parfait'])
      expect(mecontent(t)).toBe(false);
  });

  it('passe à Pluton seulement depuis Vénus, après une réponse', () => {
    expect(gammePourDemande(undefined, 'c’est nul, refais', true)).toEqual({
      gamme: 'pluton',
      montee: true,
    });
    expect(gammePourDemande('venus', 'c’est nul', false).montee).toBe(false);
    expect(gammePourDemande('mercure', 'c’est nul', true)).toEqual({
      gamme: 'mercure',
      montee: false,
    });
  });

  it('forfait Gratuit : Pluton choisi reste sur Vénus', () => {
    expect(gammeGratuite('pluton')).toBe('venus');
    expect(gammeGratuite('mercure')).toBe('mercure');
    expect(gammeGratuite(undefined)).toBeUndefined();
  });
});

describe('modèle et cache', () => {
  it('écriture longue : Sonnet au lieu d’Opus, rien ne change sinon', () => {
    expect(modeleAgent('claude', 'claude-opus-5-5', { ecriture: true })).toMatch(/sonnet/);
    expect(modeleAgent('claude', 'claude-opus-5-5', {})).toBe('claude-opus-5-5');
    expect(modeleAgent('claude', 'claude-haiku-5-5', { ecriture: true })).toBe('claude-haiku-5-5');
    expect(modeleAgent('local', 'qwen', { ecriture: true })).toBe('qwen');
  });

  it('met un repère de cache sur le dernier bloc de la conversation', () => {
    const texte: Parameters<typeof marquerCache>[0] = [{ role: 'user', content: 'Bonjour' }];
    marquerCache(texte);
    expect(texte[0]?.content).toEqual([
      { type: 'text', text: 'Bonjour', cache_control: { type: 'ephemeral' } },
    ]);
    const outils: Parameters<typeof marquerCache>[0] = [
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] },
    ];
    marquerCache(outils);
    const bloc = (outils[0]?.content as { cache_control?: unknown }[])[0];
    expect(bloc?.cache_control).toEqual({ type: 'ephemeral' });
  });
});

describe('reste du forfait et jauge en direct', () => {
  it('le reste est le plus petit entre la session et la semaine', async () => {
    viderUsage();
    expect(await resteForfait('compte-r', 'plus')).toBe(LIMITES.plus.session);
    await consommer('compte-r', 400);
    expect(await resteForfait('compte-r', 'plus')).toBe(LIMITES.plus.session - 400);
    await consommer('compte-r', 200);
    expect(await resteForfait('compte-r', 'plus')).toBe(0);
    expect((await compteursForfait('compte-r', 'plus'))?.semaine).toBe(600);
  });

  it('la jauge avance avec la dépense de la tâche', async () => {
    viderUsage();
    const jauge = await jaugeEnDirect('compte-j', 'plus', false);
    expect(jauge(0).session.part).toBe(0);
    expect(jauge(LIMITES.plus.session / 2).session.part).toBe(50);
    expect(jauge(LIMITES.plus.session / 2).session.fin).not.toBeNull();
  });
});
