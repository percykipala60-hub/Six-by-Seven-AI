import { describe, expect, it } from 'vitest';
import { messagePlan, planAConfirmer } from '@/lib/agent/projet-cao';

describe('objet complexe : plan validé avant construction', () => {
  const plan = {
    objet: 'drone S500',
    resume: 'Châssis de quadricoptère de 500 mm.',
    sources: ['https://exemple.org/s500'],
    pieces: [
      { nom: 'Plaque centrale', quantite: 2, demande: 'Fais une plaque de 140 x 140 x 2 mm' },
      {
        nom: 'Bras',
        quantite: 4,
        demande: 'Fais un tube de diamètre 16 mm, intérieur 14 mm, long de 220 mm',
      },
    ],
  };
  it('le plan est relu tel quel après « oui »', () => {
    const msgs = [
      { role: 'user', content: 'Fais un drone S500' },
      { role: 'assistant', content: messagePlan(plan) },
      { role: 'user', content: 'oui' },
    ];
    expect(planAConfirmer(msgs, 'oui')).toEqual(plan.pieces);
  });
  it('rien sans « oui », ni sans plan juste avant', () => {
    const msgs = [
      { role: 'assistant', content: messagePlan(plan) },
      { role: 'user', content: 'non, change les bras' },
    ];
    expect(planAConfirmer(msgs, 'non, change les bras')).toBeNull();
    expect(
      planAConfirmer(
        [
          { role: 'assistant', content: 'Bonjour' },
          { role: 'user', content: 'oui' },
        ],
        'oui',
      ),
    ).toBeNull();
  });
});
