import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard, fail, readJson } from '@/lib/http';
import { lienConnecteur, utilisateurDeRequete } from '@/lib/supabase-serveur';
import { lienSupabaseConfigure, ouvrir, sceller } from '@/lib/supabase-lien';
import * as google from '@/lib/gmail-serveur';
import { ressourcesConnecteur } from '@/lib/connecteurs-serveur';
import { refusConnecteurs } from '@/lib/droits';

export const dynamic = 'force-dynamic';
const Service = z.enum(['drive', 'netlify', 'vercel']);
const Jeton = z.object({
  jeton: z
    .string()
    .trim()
    .regex(/^[!-~]{10,512}$/),
});
type Contexte = { params: Promise<{ service: string }> };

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
  const choix = Service.safeParse((await params).service);
  if (!choix.success) return fail(404, 'Connecteur inconnu.');
  const service = choix.data;
  if (!(service === 'drive' ? google.gmailConfigure : lienSupabaseConfigure()))
    return fail(503, 'Ce connecteur doit être configuré sur le serveur.');

  const contexte = `${service}:${u.id}`;
  const reponse = (data: object) =>
    NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });

  try {
    if (req.method === 'DELETE') {
      await lienConnecteur(u.id, service, null);
      return reponse({ relie: false });
    }
    if (req.method === 'POST' && service === 'drive') {
      await lienConnecteur(u.id, service);
      const { adresse, cookie } = google.debutGmail(u.id, service);
      const res = reponse({ adresse });
      res.cookies.set('six-gmail-oauth', cookie, {
        httpOnly: true,
        sameSite: 'lax',
        secure: google.gmailRetour.startsWith('https:'),
        maxAge: 600,
        path: '/api/gmail/retour',
      });
      return res;
    }
    if (req.method === 'POST') {
      const data = Jeton.safeParse(await readJson(req, 2_000));
      if (!data.success) return fail(400, 'Saisissez un jeton d’accès valide.');
      const { jeton } = data.data;
      const ressources = await ressourcesConnecteur(service, jeton);
      if (!ressources) return fail(403, 'Jeton refusé par le service.');
      await lienConnecteur(u.id, service, sceller(jeton, contexte));
      return reponse({ relie: true, ressources });
    }

    const chiffre = await lienConnecteur(u.id, service);
    if (!chiffre) return reponse({ relie: false });
    const jeton =
      service === 'drive'
        ? (
            await google.jetonsGmail({
              grant_type: 'refresh_token',
              refresh_token: google.ouvrir(chiffre, contexte),
            })
          )?.access_token
        : ouvrir(chiffre, contexte);
    const ressources = jeton ? await ressourcesConnecteur(service, jeton) : null;
    return reponse(ressources ? { relie: true, ressources } : { relie: false, expire: true });
  } catch {
    return fail(503, 'Impossible de joindre le service ou le stockage de Six.');
  }
}

export { traiter as GET, traiter as POST, traiter as DELETE };
