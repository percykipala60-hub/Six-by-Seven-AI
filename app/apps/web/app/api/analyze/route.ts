import { mesurerJetons } from '@/lib/jetons-serveur';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { NextResponse } from 'next/server';
import { fail, guard, providerFail, readJson } from '@/lib/http';
import { analyze } from '@/lib/providers';
import { AnalyseBodySchema } from '@/lib/api-schemas';
import { appelant } from '@/lib/premium';
import { consommer } from '@/lib/usage-forfait';
import { autoriserDemande, depenserCredits } from '@/lib/credits';
import { COUT_ANALYSE } from '@/lib/forfaits';

async function traiter(req: Request) {
  const blocked = await guard(req, true);
  if (blocked) return blocked;
  const body = await readJson(req);
  const parsed = AnalyseBodySchema.safeParse(body);
  if (!parsed.success) return fail(400, 'Collez une conversation valide de 1 à 2000 caractères.');
  const a = await appelant(req);
  const acces = await autoriserDemande(a);
  if (!acces.ok) return fail(402, acces.message);
  try {
    const r = await analyze(parsed.data.conversation);
    if (acces.credits && a.utilisateur) await depenserCredits(a.utilisateur.id, COUT_ANALYSE);
    else await consommer(a.cle, COUT_ANALYSE);
    return NextResponse.json(r);
  } catch (e) {
    return providerFail(e);
  }
}

/** Responsive compte sur le même forfait que le Chat et Cosinus : jetons notés par appareil. */
export function POST(req: Request) {
  return mesurerJetons(() => traiter(req), surJetonsAppareil(req));
}
