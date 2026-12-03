import { NextResponse } from 'next/server';
import { callChat, hasChatAI } from '@/lib/ai';
import { ResumeBodySchema } from '@/lib/api-schemas';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { fail, guard, readJson } from '@/lib/http';
import { mesurerJetons } from '@/lib/jetons-serveur';
import { CONSIGNE_RESUME, RESUME_MAX } from '@/lib/memoire-discussion';

/**
 * Compacte une discussion longue, en arrière-plan (lib/memoire-discussion.ts) : l'ancien résumé et la suite de la
 * discussion deviennent un nouveau résumé, que Six relit ensuite au lieu de tous les anciens messages.
 * Compté sur le forfait comme une demande, avec un modèle léger (pas besoin du plus fort pour résumer).
 */
export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return mesurerJetons(() => resumer(req), surJetonsAppareil(req));
}

async function resumer(req: Request) {
  const blocked = await guard(req, true);
  if (blocked) return blocked;
  if (!hasChatAI()) return fail(503, 'Aucune IA disponible pour résumer.');
  const b = await readJson(req, 64_000);
  const parsed = ResumeBodySchema.safeParse(b);
  if (!parsed.success) return fail(400, 'Résumé demandé invalide.');
  const { resume, consigne, extrait } = parsed.data;
  const texte = await callChat(
    consigne
      ? `${CONSIGNE_RESUME}
Consigne de la personne pour ce résumé (à respecter, sans rien perdre d'important) : ${consigne}`
      : CONSIGNE_RESUME,
    `${resume ? `Résumé déjà fait :\n${resume}\n\n` : ''}Suite de la discussion :\n${extrait}`,
    [],
    1400,
    false,
  );
  const propre = texte
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .slice(0, RESUME_MAX);
  if (!propre) return fail(502, 'Le résumé est vide.');
  return NextResponse.json({ resume: propre });
}
