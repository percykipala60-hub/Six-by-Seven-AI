import { mesurerJetons } from '@/lib/jetons-serveur';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { NextResponse } from 'next/server';
import { fail, guard, providerFail, readJson } from '@/lib/http';
import { analyze } from '@/lib/providers';
import { AnalyseBodySchema } from '@/lib/api-schemas';
import { appelant, premiumEnVeille } from '@/lib/premium';
import { consommer, limiteAtteinte } from '@/lib/usage-forfait';
import { COUT_ANALYSE } from '@/lib/forfaits';

async function traiter(req: Request) {
  const blocked = await guard(req, true);
  if (blocked) return blocked;
  const body = await readJson(req);
  const parsed = AnalyseBodySchema.safeParse(body);
  if (!parsed.success) return fail(400, 'Collez une conversation valide de 1 à 2000 caractères.');
  const a = await appelant(req);
  if (!premiumEnVeille()) {
    const limite = await limiteAtteinte(a.cle, a.forfait);
    if (limite) return fail(402, limite);
  }
  try {
    const r = await analyze(parsed.data.conversation);
    await consommer(a.cle, COUT_ANALYSE);
    return NextResponse.json(r);
  } catch (e) {
    return providerFail(e);
  }
}

/** Responsive compte sur le même forfait que le Chat et Cosinus : jetons notés par appareil. */
export function POST(req: Request) {
  return mesurerJetons(() => traiter(req), surJetonsAppareil(req));
}
