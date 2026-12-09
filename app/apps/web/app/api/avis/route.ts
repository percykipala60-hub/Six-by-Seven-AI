import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard, readJson } from '@/lib/http';
import { adminDisponible, enregistrerAvis, utilisateurDeRequete } from '@/lib/supabase-serveur';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Avis sur Six : note de 1 à 5 étoiles, message facultatif. Rangé dans la table avis (Supabase). */
const AvisSchema = z.object({
  note: z.number().int().min(1).max(5),
  message: z.string().max(2000).optional().default(''),
  plateforme: z.enum(['bureau', 'web', 'ios', 'android']).optional().default('web'),
  version: z.string().max(40).optional().default(''),
});

export async function POST(req: Request) {
  const refus = await guard(req, false, 'leger');
  if (refus) return refus;
  const corps = AvisSchema.safeParse(await readJson(req, 10_000));
  if (!corps.success)
    return NextResponse.json({ error: 'Choisissez une note de 1 à 5 étoiles.' }, { status: 400 });
  if (!adminDisponible())
    return NextResponse.json(
      { error: 'Les avis ne peuvent pas être reçus pour le moment. Réessayez plus tard.' },
      { status: 503 },
    );
  const utilisateur = await utilisateurDeRequete(req);
  try {
    await enregistrerAvis({
      user_id: utilisateur?.id ?? null,
      note: corps.data.note,
      message: corps.data.message.trim(),
      plateforme: corps.data.plateforme,
      version: corps.data.version,
    });
  } catch {
    return NextResponse.json(
      { error: 'Votre avis n’a pas pu être envoyé. Réessayez dans un instant.' },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true });
}
