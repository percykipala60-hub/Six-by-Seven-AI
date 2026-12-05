import { describe, expect, it } from 'vitest';
import { commandeLancable } from '../components/BlocCode';

describe('commandeLancable', () => {
  it('propose « Lancer » pour une commande shell d’une seule ligne', () => {
    expect(commandeLancable('powershell', 'corepack enable pnpm')).toBe(true);
    expect(commandeLancable('bash', 'ls -la')).toBe(true);
  });
  it('pas pour plusieurs lignes, un autre langage ou un bloc vide', () => {
    expect(commandeLancable('powershell', 'cd app\npnpm test')).toBe(false);
    expect(commandeLancable('ts', 'const a = 1;')).toBe(false);
    expect(commandeLancable('', 'ls')).toBe(false);
    expect(commandeLancable('sh', '  ')).toBe(false);
  });
});
