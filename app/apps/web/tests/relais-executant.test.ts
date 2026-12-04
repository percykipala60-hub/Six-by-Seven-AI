import { describe, expect, it } from 'vitest';
import {
  CONTROLE_EXECUTANT,
  continueAvecOutils,
  corpsExecutant,
  executantPour,
} from '@/lib/relais-agent';

const env = () => undefined;
const demande = { role: 'user', content: 'Ouvre le Bloc-notes et écris bonjour' };
const geste = (n = 'mcp__six__ordinateur') => ({
  role: 'assistant',
  content: [
    { type: 'thinking', thinking: '', signature: 'x' },
    { type: 'tool_use', id: 't', name: n, input: {} },
  ],
});
const resultat = (erreur = false) => ({
  role: 'user',
  content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok', is_error: erreur }],
});
const corps = (...messages: unknown[]) => ({ model: 'claude-sonnet-5-5', messages });

describe('le grand modèle pense, un petit exécute (relais)', () => {
  it('le modèle choisi lit la demande et fait le plan', () => {
    expect(executantPour(corps(demande), 'claude-sonnet-5-5', env)).toBeNull();
  });

  it('les gestes mécaniques suivants passent à Haiku', () => {
    expect(executantPour(corps(demande, geste(), resultat()), 'claude-sonnet-5-5', env)).toBe(
      'claude-haiku-5-5',
    );
    expect(executantPour(corps(demande, geste('Glob'), resultat()), 'claude-opus-5-5', env)).toBe(
      'claude-haiku-5-5',
    );
  });

  it('une lecture de document, une commande ou une erreur reviennent au modèle choisi', () => {
    expect(
      executantPour(corps(demande, geste('Read'), resultat()), 'claude-sonnet-5-5', env),
    ).toBeNull();
    expect(
      executantPour(corps(demande, geste('Bash'), resultat()), 'claude-sonnet-5-5', env),
    ).toBeNull();
    expect(
      executantPour(corps(demande, geste(), resultat(true)), 'claude-sonnet-5-5', env),
    ).toBeNull();
  });

  it('le modèle choisi revérifie régulièrement', () => {
    const suite: unknown[] = [demande];
    for (let i = 0; i < CONTROLE_EXECUTANT; i++) suite.push(geste(), resultat());
    expect(executantPour(corps(...suite), 'claude-sonnet-5-5', env)).toBeNull();
    suite.push(geste(), resultat());
    expect(executantPour(corps(...suite), 'claude-sonnet-5-5', env)).toBe('claude-haiku-5-5');
  });

  it('rien à faire en Mercure ou si c’est coupé', () => {
    expect(executantPour(corps(demande, geste(), resultat()), 'claude-haiku-5-5', env)).toBeNull();
    expect(
      executantPour(corps(demande, geste(), resultat()), 'claude-sonnet-5-5', (n) =>
        n === 'SIX_EXECUTANT' ? '0' : undefined,
      ),
    ).toBeNull();
  });

  it('adapte la demande à l’exécutant (réflexion adaptative, effort bas)', () => {
    const c = corpsExecutant(
      {
        ...corps(demande),
        thinking: { type: 'between_tools' },
        speed: 'fast',
        output_config: { effort: 'xhigh' },
      },
      'claude-haiku-5-5',
    );
    expect(c.model).toBe('claude-haiku-5-5');
    expect(c.thinking).toEqual({ type: 'adaptive' });
    expect(c.output_config).toEqual({ effort: 'low' });
    expect(c.speed).toBeUndefined();
  });

  it('reconnaît un exécutant qui continue avec des outils, ou qui voulait finir', () => {
    const flux = (arret: string, outil: boolean) =>
      (outil
        ? 'data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","name":"mcp__six__ordinateur"}}\n'
        : 'data: {"type":"content_block_start","index":0,"content_block":{"type":"text"}}\n') +
      `data: {"type":"message_delta","delta":{"stop_reason":"${arret}"},"usage":{"output_tokens":20}}\n`;
    expect(continueAvecOutils(flux('tool_use', true))).toBe(true);
    expect(continueAvecOutils(flux('end_turn', false))).toBe(false);
    expect(continueAvecOutils('{"stop_reason":"tool_use","content":[{"type":"tool_use"}]}')).toBe(
      true,
    );
    expect(continueAvecOutils('{"stop_reason":"end_turn","content":[{"type":"text"}]}')).toBe(
      false,
    );
  });
});
