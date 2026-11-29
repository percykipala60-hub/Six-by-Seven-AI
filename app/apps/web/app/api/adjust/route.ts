import { mesurerJetons } from '@/lib/jetons-serveur';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { NextResponse } from 'next/server';
import { fail, guard, providerFail, readJson } from '@/lib/http';
import { AdjustBodySchema } from '@/lib/api-schemas';
import { adjust } from '@/lib/providers';

async function traiter(req: Request) {
  const blocked = await guard(req, true);
  if (blocked) return blocked;
  const b = await readJson(req);
  const parsed = AdjustBodySchema.safeParse(b);
  if (!parsed.success) return fail(400, 'La réponse ou la consigne est invalide.');
  try {
    return NextResponse.json(await adjust(parsed.data.reponse, parsed.data.consigne));
  } catch (e) {
    return providerFail(e);
  }
}

/** Responsive compte sur le même forfait que le Chat et Cosinus : jetons notés par appareil. */
export function POST(req: Request) {
  return mesurerJetons(() => traiter(req), surJetonsAppareil(req));
}
