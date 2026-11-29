import { NextResponse } from 'next/server';
import { fail, guard } from '@/lib/http';
import {
  adminDisponible,
  ecrireLienSupabase,
  lireLienSupabase,
  modifierEnvironnementSupabase,
  supprimerLienSupabase,
  utilisateurDeRequete,
} from '@/lib/supabase-serveur';
import { lienSupabaseConfigure, ouvrir, projetsSupabase, sceller } from '@/lib/supabase-lien';
import { environnementsCloud } from '@/lib/cloud-cosinus';

/**
 * Réglages → Cloud → Supabase. GET : relié ou non, et les projets visibles. POST { jeton } : relie (le jeton est
 * vérifié puis gardé chiffré, jamais renvoyé). DELETE : délie. PATCH { environnement, projet } : le projet où Six
 * applique le SQL pour cet environnement (projet vide : aucun).
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const contexte = (id: string) => `supabase:${id}`;

async function preparer(req: Request) {
  const blocked = await guard(req, true, 'leger');
  if (blocked) return { erreur: blocked };
  if (!adminDisponible() || !lienSupabaseConfigure())
    return { erreur: fail(503, 'La liaison Supabase n’est pas disponible sur ce serveur.') };
  const u = await utilisateurDeRequete(req);
  if (!u) return { erreur: fail(401, 'Connexion requise.') };
  return { u };
}

export async function GET(req: Request) {
  const p = await preparer(req);
  if (p.erreur) return p.erreur;
  try {
    const chiffre = await lireLienSupabase(p.u.id);
    if (!chiffre) return NextResponse.json({ relie: false, projets: [], environnements: [] });
    const jeton = /^Bearer\s+(\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
    const [projets, envs] = await Promise.all([
      projetsSupabase(ouvrir(chiffre, contexte(p.u.id))),
      environnementsCloud(jeton, p.u.id).catch(() => []),
    ]);
    return NextResponse.json({
      relie: true,
      projets,
      environnements: envs.map((e) => ({ id: e.id, nom: e.nom, projet: e.supabase_projet ?? '' })),
    });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : 'Supabase indisponible.');
  }
}

export async function POST(req: Request) {
  const p = await preparer(req);
  if (p.erreur) return p.erreur;
  const { jeton } = (await req.json().catch(() => ({}))) as { jeton?: unknown };
  if (typeof jeton !== 'string' || !/^sbp_[A-Za-z0-9]{20,100}$/.test(jeton.trim()))
    return fail(400, 'Jeton invalide : il commence par « sbp_ ».');
  try {
    const projets = await projetsSupabase(jeton.trim());
    await ecrireLienSupabase(p.u.id, sceller(jeton.trim(), contexte(p.u.id)));
    return NextResponse.json({ relie: true, projets });
  } catch (e) {
    return fail(400, e instanceof Error ? e.message : 'Jeton refusé.');
  }
}

export async function DELETE(req: Request) {
  const p = await preparer(req);
  if (p.erreur) return p.erreur;
  await supprimerLienSupabase(p.u.id);
  return NextResponse.json({ relie: false, projets: [] });
}

export async function PATCH(req: Request) {
  const p = await preparer(req);
  if (p.erreur) return p.erreur;
  const { environnement, projet } = (await req.json().catch(() => ({}))) as {
    environnement?: unknown;
    projet?: unknown;
  };
  if (typeof environnement !== 'string' || !/^[0-9a-f-]{36}$/.test(environnement))
    return fail(400, 'Environnement invalide.');
  if (projet !== '' && (typeof projet !== 'string' || !/^[a-z]{20}$/.test(projet)))
    return fail(400, 'Projet invalide.');
  try {
    if (projet) {
      const chiffre = await lireLienSupabase(p.u.id);
      if (!chiffre) return fail(409, 'Reliez Supabase avant de choisir un projet.');
      const projets = await projetsSupabase(ouvrir(chiffre, contexte(p.u.id)));
      if (!projets.some((autorise) => autorise.ref === projet))
        return fail(403, 'Ce projet n’est pas accessible avec votre connexion Supabase.');
    }
    await modifierEnvironnementSupabase(p.u.id, environnement, projet || null);
    return NextResponse.json({ ok: true });
  } catch {
    return fail(502, 'Impossible de vérifier ou d’enregistrer le projet Supabase.');
  }
}
