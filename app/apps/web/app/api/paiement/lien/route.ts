import { NextResponse } from 'next/server';
import { fail, guard } from '@/lib/http';
import { utilisateurDeRequete } from '@/lib/supabase-serveur';
import { creerJetonPaiement } from '@/lib/lien-paiement';

/** Réglages → Facturation → « Ajouter un moyen de paiement » : lien personnel vers la page de paiement. */
export async function POST(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return blocked;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connectez-vous pour ajouter un moyen de paiement.');
  const jeton = creerJetonPaiement(u.id);
  if (!jeton) return fail(503, 'La page de paiement n’est pas encore configurée.');
  const section =
    new URL(req.url).searchParams.get('section') === 'fiscal' ? '&section=fiscal' : '';
  return NextResponse.json({ adresse: `/paiement?t=${encodeURIComponent(jeton)}${section}` });
}
