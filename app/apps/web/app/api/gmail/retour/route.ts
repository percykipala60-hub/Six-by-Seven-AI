import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  ouvrir,
  sceller,
  gmailRetour,
  jetonsGmail,
  accesGmail,
  cheminRetour,
} from '@/lib/gmail-serveur';
import { ecrireLienGmail, lienConnecteur } from '@/lib/supabase-serveur';
import { ressourcesConnecteur } from '@/lib/connecteurs-serveur';

export async function GET(req: NextRequest) {
  let ok = false;
  let service = 'gmail';
  let retour = '';
  try {
    const {
      id,
      fin,
      state,
      verifier,
      service: choix,
      retour: chemin,
    } = JSON.parse(ouvrir(req.cookies.get('six-gmail-oauth')?.value || '', 'oauth'));
    if (choix === 'drive') service = 'drive';
    retour = cheminRetour(chemin);
    const p = req.nextUrl.searchParams,
      code = p.get('code');
    if (code && fin > Date.now() && p.get('state') === state) {
      const d = await jetonsGmail({
        grant_type: 'authorization_code',
        code,
        redirect_uri: gmailRetour,
        code_verifier: verifier,
      });
      if (d?.refresh_token) {
        if (service === 'drive' && (await ressourcesConnecteur('drive', d.access_token))) {
          await lienConnecteur(id, 'drive', sceller(d.refresh_token, `drive:${id}`));
          ok = true;
        } else if (service === 'gmail' && accesGmail(d.scope)) {
          await ecrireLienGmail(id, sceller(d.refresh_token, id));
          ok = true;
        }
      }
    }
  } catch {
    /* Le client reçoit un résultat sans code ni jeton. */
  }
  const res = NextResponse.redirect(
    new URL(
      retour
        ? retour + (retour.includes('?') ? '&' : '?') + 'google=' + (ok ? 'ok' : 'echec')
        : '/reglages?v=plugins&' + service + '=' + (ok ? 'ok' : 'echec'),
      gmailRetour || req.url,
    ),
  );
  res.cookies.set('six-gmail-oauth', '', { maxAge: 0, path: '/api/gmail/retour' });
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}
