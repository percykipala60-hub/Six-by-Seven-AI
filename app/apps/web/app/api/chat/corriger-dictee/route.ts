import { NextResponse } from 'next/server';
import { z } from 'zod';
import { callChat, hasChatAI } from '@/lib/ai';
import { SourceSaisieSchema } from '@/lib/api-schemas';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import {
  CONSIGNE_CORRECTION_DICTEE,
  correctionAcceptable,
  nettoyerCorrection,
} from '@/lib/correction-dictee';
import { fail, guard, readJson } from '@/lib/http';
import { mesurerJetons } from '@/lib/jetons-serveur';
import { SAISIES } from '@/lib/routeur';

/**
 * Correction de fin de dictée (lib/correction-dictee.ts) : le texte dicté revient propre. En cas d'échec ou de
 * correction douteuse, `texte` est la dictée telle quelle (la barre ne change pas).
 */
export const dynamic = 'force-dynamic';

const Corps = z.object({
  texte: z.string().trim().min(1).max(4000),
  saisie: SourceSaisieSchema.optional(),
});

export function POST(req: Request) {
  return mesurerJetons(() => corriger(req), surJetonsAppareil(req));
}

async function corriger(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return blocked;
  const parsed = Corps.safeParse(await readJson(req, 16_000));
  if (!parsed.success) return fail(400, 'Texte invalide.');
  const { texte, saisie } = parsed.data;
  if (!hasChatAI() || texte.split(/\s+/).length < 3)
    return NextResponse.json({ texte, corrige: false });
  try {
    const brut = await callChat(
      CONSIGNE_CORRECTION_DICTEE,
      saisie ? `Saisie : ${SAISIES[saisie]}\n${texte}` : texte,
      [],
      Math.min(1500, Math.round(texte.length / 2) + 120),
      false,
    );
    const propre = nettoyerCorrection(brut);
    return correctionAcceptable(texte, propre)
      ? NextResponse.json({ texte: propre, corrige: true })
      : NextResponse.json({ texte, corrige: false });
  } catch {
    return NextResponse.json({ texte, corrige: false });
  }
}
