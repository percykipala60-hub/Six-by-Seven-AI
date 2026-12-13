import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/reviso/route';

const appelIA = vi.hoisted(() => vi.fn());
const utilisateur = vi.hoisted(() => ({ courant: null as null | { id: string } }));
vi.mock('@/lib/ai', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  callAI: appelIA,
}));
vi.mock('@/lib/supabase-serveur', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  utilisateurDeRequete: async () =>
    utilisateur.courant && { ...utilisateur.courant, email: 'e@exemple.cd', prenom: 'A', nom: 'B' },
}));
vi.mock('@/lib/credits', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  autoriserDemande: async () => ({ ok: true, credits: false }),
  noterUsage: async () => undefined,
}));

const COURS =
  'La photosynthèse permet aux plantes vertes de fabriquer leur matière organique à partir de la lumière.';

const demande = (corps: unknown) =>
  POST(
    new Request('http://localhost/api/reviso', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json' },
      body: JSON.stringify(corps),
    }),
  );

describe('route de Six Reviso', () => {
  beforeEach(() => {
    appelIA.mockReset();
    utilisateur.courant = { id: 'compte-1' };
  });

  it('refuse une demande sans compte, avant tout appel à l’IA', async () => {
    utilisateur.courant = null;
    const r = await demande({ action: 'quiz', titre: 'Bio', matiere: 'Biologie', cours: COURS });
    expect(r.status).toBe(401);
    expect(appelIA).not.toHaveBeenCalled();
  });

  it('refuse un cours trop court', async () => {
    const r = await demande({
      action: 'fiches',
      titre: 'Bio',
      matiere: 'Biologie',
      cours: 'court',
    });
    expect(r.status).toBe(400);
    expect(appelIA).not.toHaveBeenCalled();
  });

  it('renvoie un quiz validé, après un second essai si le premier est illisible', async () => {
    appelIA
      .mockResolvedValueOnce('Voici le quiz : {"questions": [')
      .mockResolvedValueOnce(
        '```json\n{"questions":[{"question":"Que fabrique la plante ?","choix":["De la matière organique","Du sable"],"bonne":0,"explication":"Grâce à la lumière."}]}\n```',
      );
    const r = await demande({ action: 'quiz', titre: 'Bio', matiere: 'Biologie', cours: COURS });
    expect(r.status).toBe(200);
    const d = (await r.json()) as { questions: { bonne: number }[] };
    expect(d.questions).toHaveLength(1);
    expect(appelIA).toHaveBeenCalledTimes(2);
    expect(appelIA.mock.calls[0][0]).toBe('redaction');
    expect(String(appelIA.mock.calls[0][2])).toContain(COURS);
  });

  it('signale l’échec quand l’IA ne renvoie jamais le bon format', async () => {
    appelIA.mockResolvedValue('{"rien": true}');
    const r = await demande({ action: 'guide', titre: 'Bio', matiere: 'Biologie', cours: COURS });
    expect(r.status).toBe(502);
    expect(appelIA).toHaveBeenCalledTimes(2);
  });

  it('réexplique une étape', async () => {
    appelIA.mockResolvedValueOnce('{"explication":"Imaginez une cuisine qui marche au soleil."}');
    const r = await demande({
      action: 'reexpliquer',
      titre: 'Bio',
      matiere: 'Biologie',
      etape: { titre: 'La lumière', explication: 'La chlorophylle capte la lumière.' },
    });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { explication: string }).explication).toMatch(/soleil/);
  });
});
