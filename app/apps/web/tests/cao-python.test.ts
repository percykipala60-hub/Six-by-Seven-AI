import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { deplierRepetitions, extraireProgramme } from '@/lib/agent/cao';
import { executerPythonDetaille } from '@/lib/calcul-code';

const python =
  spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['--version']).status === 0;
const env = () => undefined;

describe.skipIf(!python)('pièce calculée en Python (comme Claude l’écrit)', () => {
  it('un programme Python imprime le SixCAO d’un pneu, Six le lit et le déroule', async () => {
    const code = [
      'import math, json',
      'pts = []',
      'for a in range(-130, 131, 10):',
      '    t = math.radians(a)',
      '    pts.append([round(340 + 28.5 * math.cos(t), 3), round(28.5 * math.sin(t), 3)])',
      'ops = [{"op": "esquisse", "plan": "face", "elements": [{"type": "polygone", "points": pts}, {"type": "axe", "de": [0, -50], "a": [0, 50]}]}, {"op": "revolution", "angle": 360}]',
      'ops.append({"op": "esquisse", "plan": "dessus", "elements": [{"type": "repetition", "nombre": 90, "element": {"type": "polygone", "points": [[367, -4.5], [374, -4.5], [374, 4.5], [367, 4.5]]}}]})',
      'ops.append({"op": "extrusion", "profondeur": 14, "symetrique": True})',
      'print(json.dumps({"operations": ops, "attendu": {"boite_mm": [748, 57, 748]}}))',
    ].join('\n');
    const r = await executerPythonDetaille(code, env, { sortieMax: 3_000_000 });
    expect(r.ok).toBe(true);
    const p = extraireProgramme(r.sortie);
    expect(p?.operations).toHaveLength(4);
    if (!p) throw new Error('programme illisible');
    const d = deplierRepetitions(p);
    expect((d.operations[2] as { elements: unknown[] }).elements).toHaveLength(90);
  });
  it('le Python reste isolé : fichiers refusés, erreur rendue pour correction', async () => {
    const r = await executerPythonDetaille('print(open("x").read())', env);
    expect(r.ok).toBe(false);
    expect(r.erreur).toMatch(/refus/);
  });
});
