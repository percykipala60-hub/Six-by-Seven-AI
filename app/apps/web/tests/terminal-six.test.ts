import { describe, expect, it } from 'vitest';
import { appliquer, texteCommandesSix, type CommandeSix } from '@/lib/terminal-six';

describe('onglet « Six » du terminal interne', () => {
  it('suit une commande de son début à sa fin, sortie comprise', () => {
    let l: CommandeSix[] = [];
    l = appliquer(l, {
      id: 1,
      type: 'debut',
      commande: 'Get-ChildItem',
      langage: 'powershell',
      dossier: 'C:/CV',
    });
    l = appliquer(l, { id: 1, type: 'sortie', texte: 'cv.docx\r\n' });
    expect(texteCommandesSix(l)).toContain('[en cours…]');
    l = appliquer(l, { id: 1, type: 'fin', code: 0, duree_ms: 1200 });
    const t = texteCommandesSix(l);
    expect(t).toContain('Six PS C:/CV> Get-ChildItem');
    expect(t).toContain('cv.docx');
    expect(t).toContain('[terminé · 1,2 s]');
  });

  it("montre le code d'erreur et ignore un événement d'une autre commande", () => {
    let l = appliquer([], {
      id: 2,
      type: 'debut',
      commande: 'print(1/0)',
      langage: 'python',
      dossier: 'D:/projets',
    });
    l = appliquer(l, { id: 9, type: 'sortie', texte: 'autre' });
    l = appliquer(l, { id: 2, type: 'fin', code: 1, duree_ms: 300 });
    expect(texteCommandesSix(l)).toContain('[code 1');
    expect(texteCommandesSix(l)).not.toContain('autre');
  });
});

describe('demande à faire par une commande', () => {
  it('reconnaît PowerShell, le terminal, un script, git, python', async () => {
    const { demandeCommande } = await import('@/lib/agent/pont-ordinateur');
    for (const q of [
      'Exécute la commande PowerShell Get-ChildItem dans le dossier de travail',
      'lance un script python pour renommer mes photos',
      'fais un git status',
      'ouvre le terminal et liste les fichiers',
    ])
      expect(demandeCommande(q)).toBe(true);
    for (const q of ['Ouvre Word et écris mon nom', 'Je te recommande ce livre', 'un site digital'])
      expect(demandeCommande(q)).toBe(false);
  });
});
