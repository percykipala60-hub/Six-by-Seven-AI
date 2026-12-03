import { describe, expect, it } from 'vitest';
import { lireEntetes, nomDepot, serviceDuBloc, LANGUES_SERVICES } from '@/lib/services-liste';
import { blocsNotion } from '@/lib/services-actions';
import { extraireArtefacts } from '@/lib/artefacts';

describe('services reliés (Canva, Slack, Notion, GitHub)', () => {
  it('reconnaît les blocs de chaque service', () => {
    expect(serviceDuBloc('slack')).toBe('slack');
    expect(serviceDuBloc('github-depot')).toBe('github');
    expect(serviceDuBloc('python')).toBeNull();
    expect(LANGUES_SERVICES.test('canva')).toBe(true);
  });

  it('lit les en-têtes puis le corps', () => {
    const { champs, corps } = lireEntetes('Canal : #general\n\nBonjour à tous', ['Canal']);
    expect(champs.Canal).toBe('#general');
    expect(corps).toBe('Bonjour à tous');
  });

  it('nettoie un nom de dépôt', () => {
    expect(nomDepot('Mon Projet été!')).toBe('Mon-Projet-ete');
  });

  it('transforme le Markdown en blocs Notion', () => {
    const b = blocsNotion('## Partie\n- point\n1. étape\ntexte');
    expect(b.map((x) => x.type)).toEqual([
      'heading_2',
      'bulleted_list_item',
      'numbered_list_item',
      'paragraph',
    ]);
  });

  it('garde les cartes de service dans la réponse (pas de fichier)', () => {
    const r = extraireArtefacts('Voici :\n```slack\nCanal : x\n\nSalut\n```');
    expect(JSON.stringify(r)).toContain('Salut');
  });
});
