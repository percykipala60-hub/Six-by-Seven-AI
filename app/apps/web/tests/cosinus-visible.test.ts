import { describe, expect, it } from 'vitest';
import { codeDe } from '@/lib/actions-agent';
import { demandeNavigateurInterne } from '@/lib/agent/demande-navigation';
import { CLIC_ENGAGEANT } from '@/lib/navigateur-distant';
import { classer } from '@/lib/routeur-regles';
import { DEMOS_REELLES, EXERCICES_REELS } from './sites-reels';
import {
  ajouterActionSix,
  effacerCommandesSix,
  ligneAction,
  lireCommandesSix,
  texteCommandesSix,
} from '@/lib/terminal-six';

describe('actions de Six écrites dans le terminal interne', () => {
  it('écrit chaque action comme une ligne de terminal', () => {
    expect(ligneAction(codeDe('lire_fichier', { chemin: 'plan.docx' }))).toBe('lire "plan.docx"');
    expect(
      ligneAction(codeDe('ecrire_resultat', { nom: 'rapport.md', dossier: 'resultats' })),
    ).toBe('enregistrer "resultats/rapport.md"');
    expect(ligneAction(codeDe('lister_espace', {}))).toBe('lister .');
    expect(ligneAction(codeDe('modeliser_piece', { demande: 'cube de 40' }))).toBe(
      'solidworks "cube de 40"',
    );
    // Les commandes arrivent déjà en direct de l'app de bureau ; le plan n'est pas une action.
    expect(ligneAction(codeDe('executer_commande', { commande: 'dir' }))).toBeNull();
    expect(ligneAction(codeDe('planifier', { taches: 'a' }))).toBeNull();
  });

  it("ajoute l'action, un résumé du résultat et sa réussite", () => {
    effacerCommandesSix();
    ajouterActionSix('lire "plan.docx"', 'C:/CV', 'Introduction\nPartie 1', false);
    ajouterActionSix('lire "absent.docx"', 'C:/CV', 'Fichier introuvable', true);
    const t = texteCommandesSix(lireCommandesSix());
    expect(t).toContain('Six C:/CV> lire "plan.docx"');
    expect(t).toContain('Introduction');
    expect(t).toContain('[fait]');
    expect(t).toContain('[échec]');
    effacerCommandesSix();
  });
});

describe('navigateur interne seulement à la demande', () => {
  it('reconnaît une demande de navigation', () => {
    for (const q of [
      'Entre sur GitHub et va dans les paramètres',
      "c'est quoi ce bouton ?",
      'va sur le site de la SNEL',
      'ouvre la page https://example.com',
    ])
      expect(demandeNavigateurInterne(q)).toBe(true);
  });

  it('une simple recherche reste en coulisses', () => {
    for (const q of [
      'Cherche le prix du Raspberry Pi 5',
      'Cherche sur internet les cotes d’un vérin',
      'Rédige un rapport sur le paludisme',
    ])
      expect(demandeNavigateurInterne(q)).toBe(false);
  });

  it('la suite d’une demande de navigation reste dans le navigateur', () => {
    expect(demandeNavigateurInterne('et maintenant les notifications', 'va sur github')).toBe(true);
  });

  it('chaque tâche réelle de l’entraînement ouvre le navigateur et va au spécialiste web', () => {
    for (const d of DEMOS_REELLES)
      for (const q of d.demandes) {
        expect(demandeNavigateurInterne(q), q).toBe(true);
        expect(classer(q), q).toBe('web');
      }
    for (const e of EXERCICES_REELS)
      expect(demandeNavigateurInterne(e.demande), e.demande).toBe(true);
  });

  it('parler d’un site sans y aller reste hors du navigateur', () => {
    for (const q of ["Explique-moi ce qu'est GitHub", 'Cherche sur Google le prix du ciment'])
      expect(demandeNavigateurInterne(q), q).toBe(false);
  });
});

describe('clics engageants laissés à la personne, en français comme en anglais', () => {
  it('bloque les actions définitives, payantes ou de déconnexion', () => {
    for (const nom of [
      'Delete this repository',
      'Supprimer le rapport',
      'Sign out',
      'Change visibility',
      'Buy now',
      'Se déconnecter de cet appareil',
      'Envoyer le message',
    ])
      expect(CLIC_ENGAGEANT.test(nom), nom).toBe(true);
  });

  it('laisse passer la navigation ordinaire', () => {
    for (const nom of ['Settings', 'Dark default', 'Notifications', 'Code', 'Issues 3', 'Fork 3'])
      expect(CLIC_ENGAGEANT.test(nom), nom).toBe(false);
  });
});
