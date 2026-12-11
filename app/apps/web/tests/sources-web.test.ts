import { describe, expect, it } from 'vitest';
import { creerRegistreSources, lierCitations, sourcesDeLaReponse } from '@/lib/agent/sources-web';
import { demandeRecherche, demandeRechercheDiscussion } from '@/lib/routeur-regles';

const RECHERCHE = `Résultats web pour « prix panneau solaire » (lis les meilleures pages avec lire_page) :
- Prix 2026 : coût au kWc — https://www.conso-energie.fr/prix/
  Comptez entre 6 500 et 9 000 € pour 3 kWc.
- Le vrai coût | Solaire.fr — https://www.solaire.fr/guides/prix
  Entre 5 000 € et 6 500 € TTC.`;

describe('sources web numérotées', () => {
  it('numérote les résultats et garde le même numéro pour une page lue ensuite', () => {
    const r = creerRegistreSources();
    const vu = r.numeroter('chercher_web', RECHERCHE);
    expect(vu).toContain('[1] Prix 2026 : coût au kWc — https://www.conso-energie.fr/prix/');
    expect(vu).toContain('[2] Le vrai coût | Solaire.fr — https://www.solaire.fr/guides/prix');
    const lue = r.numeroter(
      'lire_page',
      'Page : https://www.solaire.fr/guides/prix#haut\nTitre : Le vrai coût\n\nTexte…',
    );
    expect(lue.startsWith('Source [2]\n')).toBe(true);
    expect(r.liste()).toHaveLength(2);
    expect(r.liste()[1].lue).toBe(true);
    expect(r.liste()[0].extrait).toContain('6 500');
  });

  it('lit aussi le format du navigateur de l’app', () => {
    const r = creerRegistreSources();
    const lue = r.numeroter(
      'lire_page',
      'Page « Météo Kinshasa » — https://meteo.example.org/kin (ouverte dans le navigateur de Six) :\n…',
    );
    expect(lue.startsWith('Source [1]')).toBe(true);
    expect(r.liste()[0].titre).toBe('Météo Kinshasa');
  });

  it('ne garde que les citations qui renvoient à une vraie source, sans toucher au code', () => {
    const r = creerRegistreSources();
    r.numeroter('chercher_web', RECHERCHE);
    const { reponse, sources } = sourcesDeLaReponse(
      'Environ 6 500 € [1] [7]. Inventé [8]. En 2026[2] aussi. Code : `tab[9]` et x[9].',
      r,
    );
    expect(reponse).toBe(
      'Environ 6 500 € [1]. Inventé. En 2026[2] aussi. Code : `tab[9]` et x[9].',
    );
    expect(sources.map((s) => s.n)).toEqual([1, 2]);
  });

  it('sans citation, montre les pages lues seulement', () => {
    const r = creerRegistreSources();
    r.numeroter('chercher_web', RECHERCHE);
    expect(sourcesDeLaReponse('Rien de cité.', r).sources).toEqual([]);
    r.numeroter('lire_page', 'Page : https://www.conso-energie.fr/prix/\n\nTexte');
    expect(sourcesDeLaReponse('Rien de cité.', r).sources.map((s) => s.n)).toEqual([1]);
  });

  it('change les citations en liens pour l’affichage', () => {
    const sources = [{ n: 2, url: 'https://a.example/x', titre: 'A' }];
    expect(lierCitations('Vrai [2], inconnu [3].', sources)).toBe(
      'Vrai [2](https://a.example/x), inconnu [3].',
    );
    expect(lierCitations('Rien [2]', undefined)).toBe('Rien [2]');
  });
});

describe('demandeRecherche', () => {
  it.each([
    'Quelles sont les dernières nouvelles sur la RDC ?',
    'Cherche le prix moyen d’un panneau solaire',
    'Quel est le cours du dollar aujourd’hui ?',
    'Compare les meilleurs téléphones 2026',
    'Qui a gagné l’élection présidentielle ?',
    'Donne-moi des sources sur le paludisme',
    'Recherche approfondie : énergie solaire en Afrique',
    'la médecine',
    'le paludisme',
    'Kinshasa',
    'C’est quoi la photosynthèse ?',
    'Explique-moi le fonctionnement du cœur',
    'Qui a inventé le téléphone ?',
    'Pourquoi le ciel est bleu ?',
  ])('« %s » demande une recherche', (q) => expect(demandeRecherche(q)).toBe(true));

  it.each([
    'Bonjour !',
    'Écris-moi un poème sur la mer',
    'Crée-moi un site pour mon restaurant',
    'merci beaucoup',
    'Comment ça va ?',
    'Comment tu t’appelles ?',
    'Ouvre mon dossier Documents',
    'Combien font 12 x 7 ?',
    'Traduis bonjour en anglais',
    'Explique-moi mon code',
  ])('« %s » se passe d’internet', (q) => expect(demandeRecherche(q)).toBe(false));
});

describe('demandeRechercheDiscussion', () => {
  const u = (content: string) => ({ role: 'user', content });
  const a = (content: string) => ({ role: 'assistant', content });

  it('une réponse courte poursuit la demande d’information précédente', () => {
    expect(
      demandeRechercheDiscussion([u('la médecine'), a('Tu veux quoi exactement ?'), u('tout')]),
    ).toBe(true);
    expect(demandeRechercheDiscussion([u('le paludisme'), a('Quel aspect ?'), u('le 2')])).toBe(
      true,
    );
  });

  it('une réponse courte après une conversation reste sans recherche', () => {
    expect(demandeRechercheDiscussion([u('Bonjour !'), a('Bonjour !'), u('merci')])).toBe(false);
    expect(demandeRechercheDiscussion([u('Écris-moi un poème'), a('Voici…'), u('encore')])).toBe(
      false,
    );
  });
});
