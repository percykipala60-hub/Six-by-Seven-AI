import { describe, expect, it } from 'vitest';
import { adresseVersUrl } from '@/components/Volet';

describe('barre d’adresse du navigateur : pages et fichiers de l’ordinateur', () => {
  it('une adresse web reste une page web', () => {
    expect(adresseVersUrl('six.com')).toBe('https://six.com');
    expect(adresseVersUrl('https://a.b/c')).toBe('https://a.b/c');
  });
  it('un chemin Windows devient file:// (avec ou sans guillemets, espaces encodés)', () => {
    expect(adresseVersUrl('C:\\Users\\omen\\Annexe LTspice.pdf')).toBe(
      'file:///C:/Users/omen/Annexe%20LTspice.pdf',
    );
    expect(adresseVersUrl('"D:\\cours\\x.pdf"')).toBe('file:///D:/cours/x.pdf');
  });
  it('une adresse file:// est gardée telle quelle', () => {
    expect(adresseVersUrl('file:///C:/a.pdf')).toBe('file:///C:/a.pdf');
  });
  it('le reste est une recherche', () => {
    expect(adresseVersUrl('simulation LTspice')).toMatch(/^https:\/\/www\.google\.com\/search/);
  });
});

describe('chemin macOS ou Linux', () => {
  it('devient file://', () => {
    expect(adresseVersUrl('/Users/dan/CV final.pdf')).toBe('file:///Users/dan/CV%20final.pdf');
  });
});
