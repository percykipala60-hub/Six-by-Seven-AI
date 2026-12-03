import { describe, expect, it } from 'vitest';
import { demandeOrdinateur } from '@/lib/agent/pont-ordinateur';
import { formatsDemandes } from '@/lib/agent/boucle';
import { sansFormat } from '@/lib/agent/langage-oral';

describe('« en Word » (format du fichier) n’est pas « sur Word » (l’application)', () => {
  it('un format ne demande pas l’application', () => {
    for (const q of [
      'fais le rapport en Word',
      'fais-moi un rapport sur la 5G en PDF',
      'donne-le au format Word',
      'exporte en .docx',
      'fais un résumé en MD',
      'écris-le en TXT',
      'je veux une version Excel du tableau',
    ])
      expect(demandeOrdinateur(q), q).toBe(false);
  });

  it('l’application reste reconnue', () => {
    for (const q of [
      'fais le rapport sur Word',
      'écris-le dans Word',
      'ouvre Word et tape bonjour',
      'va sur excel',
      'fais le rapport en Word, touche la souris',
    ])
      expect(demandeOrdinateur(q), q).toBe(true);
  });

  it('le format demandé est bien gardé pour le fichier', () => {
    expect(formatsDemandes('fais le rapport en PDF')).toEqual(['pdf']);
    expect(formatsDemandes('fais le rapport en Word')).toEqual(['docx']);
    expect(sansFormat('fais le rapport en Word sur la 5G')).not.toMatch(/word/i);
  });
});
