import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { gmailRetour, jetonsGmail, lireEtat, creerTicket } from '@/lib/gmail-serveur';
import { enregistrerLienGoogle } from '@/lib/google-lien';

/**
 * Retour de Google après l'autorisation.
 * - Web / app de bureau : le cookie prouve que c'est le même navigateur ; le lien est enregistré ici.
 * - App iPhone / Android : la fenêtre du système renvoie vers six://auth avec un ticket que l'app échange elle-même.
 * Résultats : ok, manque (une case « Envoyer des e-mails » non cochée), echec.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const etat = lireEtat(p.get('state') || '');
  let resultat: 'ok' | 'manque' | 'echec' = 'echec';
  let ticket = '';
  let etape = !etat
    ? 'etat'
    : !p.get('code')
      ? 'refus:' + (p.get('error') ?? 'sans-code')
      : 'jetons';
  try {
    if (etat && !etat.natif && req.cookies.get('six-gmail-oauth')?.value !== etat.n)
      etape = 'cookie';
    const code = p.get('code');
    if (etat && code && etape === 'jetons') {
      const d = await jetonsGmail({
        grant_type: 'authorization_code',
        code,
        redirect_uri: gmailRetour,
        code_verifier: etat.verifier,
      });
      etape = !d ? 'code-refuse' : !d.refresh_token ? 'sans-refresh' : 'enregistrement';
      if (d?.refresh_token) {
        const t = { refresh: d.refresh_token, access: d.access_token, scope: d.scope ?? '' };
        if (etat.natif) {
          ticket = creerTicket({ id: etat.id, service: etat.service, ...t });
          resultat = 'ok';
        } else resultat = await enregistrerLienGoogle(etat.id, etat.service, t);
      }
    }
  } catch (e) {
    etape += ':' + (e instanceof Error ? e.message.slice(0, 80) : 'erreur');
  }
  // Trace sans code ni jeton : seulement l'étape où la connexion s'est arrêtée.
  if (resultat !== 'ok') console.warn('[google] connexion échouée à l’étape', etape, resultat);

  const service = etat?.service ?? 'gmail';
  let cible: URL;
  if (etat?.natif) {
    cible = new URL('six://auth');
    cible.searchParams.set('google', resultat);
    if (ticket) cible.searchParams.set('ticket', ticket);
  } else {
    const retour = etat?.retour ?? '';
    cible = new URL(
      retour
        ? retour + (retour.includes('?') ? '&' : '?') + 'google=' + resultat
        : '/reglages?v=plugins&' + service + '=' + (resultat === 'ok' ? 'ok' : resultat),
      gmailRetour || req.url,
    );
  }
  const res = NextResponse.redirect(cible);
  res.cookies.set('six-gmail-oauth', '', { maxAge: 0, path: '/api/gmail/retour' });
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}
