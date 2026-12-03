import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  adresseRetour,
  creerTicketService,
  echangerCode,
  enregistrerService,
  lireEtatService,
} from '@/lib/services-oauth';

export const dynamic = 'force-dynamic';

/**
 * Retour d'un service (Canva, Slack, Notion, GitHub) après l'autorisation. Même logique que Google :
 * web → le cookie prouve que c'est le même navigateur, le lien est enregistré ici ;
 * app iPhone / Android → six://auth?service=…&ticket=… que l'app échange elle-même avec son compte.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const etat = lireEtatService(p.get('state') || '');
  let resultat: 'ok' | 'echec' = 'echec';
  let ticket = '';
  let etape = !etat
    ? 'etat'
    : !p.get('code')
      ? 'refus:' + (p.get('error') ?? 'sans-code')
      : 'jetons';
  try {
    if (etat && !etat.natif && req.cookies.get('six-oauth')?.value !== etat.n) etape = 'cookie';
    const code = p.get('code');
    if (etat && code && etape === 'jetons') {
      const j = await echangerCode(etat.service, code, etat.verifier);
      etape = j ? 'enregistrement' : 'code-refuse';
      if (j) {
        if (etat.natif) ticket = creerTicketService(etat.id, etat.service, j);
        else await enregistrerService(etat.id, etat.service, j);
        resultat = 'ok';
      }
    }
  } catch (e) {
    etape += ':' + (e instanceof Error ? e.message.slice(0, 80) : 'erreur');
  }
  if (resultat !== 'ok')
    console.warn('[oauth]', etat?.service ?? '?', 'connexion échouée à l’étape', etape);

  let cible: URL;
  if (etat?.natif) {
    cible = new URL('six://auth');
    cible.searchParams.set('service', etat.service);
    cible.searchParams.set('resultat', resultat);
    if (ticket) cible.searchParams.set('ticket', ticket);
  } else {
    const retour = etat?.retour ?? '';
    const cle = etat?.service ?? 'service';
    cible = new URL(
      retour
        ? `${retour}${retour.includes('?') ? '&' : '?'}${cle}=${resultat}`
        : `/reglages?v=plugins&connecteur=${cle}&${cle}=${resultat}`,
      adresseRetour() || req.url,
    );
  }
  const res = NextResponse.redirect(cible);
  res.cookies.set('six-oauth', '', { maxAge: 0, path: '/api/oauth/retour' });
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}
