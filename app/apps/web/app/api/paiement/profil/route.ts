import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, guard, readJson } from '@/lib/http';
import {
  adminDisponible,
  enregistrerProfilFacturation,
  lireProfilFacturation,
  utilisateurDeRequete,
  type ProfilFacturation,
} from '@/lib/supabase-serveur';

const champ = (max: number) => z.string().trim().max(max).optional();
/** Partiel : la fenêtre « Numéro fiscal » n'envoie que le numéro, celle du moyen de paiement l'adresse. */
const Profil = z
  .object({
    nom: champ(120),
    ligne1: champ(160),
    ligne2: champ(160),
    ville: champ(80),
    region: champ(80),
    code_postal: champ(20),
    pays: z
      .string()
      .regex(/^[A-Z]{2}$/, 'Choisissez le pays.')
      .optional(),
    telephone: champ(24),
    numero_fiscal: champ(40),
  })
  .refine(
    (p) =>
      p.ligne1 === undefined ||
      ((p.nom ?? '').length >= 2 &&
        p.ligne1.length >= 3 &&
        (p.ville ?? '').length >= 2 &&
        Boolean(p.pays)),
    { message: 'Indiquez le nom, l’adresse, la ville et le pays.' },
  );

const VIDE: ProfilFacturation = {
  nom: '',
  ligne1: '',
  ligne2: '',
  ville: '',
  region: '',
  code_postal: '',
  pays: '',
  telephone: '',
  numero_fiscal: '',
};

/** Prestataire de paiement par carte et Mobile Money : pas encore relié (voir SUIVI.md). */
const prestataire = () => (process.env.PAIEMENT_PRESTATAIRE ?? '').trim() || null;

/** Réglages → Facturation : profil de facturation du compte (adresse, numéro fiscal). */
export async function GET(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return blocked;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connectez-vous pour gérer la facturation.');
  let profil = null;
  if (adminDisponible()) profil = await lireProfilFacturation(u.id).catch(() => null);
  return NextResponse.json(
    { profil, prestataire: prestataire() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Enregistre l'adresse de facturation ou le numéro fiscal (le reste du profil est gardé). */
export async function POST(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return blocked;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connectez-vous pour gérer la facturation.');
  const parsed = Profil.safeParse(await readJson(req, 6_000));
  if (!parsed.success)
    return fail(400, parsed.error.issues[0]?.message ?? 'Vérifiez les informations saisies.');
  if (!adminDisponible()) return fail(503, 'L’enregistrement n’est pas encore ouvert.');
  try {
    const avant = (await lireProfilFacturation(u.id).catch(() => null)) ?? VIDE;
    const champs = Object.fromEntries(
      Object.entries(parsed.data).filter(([, v]) => v !== undefined),
    );
    await enregistrerProfilFacturation(u.id, { ...VIDE, ...avant, ...champs });
    return NextResponse.json({ ok: true });
  } catch {
    return fail(503, 'Enregistrement impossible pour le moment. Réessayez.');
  }
}
