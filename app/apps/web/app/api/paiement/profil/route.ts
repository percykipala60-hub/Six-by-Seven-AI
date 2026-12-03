import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, foreignOrigin, readJson } from '@/lib/http';
import { lireJetonPaiement } from '@/lib/lien-paiement';
import {
  adminDisponible,
  enregistrerProfilFacturation,
  lireProfilFacturation,
} from '@/lib/supabase-serveur';

const champ = (max: number) => z.string().trim().max(max).default('');
const Profil = z.object({
  t: z.string().max(2_000),
  profil: z.object({
    nom: champ(120).pipe(z.string().min(2, 'Indiquez le nom du titulaire.')),
    ligne1: champ(160).pipe(z.string().min(3, 'Indiquez votre adresse.')),
    ligne2: champ(160),
    ville: champ(80).pipe(z.string().min(2, 'Indiquez la ville.')),
    region: champ(80),
    code_postal: champ(20),
    pays: champ(2).pipe(z.string().regex(/^[A-Z]{2}$/, 'Choisissez le pays.')),
    telephone: champ(24),
    numero_fiscal: champ(40),
  }),
});

/** Prestataire de paiement par carte et Mobile Money : pas encore relié (voir SUIVI.md). */
const prestataire = () => (process.env.PAIEMENT_PRESTATAIRE ?? '').trim() || null;

/** Page /paiement : lire le profil de facturation du compte (jeton signé du lien). */
export async function GET(req: Request) {
  if (foreignOrigin(req)) return fail(403, 'Requête non autorisée.');
  const userId = lireJetonPaiement(new URL(req.url).searchParams.get('t'));
  if (!userId)
    return fail(401, 'Ce lien a expiré. Rouvrez-le depuis Six (Réglages → Facturation).');
  let profil = null;
  if (adminDisponible()) profil = await lireProfilFacturation(userId).catch(() => null);
  return NextResponse.json(
    { profil, prestataire: prestataire() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Page /paiement : enregistrer l'adresse de facturation et le numéro fiscal. */
export async function POST(req: Request) {
  if (foreignOrigin(req)) return fail(403, 'Requête non autorisée.');
  const parsed = Profil.safeParse(await readJson(req, 6_000));
  if (!parsed.success)
    return fail(400, parsed.error.issues[0]?.message ?? 'Vérifiez les informations saisies.');
  const userId = lireJetonPaiement(parsed.data.t);
  if (!userId)
    return fail(401, 'Ce lien a expiré. Rouvrez-le depuis Six (Réglages → Facturation).');
  if (!adminDisponible()) return fail(503, 'L’enregistrement n’est pas encore ouvert.');
  try {
    await enregistrerProfilFacturation(userId, parsed.data.profil);
    return NextResponse.json({ ok: true, prestataire: prestataire() });
  } catch {
    return fail(503, 'Enregistrement impossible pour le moment. Réessayez.');
  }
}
