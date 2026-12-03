import { describe, expect, it } from 'vitest';
import { COMMANDES, commandesPour } from '@/lib/commandes-slash';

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
