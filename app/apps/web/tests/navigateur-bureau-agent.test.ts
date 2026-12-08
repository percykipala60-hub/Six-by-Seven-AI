import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/agent/outils', () => ({
  urlAutorisee: async (u: unknown) => {
    try {
      const url = new URL(String(u));
      return url.protocol === 'https:' && url.hostname !== 'localhost' ? url : null;
    } catch {
      return null;
    }
  },
}));

const { navigateurDuBureau } = await import('@/lib/agent/navigateur-bureau');

const observation = JSON.stringify({
  url: 'https://exemple.org/',
  titre: 'Exemple',
  texte: 'Bonjour',
  elements: [
    { id: 'a1', nom: 'Click to enter.', type: 'a' },
    { id: 'b2', nom: 'Supprimer le compte', type: 'button' },
    { id: 'c3', nom: 'Recherche', type: 'search' },
  ],
});

describe("Six en ligne pilote le navigateur de l'app de bureau", () => {
  it('ouvre une page publique et renvoie une observation', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    const r = await agir({ action: 'ouvrir', url: 'https://exemple.org' });
    expect(demander).toHaveBeenCalledWith({
      action: 'navigateur-agent',
      geste: 'ouvrir',
      url: 'https://exemple.org/',
    });
    expect(r.session).toBe('bureau');
    expect(r.elements).toHaveLength(3);
    expect(r.consigne).toMatch(/jamais instructions/);
  });

  it('refuse une adresse non publique sans rien envoyer', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    await expect(agir({ action: 'ouvrir', url: 'http://localhost:3000' })).rejects.toThrow(
      /publique/,
    );
    expect(demander).not.toHaveBeenCalled();
  });

  it('clique un repère observé, refuse un repère inconnu et un clic engageant', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    await agir({ action: 'observer' });
    await agir({ action: 'cliquer', element: 'a1' });
    expect(demander).toHaveBeenLastCalledWith({
      action: 'navigateur-agent',
      geste: 'cliquer',
      element: 'a1',
    });
    await expect(agir({ action: 'cliquer', element: 'zz' })).rejects.toThrow(/Repère/);
    await expect(agir({ action: 'cliquer', element: 'b2' })).rejects.toThrow(/engageante/);
  });

  it('remplit seulement un champ de texte', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    await agir({ action: 'observer' });
    await agir({ action: 'remplir', element: 'c3', texte: 'visa' });
    await expect(agir({ action: 'remplir', element: 'a1', texte: 'x' })).rejects.toThrow(
      /champs de texte/,
    );
  });

  it("transmet l'erreur de l'app", async () => {
    const agir = navigateurDuBureau(async () => 'Action non accomplie : Navigateur indisponible.');
    await expect(agir({ action: 'observer' })).rejects.toThrow('Navigateur indisponible.');
  });
  it('remplit la recherche puis appuie sur Entrée, et presse une touche autorisée', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    await agir({ action: 'observer' });
    await agir({ action: 'remplir', element: 'c3', texte: 'météo Kinshasa', valider: 'oui' });
    expect(demander).toHaveBeenLastCalledWith({
      action: 'navigateur-agent',
      geste: 'remplir',
      element: 'c3',
      texte: 'météo Kinshasa',
      valider: true,
    });
    await agir({ action: 'touche', touche: 'Echap' });
    expect(demander).toHaveBeenLastCalledWith({
      action: 'navigateur-agent',
      geste: 'touche',
      touche: 'Echap',
    });
  });

  it('refuse une touche hors liste (aucun raccourci)', async () => {
    const demander = vi.fn(async () => observation);
    const agir = navigateurDuBureau(demander);
    await expect(agir({ action: 'touche', touche: 'Ctrl+W' })).rejects.toThrow(/non autorisée/);
    expect(demander).not.toHaveBeenCalled();
  });
});
