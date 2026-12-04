import { describe, expect, it } from 'vitest';
import { LecteurUsage, coutAppel, modelePermis } from '@/lib/relais-agent';

const env = () => undefined;

describe('relais du moteur d’agent (app de bureau → Claude)', () => {
  it('ne laisse passer que Haiku, Sonnet ou Opus (jamais plus cher)', () => {
    expect(modelePermis('claude-haiku-4-5', env)).toBe('claude-haiku-5-5');
    expect(modelePermis('claude-sonnet-5-5', env)).toBe('claude-sonnet-5-5');
    expect(modelePermis('claude-opus-5-5', env)).toBe('claude-opus-5-5');
    expect(modelePermis('claude-fable-5-2', env)).toBe('claude-opus-5-5');
    expect(modelePermis(undefined, env)).toBe('claude-opus-5-5');
  });

  it('lit l’usage dans le flux, même coupé au milieu d’une ligne', () => {
    const l = new LecteurUsage();
    const flux =
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":1000,"cache_read_input_tokens":50000,"output_tokens":1}}}\n\n' +
      'event: ping\ndata: {"type":"ping"}\n\n' +
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":2000}}\n\n';
    l.lire(flux.slice(0, 70));
    l.lire(flux.slice(70));
    expect(l.usage).toEqual({
      input_tokens: 1000,
      cache_read_input_tokens: 50000,
      output_tokens: 2000,
    });
  });

  it('compte le cache à son vrai prix (relu 0,1 fois)', () => {
    // Opus compté 5 / 25 $ : (1000 + 50 000 × 0,1) × 5 + 2000 × 25 = 80 000 → 80 millièmes de dollar.
    expect(
      coutAppel('claude-opus-5-5', {
        input_tokens: 1000,
        cache_read_input_tokens: 50000,
        output_tokens: 2000,
      }),
    ).toBeCloseTo(80, 5);
  });
});
