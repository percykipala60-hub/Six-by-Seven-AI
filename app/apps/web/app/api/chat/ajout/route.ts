import { NextResponse } from 'next/server';
import { deposerMessage } from '@/lib/agent/messages-arrives';
import { AjoutBodySchema, CHAT_MAX_BYTES_AVEC_IMAGE } from '@/lib/api-schemas';
import { fail, guard, readJson } from '@/lib/http';

/**
 * Un message envoyé pendant que Six travaille : déposé pour la tâche en cours, que Six reprend entre deux étapes
 * (lib/agent/messages-arrives.ts). `recu: false` : la tâche n'est pas ouverte ici, l'app garde le message en file.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return blocked;
  const parsed = AjoutBodySchema.safeParse(await readJson(req, CHAT_MAX_BYTES_AVEC_IMAGE));
  if (!parsed.success) return fail(400, 'Message invalide.');
  return NextResponse.json({
    recu: deposerMessage(parsed.data.tache, parsed.data.texte, parsed.data.images),
  });
}
