import { NextResponse } from 'next/server';
import { guard, fail } from '@/lib/http';
import { utilisateurDeRequete } from '@/lib/supabase-serveur';
import { gmailConfigure } from '@/lib/gmail-serveur';
import { adresses } from '@/lib/google-outils';
import {
  creerDoc,
  creerSlides,
  envoyerGmail,
  ErreurAcces,
  jetonGoogle,
} from '@/lib/google-serveur';
import { refusConnecteurs } from '@/lib/droits';

/**
 * Actions Google faites APRÈS le clic de la personne sur une carte du chat : envoyer l'e-mail relu depuis son Gmail,
 * créer un Google Doc ou une présentation Google Slides dans son Drive.
 */
type Corps = {
  action?: unknown;
  a?: unknown;
  cc?: unknown;
  objet?: unknown;
  corps?: unknown;
  contenu?: unknown;
  titre?: unknown;
};
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export async function POST(req: Request) {
  const bloque = await guard(req);
  if (bloque) return bloque;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connexion à Six requise.');
  const refus = await refusConnecteurs(req);
  if (refus) return fail(402, refus);
  if (!gmailConfigure) return fail(503, 'La connexion Google doit être configurée sur le serveur.');
  const d = (await req.json().catch(() => ({}))) as Corps;
  try {
    const token = await jetonGoogle(u.id);
    if (!token) return NextResponse.json({ relier: true }, { status: 409 });
    if (d.action === 'gmail') {
      const b = {
        a: texte(d.a, 2000),
        cc: texte(d.cc, 2000),
        objet: texte(d.objet, 300),
        corps: texte(d.corps, 50000),
      };
      if (!adresses(b.a)?.length || (b.cc.trim() && !adresses(b.cc)))
        return fail(400, 'Vérifiez l’adresse du destinataire.');
      if (!b.corps.trim()) return fail(400, 'Le message est vide.');
      await envoyerGmail(token, b);
      return NextResponse.json({ envoye: true });
    }
    if (d.action === 'doc' || d.action === 'slides') {
      const contenu = texte(d.contenu, 100000);
      if (!contenu.trim()) return fail(400, 'Le document est vide.');
      const r =
        d.action === 'doc'
          ? await creerDoc(token, contenu, texte(d.titre, 120))
          : await creerSlides(token, contenu, texte(d.titre, 120));
      return NextResponse.json(r);
    }
    return fail(400, 'Action inconnue.');
  } catch (e) {
    if (e instanceof ErreurAcces) return NextResponse.json({ relier: true }, { status: 409 });
    return fail(502, e instanceof Error ? e.message : 'Google est indisponible.');
  }
}
