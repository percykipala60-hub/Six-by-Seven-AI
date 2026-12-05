import { fail, foreignOrigin } from '@/lib/http';
import { appelant } from '@/lib/premium';
import { lirePaiement } from '@/lib/supabase-serveur';
import { numeroRecu, recuPdf } from '@/lib/recu';

export const runtime = 'nodejs';

/** Reçu PDF d'un paiement du compte (Réglages → Facturation → Factures). */
export async function GET(req: Request) {
  if (foreignOrigin(req)) return fail(403, 'Requête non autorisée.');
  const a = await appelant(req);
  if (!a.utilisateur) return fail(401, 'Connectez-vous pour voir vos reçus.');
  const reference = new URL(req.url).searchParams.get('reference') ?? '';
  if (!reference || reference.length > 200) return fail(400, 'Reçu introuvable.');
  try {
    const p = await lirePaiement(reference);
    if (!p || p.user_id !== a.utilisateur.id || p.statut !== 'REUSSI')
      return fail(404, 'Reçu introuvable.');
    return new Response(Buffer.from(recuPdf(p, a.utilisateur.email)), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="Recu-${numeroRecu(p)}.pdf"`,
        'cache-control': 'no-store',
      },
    });
  } catch {
    return fail(503, 'Reçu indisponible pour le moment. Réessayez.');
  }
}
