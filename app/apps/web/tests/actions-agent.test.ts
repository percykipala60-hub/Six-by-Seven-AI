import { describe, expect, it } from 'vitest';
import { actionDe, grouperActions } from '@/lib/actions-agent';

describe('actions de Six', () => {
  it('reconnaît une modification et compte les lignes', () => {
    const a = actionDe(
      'ecrire_resultat',
      { nom: 'dossier/plan.md', contenu: 'a\nb\nc' },
      'Six enregistre',
      'ok',
    );
    expect(a).toMatchObject({ genre: 'modification', fichier: 'plan.md', ajout: 3 });
    expect(a.echec).toBeUndefined();
  });
  it('repère un échec', () => {
    expect(actionDe('lire_fichier', {}, 'Six lit', 'Fichier introuvable : x').echec).toBe(true);
  });
  it('groupe les actions qui se suivent, pas les modifications', () => {
    const l = actionDe('lire_fichier', {}, 'Six lit a', 'ok');
    const e = actionDe('lire_fichier', {}, 'Six lit b', 'Erreur');
    const m = actionDe(
      'modifier_document',
      { chemin: 'r.docx', ancien: 'x', nouveau: 'y\nz' },
      'Six modifie',
      'ok',
    );
    const g = grouperActions([l, e, m, l]);
    expect(g.map((x) => x.resume)).toEqual([
      '2 lectures (1 échec)',
      'Modifié r.docx +2 −1',
      'Six lit a',
    ]);
  });
});

describe('tour de travail', () => {
  it('intercale les phrases de Six et résume les actions en une ligne', async () => {
    const { blocsTour, noteDe, actionDe } = await import('@/lib/actions-agent');
    const note = noteDe('  Je lis le plan pour repérer les sections manquantes.  ');
    if (!note) throw new Error('note attendue');
    const lu = actionDe(
      'lire_fichier',
      { chemin: 'plan.docx' },
      'Six lit « dossier/plan.docx »',
      'ok',
    );
    const cmd = actionDe('executer_commande', { commande: 'dir' }, 'Six lance dir', '{"code": 0}');
    const cmd2 = actionDe('executer_commande', { commande: 'x' }, 'Six lance x', '{"code": 1}');
    const ecrit = actionDe(
      'ecrire_resultat',
      { nom: 'r.md', contenu: 'a\nb' },
      'Six enregistre',
      'ok',
    );
    const b = blocsTour([note, lu, cmd, cmd2, ecrit]);
    expect(b.map((x) => (x.type === 'note' ? x.texte : x.resume))).toEqual([
      'Je lis le plan pour repérer les sections manquantes.',
      'Lu plan.docx, exécuté 2 commandes, créé r.md · 1 échec',
    ]);
    const bloc = b[1];
    expect(bloc.type === 'actions' && [bloc.ajout, bloc.retrait]).toEqual([2, 0]);
    expect(noteDe('   ')).toBeNull();
  });

  // Charge toute la boucle de l'agent (≈ 1,6 s seule, bien plus quand la machine entraîne un modèle en parallèle).
  it('rend les titres discrets sans toucher aux blocs de code', { timeout: 30_000 }, async () => {
    const { titresDiscrets } = await import('@/lib/agent/boucle');
    expect(titresDiscrets('# Bilan\n- **a**\n```md\n# garder\n```')).toBe(
      '**Bilan**\n- **a**\n```md\n# garder\n```',
    );
  });
});
