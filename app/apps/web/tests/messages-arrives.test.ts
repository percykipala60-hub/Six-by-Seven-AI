import { describe, expect, it } from 'vitest';
import {
  consigneArrivee,
  deposerMessage,
  fermerTache,
  ouvrirTache,
  prendreMessages,
} from '@/lib/agent/messages-arrives';
import { AjoutBodySchema, ChatBodySchema } from '@/lib/api-schemas';

describe('messages envoyés pendant que Six travaille', () => {
  it('arrivent à la tâche en cours, une seule fois, dans l’ordre', () => {
    ouvrirTache('tache-essai-1');
    expect(deposerMessage('tache-essai-1', 'et en PDF')).toBe(true);
    expect(deposerMessage('tache-essai-1', 'ajoute une conclusion')).toBe(true);
    expect(prendreMessages('tache-essai-1')).toEqual(['et en PDF', 'ajoute une conclusion']);
    expect(prendreMessages('tache-essai-1')).toEqual([]);
    expect(fermerTache('tache-essai-1')).toEqual([]);
  });

  it('refusés quand la tâche est finie : l’app les garde en file, rien n’est perdu', () => {
    expect(deposerMessage('tache-inconnue', 'bonjour')).toBe(false);
    ouvrirTache('tache-essai-2');
    deposerMessage('tache-essai-2', 'trop tard');
    expect(fermerTache('tache-essai-2')).toEqual(['trop tard']); // rendu à l’app, qui l’envoie ensuite
    expect(deposerMessage('tache-essai-2', 'encore')).toBe(false);
  });

  it('Six complète, corrige ou ajoute une étape sans oublier ce qu’il faisait', () => {
    const c = consigneArrivee(['ouvre aussi Excel']);
    expect(c).toContain('« ouvre aussi Excel »');
    expect(c).toContain('n’oublie pas'.replace('’', "'"));
    expect(c).toContain('nouvelle étape');
    expect(consigneArrivee(['a', 'b'])).toContain('2 messages');
  });

  it('identifiant de tâche vérifié', () => {
    const base = { messages: [{ role: 'user', content: 'x' }] };
    expect(ChatBodySchema.safeParse({ ...base, tache: 'tabc12345' }).success).toBe(true);
    expect(ChatBodySchema.safeParse({ ...base, tache: '../x' }).success).toBe(false);
    expect(AjoutBodySchema.safeParse({ tache: 'tabc12345', texte: 'et en PDF' }).success).toBe(
      true,
    );
    expect(AjoutBodySchema.safeParse({ tache: 'tabc12345', texte: '' }).success).toBe(false);
  });
});
