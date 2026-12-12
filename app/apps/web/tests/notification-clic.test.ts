import { describe, expect, it, vi } from 'vitest';
import { cheminPermis } from '@/components/PontBureau';
import { ouvrirDepuisNotification } from '@/lib/preferences';

describe('clic sur une notification', () => {
  it("n'accepte qu'un espace de Six, avec au plus la discussion à ouvrir", () => {
    expect(cheminPermis('/chat?c=abc')).toBe(true);
    expect(cheminPermis('/cosinus?c=cmx1')).toBe(true);
    expect(cheminPermis('/reglages')).toBe(true);
    expect(cheminPermis('/chat?c=a&x=1')).toBe(false);
    expect(cheminPermis('https://ailleurs.com/chat?c=a')).toBe(false);
    expect(cheminPermis('//ailleurs.com/chat')).toBe(false);
    expect(cheminPermis('/autre?c=a')).toBe(false);
  });

  it('ramène Six devant et ouvre la discussion', () => {
    const premierPlan = vi.fn(async () => {});
    const fausse = Object.assign(new EventTarget(), {
      focus: vi.fn(),
      sixBureau: { connexion: { premierPlan } },
    });
    vi.stubGlobal('window', fausse);
    const vus: unknown[] = [];
    fausse.addEventListener('six-bureau', (e) => vus.push((e as CustomEvent).detail));
    ouvrirDepuisNotification('/chat?c=abc');
    vi.unstubAllGlobals();
    expect(premierPlan).toHaveBeenCalled();
    expect(vus).toEqual([{ type: 'aller', chemin: '/chat?c=abc' }]);
  });
});
