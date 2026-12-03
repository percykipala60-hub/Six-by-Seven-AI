import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/http';
import { utilisateurDeRequete } from '@/lib/supabase-serveur';
import { cheminRetour } from '@/lib/gmail-serveur';
import { SERVICES, type ServiceOAuth } from '@/lib/services-liste';
import {
  adresseRetour,
  debutService,
  enregistrerService,
  jetonsDe,
  oublierService,
  prendreTicketService,
  serviceConfigure,
} from '@/lib/services-oauth';
import { refusConnecteurs } from '@/lib/droits';

export const dynamic = 'force-dynamic';
type Contexte = { params: Promise<{ service: string }> };

/**
 * Connexion d'un service (Canva, Slack, Notion, GitHub) au compte Six.
 * - GET : { configure, relie, compte } ;
 * - POST { retour, natif } : adresse de la page d'autorisation du service (cookie de liaison sur le web) ;
 *   POST { ticket } : fin dans l'app iPhone / Android (ticket reçu par six://auth, à ce compte seulement) ;
 * - DELETE : oublie la connexion.
 */
async function traiter(req: Request, { params }: Contexte) {
  const bloque = await guard(req, true, 'leger');
  if (bloque) return bloque;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connexion à Six requise.');
  // Se déconnecter reste toujours possible ; se connecter et utiliser demandent Plus ou Ultra.
  if (req.method !== 'DELETE') {
    const refus = await refusConnecteurs(req);
    if (refus) return fail(402, refus);
  }
  const nom = (await params).service;
  if (!(nom in SERVICES)) return fail(404, 'Service inconnu.');
  const service = nom as ServiceOAuth;
  const configure = serviceConfigure(service);
  const json = (d: object) => NextResponse.json(d, { headers: { 'cache-control': 'no-store' } });
  try {
    if (req.method === 'GET') {
      if (!configure) return json({ configure: false, relie: false });
      const j = await jetonsDe(u.id, service);
      return json({ configure: true, relie: Boolean(j), compte: j?.compte ?? '' });
    }
    if (req.method === 'DELETE') {
      await oublierService(u.id, service);
      return json({ relie: false });
    }
    if (!configure)
      return fail(503, `${SERVICES[service].nom} n’est pas encore disponible dans Six.`);
    const corps = (await req.json().catch(() => ({}))) as {
      retour?: unknown;
      natif?: unknown;
      ticket?: unknown;
    };
    if (typeof corps.ticket === 'string') {
      const j = prendreTicketService(corps.ticket, u.id, service);
      if (!j) return fail(400, 'Autorisation expirée. Recommencez.');
      await enregistrerService(u.id, service, j);
      return json({ relie: true, compte: j.compte ?? '' });
    }
    const { adresse, cookie } = debutService(
      u.id,
      service,
      cheminRetour(corps.retour),
      corps.natif === true,
    );
    const res = json({ adresse });
    res.cookies.set('six-oauth', cookie, {
      httpOnly: true,
      sameSite: 'lax',
      secure: adresseRetour().startsWith('https:'),
      maxAge: 600,
      path: '/api/oauth/retour',
    });
    return res;
  } catch {
    return fail(503, 'Impossible de joindre le service ou le stockage de Six.');
  }
}

export { traiter as GET, traiter as POST, traiter as DELETE };
