import { describe, expect, it } from 'vitest';
import { parleDeLimite } from '@/components/CarteLimite';
import { MESSAGE_BUDGET } from '@/lib/agent/boucle';

describe('fin de session : crédits ou forfait supérieur proposés', () => {
  it('reconnaît une limite atteinte ou un arrêt avant la limite', () => {
    expect(
      parleDeLimite('Vous avez atteint la limite de cette session. Elle se renouvelle dans 2 h.'),
    ).toBe(true);
    expect(parleDeLimite('Vous avez atteint la limite de la semaine.')).toBe(true);
    expect(parleDeLimite(MESSAGE_BUDGET)).toBe(true);
    expect(parleDeLimite('Voici ton rapport sur les limites de la physique.')).toBe(false);
    expect(parleDeLimite(undefined)).toBe(false);
  });
});
