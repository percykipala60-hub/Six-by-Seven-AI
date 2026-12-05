import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, guard, readJson } from '@/lib/http';
import { appelant } from '@/lib/premium';
import { adminDisponible, reglerCreditsCompte } from '@/lib/supabase-serveur';

const Corps = z.object({ actif: z.boolean() });

/** Réglages → Facturation → Crédits : laisser (ou non) les crédits servir une fois la limite atteinte. */
export async function POST(req: Request) {
  const blocked = await guard(req);
  if (blocked) return blocked;
  const a = await appelant(req);
  if (!a.utilisateur) return fail(401, 'Connectez-vous pour régler vos crédits.');
  if (!adminDisponible()) return fail(503, 'Les crédits ne sont pas encore ouverts.');
  const parsed = Corps.safeParse(await readJson(req, 1_000));
  if (!parsed.success) return fail(400, 'Réglage illisible.');
  try {
    await reglerCreditsCompte(a.utilisateur.id, parsed.data.actif);
    return NextResponse.json({ actif: parsed.data.actif });
  } catch {
    return fail(503, 'Réglage impossible pour le moment. Réessayez.');
  }
}
