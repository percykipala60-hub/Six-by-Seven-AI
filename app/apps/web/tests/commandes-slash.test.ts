import { describe, expect, it } from 'vitest';
import { COMMANDES, commandesPour, lireCommande, texteCommande } from '@/lib/commandes-slash';

describe('commandes « / »', () => {
  it('le menu s’ouvre seulement en tapant le nom de la commande', () => {
    expect(commandesPour('bonjour', false)).toBeNull();
    expect(commandesPour('/document à rédiger', false)).toBeNull();
    expect(commandesPour('/', false)?.length).toBeGreaterThan(10);
  });
  it('le début du nom passe en premier, accents et majuscules ignorés', () => {
    expect(commandesPour('/pres', false)?.[0]?.nom).toBe('presentation');
    expect(commandesPour('/VÉN', false)?.[0]?.nom).toBe('venus');
    expect(commandesPour('/donnée', false)?.[0]?.nom).toBe('donnees');
  });
  it('les réglages de Cosinus n’apparaissent que dans Cosinus', () => {
    expect(commandesPour('/plan', false)?.some((c) => c.nom === 'plan')).toBe(false);
    expect(commandesPour('/plan', true)?.[0]?.nom).toBe('plan');
  });
  it('noms uniques, sans espace ni accent', () => {
    const noms = COMMANDES.map((c) => c.nom);
    expect(new Set(noms).size).toBe(noms.length);
    for (const n of noms) expect(n).toMatch(/^[a-z]+$/);
  });
});

describe('commande gardée dans le message', () => {
  it('la commande et les ordres qui suivent sont lus tels quels', () => {
    const l = lireCommande('/document un rapport sur les ventes', false);
    expect(l?.commande.nom).toBe('document');
    expect(l?.suite).toBe('un rapport sur les ventes');
    expect(l && texteCommande(l)).toBe('un rapport sur les ventes');
    expect(lireCommande('/inconnue bonjour', false)).toBeNull();
    expect(lireCommande('bonjour /document', false)).toBeNull();
  });
  it('compacter existe, avec ou sans consigne', () => {
    expect(lireCommande('/compacter', false)?.commande.effet).toEqual({
      type: 'action',
      action: 'compacter',
    });
    expect(lireCommande('/compacter garde les chiffres', false)?.suite).toBe('garde les chiffres');
  });
  it('une demande courante reçoit sa consigne, la bulle garde le texte tapé', () => {
    const l = lireCommande('/traduire bonjour', false);
    expect(l && texteCommande(l)).toBe('Traduis en anglais, en gardant le ton : bonjour');
  });
});
