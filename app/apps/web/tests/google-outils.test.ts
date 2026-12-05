import { describe, expect, it } from 'vitest';
import {
  adresses,
  diapos,
  lireBrouillon,
  messageGmail,
  texteDoc,
  titreDocument,
  LANGUES_GOOGLE,
} from '@/lib/google-outils';
import { cheminRetour, scopesGoogle, accesGmail } from '@/lib/gmail-serveur';
import { extraireArtefacts } from '@/lib/artefacts';

describe('Google dans Six', () => {
  it('lit un brouillon Gmail (À, Cc, Objet, message)', () => {
    const b = lireBrouillon(
      'À : ami@exemple.com\nCc : chef@exemple.com\nObjet : Réunion\n\nBonjour,\n\nÀ demain.',
    );
    expect(b).toEqual({
      a: 'ami@exemple.com',
      cc: 'chef@exemple.com',
      objet: 'Réunion',
      corps: 'Bonjour,\n\nÀ demain.',
    });
  });

  it('refuse les adresses invalides et l’injection d’en-têtes', () => {
    expect(adresses('a@b.com, c@d.fr')).toEqual(['a@b.com', 'c@d.fr']);
    expect(adresses('pas une adresse')).toBeNull();
    expect(() =>
      messageGmail({ a: 'a@b.com\r\nBcc: x@y.com', cc: '', objet: 'x', corps: 'y' }),
    ).toThrow();
    const brut = Buffer.from(
      messageGmail({ a: 'a@b.com', cc: '', objet: 'Ligne\r\nBcc: x@y.com', corps: 'Salut' }),
      'base64url',
    ).toString();
    expect(brut).not.toMatch(/^Bcc:/m);
    expect(brut).toMatch(/^To: a@b.com$/m);
    expect(brut).not.toMatch(/^From:/m);
  });

  it('Markdown → Google Docs (titres, gras) et Slides (une diapositive par ##)', () => {
    const d = texteDoc('# Titre\nUn **mot** fort\n- point');
    expect(d.texte).toBe('Titre\nUn mot fort\n• point\n');
    expect(d.titres[0]).toEqual({ debut: 1, fin: 7, niveau: 1 });
    expect(d.gras[0]).toEqual({ debut: 10, fin: 13 });
    const s = diapos('# Projet\nSous-titre\n## Problème\n- a\n- b\n## Solution\n1. c');
    expect(s.titre).toBe('Projet');
    expect(s.sousTitre).toBe('Sous-titre');
    expect(s.diapos).toEqual([
      { titre: 'Problème', points: ['a', 'b'] },
      { titre: 'Solution', points: ['c'] },
    ]);
    expect(titreDocument('\n## Rapport **5G**')).toBe('Rapport 5G');
  });

  it('autorisations : envoi et création seulement, jamais la lecture des e-mails', () => {
    expect(scopesGoogle.join(' ')).toContain('gmail.send');
    expect(scopesGoogle.join(' ')).not.toMatch(/gmail\.(readonly|modify)|mail\.google\.com/);
    expect(accesGmail('openid https://www.googleapis.com/auth/gmail.send')).toBe(true);
    expect(accesGmail('openid')).toBe(false);
    expect(cheminRetour('/chat?x=1')).toBe('/chat?x=1');
    expect(cheminRetour('//evil.com')).toBe('');
    expect(cheminRetour('https://evil.com')).toBe('');
  });

  it('un bloc brouillon-gmail reste dans la réponse (carte), pas en fichier', () => {
    expect(LANGUES_GOOGLE.test('brouillon-gmail')).toBe(true);
    const r = extraireArtefacts('Voici :\n```brouillon-gmail\nÀ : a@b.com\nObjet : x\n\ny\n```');
    expect(r.artefacts).toHaveLength(0);
    expect(r.texte).toContain('brouillon-gmail');
  });
});

describe('connexion Google depuis l’app iPhone / Android', () => {
  it('le ticket ne sert qu’une fois, et seulement au compte qui a commencé', async () => {
    const { creerTicket, prendreTicket } = await import('@/lib/gmail-serveur');
    const t = creerTicket({ id: 'moi', service: 'gmail', refresh: 'r', access: 'a', scope: 's' });
    expect(prendreTicket(t, 'quelqu-un-d-autre')).toBeNull();
    expect(prendreTicket(t, 'moi')?.refresh).toBe('r');
    expect(prendreTicket(t, 'moi')).toBeNull();
  });
});
