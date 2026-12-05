import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/http';
import { refusConnecteurs } from '@/lib/droits';
import { utilisateurDeRequete, lireLienGmail, supprimerLienGmail } from '@/lib/supabase-serveur';
import {
  gmailConfigure,
  debutGmail,
  ouvrir,
  jetonsGmail,
  accesGmail,
  cheminRetour,
  gmailRetour,
  prendreTicket,
} from '@/lib/gmail-serveur';
import { adresseGoogle } from '@/lib/google-serveur';
import { enregistrerLienGoogle } from '@/lib/google-lien';

async function connexion(req: Request, demarrer: boolean) {
  const bloque = await guard(req);
  if (bloque) return bloque;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connexion à Six requise.');
  const refus = await refusConnecteurs(req);
  if (refus) return fail(402, refus);
  if (!gmailConfigure) return fail(503, 'La connexion Gmail doit être configurée sur le serveur.');
  try {
    if (demarrer) {
      const corps = (await req.json().catch(() => ({}))) as {
        retour?: unknown;
        natif?: unknown;
        ticket?: unknown;
      };
      // App iPhone / Android : fin de l'autorisation avec le ticket reçu par six://auth (à ce compte seulement).
      if (typeof corps.ticket === 'string') {
        const t = prendreTicket(corps.ticket, u.id);
        if (!t) return fail(400, 'Autorisation expirée. Recommencez.');
        const r = await enregistrerLienGoogle(u.id, t.service, t);
        return NextResponse.json({ relie: r === 'ok', manque: r === 'manque' });
      }
      const { adresse, cookie } = debutGmail(
        u.id,
        'gmail',
        cheminRetour(corps.retour),
        corps.natif === true,
      );
      const res = NextResponse.json({ adresse });
      res.cookies.set('six-gmail-oauth', cookie, {
        httpOnly: true,
        sameSite: 'lax',
        secure: gmailRetour.startsWith('https:'),
        maxAge: 600,
        path: '/api/gmail/retour',
      });
      return res;
    }
    const valeur = await lireLienGmail(u.id);
    const token =
      valeur &&
      (await jetonsGmail({ grant_type: 'refresh_token', refresh_token: ouvrir(valeur, u.id) }));
    const email = token && accesGmail(token.scope) ? await adresseGoogle(token.access_token) : null;
    return NextResponse.json(
      email !== null
        ? { relie: true, compte: email, ressources: email ? [{ id: 'compte', nom: email }] : [] }
        : { relie: false, expire: Boolean(valeur) },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return fail(503, 'Impossible de vérifier la connexion Gmail.');
  }
}
export const GET = (req: Request) => connexion(req, false);
export const POST = (req: Request) => connexion(req, true);

export async function DELETE(req: Request) {
  const bloque = await guard(req);
  if (bloque) return bloque;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connexion à Six requise.');
  try {
    await supprimerLienGmail(u.id);
    return NextResponse.json({ relie: false });
  } catch {
    return fail(503, 'Impossible de déconnecter Gmail.');
  }
}
