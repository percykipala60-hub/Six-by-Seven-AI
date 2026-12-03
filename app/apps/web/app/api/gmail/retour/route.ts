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
  let etape = 'cookie';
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
    etape = !code
      ? 'refus:' + (p.get('error') ?? 'sans-code').slice(0, 40)
      : fin <= Date.now()
        ? 'delai'
        : p.get('state') !== state
          ? 'etat'
          : 'jetons';
    if (code && etape === 'jetons') {
      const d = await jetonsGmail({
        grant_type: 'authorization_code',
        code,
        redirect_uri: gmailRetour,
        code_verifier: verifier,
      });
      etape = !d ? 'code-refuse' : !d.refresh_token ? 'sans-refresh' : 'acces';
      if (d?.refresh_token) {
        if (service === 'drive' && (await ressourcesConnecteur('drive', d.access_token))) {
          await lienConnecteur(id, 'drive', sceller(d.refresh_token, `drive:${id}`));
          ok = true;
        } else if (service === 'gmail' && accesGmail(d.scope)) {
          etape = 'enregistrement';
          await ecrireLienGmail(id, sceller(d.refresh_token, id));
          ok = true;
        }
      }
    }
  } catch (e) {
    etape += ':' + (e instanceof Error ? e.message.slice(0, 80) : 'erreur');
  }
  // Trace sans code ni jeton : seulement l'étape où la connexion s'est arrêtée.
  if (!ok) console.warn('[google] connexion échouée à l’étape', etape);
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
