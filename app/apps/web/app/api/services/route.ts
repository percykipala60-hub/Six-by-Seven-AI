import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard, fail, readJson } from '@/lib/http';
import { utilisateurDeRequete } from '@/lib/supabase-serveur';
import { jetonsDe, serviceConfigure } from '@/lib/services-oauth';
import { SERVICES, type ServiceOAuth } from '@/lib/services-liste';
import {
  ErreurAccesService,
  creerCanva,
  creerDepot,
  creerNotion,
  envoyerSlack,
} from '@/lib/services-actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const Corps = z.discriminatedUnion('service', [
  z.object({ service: z.literal('canva'), source: z.string().min(2).max(200_000) }),
  z.object({
    service: z.literal('slack'),
    canal: z.string().min(1).max(100),
    texte: z.string().min(1).max(39_000),
  }),
  z.object({ service: z.literal('notion'), contenu: z.string().min(1).max(100_000) }),
  z.object({
    service: z.literal('github'),
    nom: z.string().min(1).max(100),
    description: z.string().max(300).default(''),
    prive: z.boolean().default(true),
    readme: z.string().max(100_000).default(''),
  }),
]);

/**
 * Action sur un service relié, toujours après le clic de la personne sur la carte. 409 { relier: true } quand le
 * compte n'est pas (ou plus) relié : la carte propose alors de le relier, puis relance l'action.
 */
export async function POST(req: Request) {
  const bloque = await guard(req, true, 'leger');
  if (bloque) return bloque;
  const u = await utilisateurDeRequete(req);
  if (!u) return fail(401, 'Connexion à Six requise.');
  const c = Corps.safeParse(await readJson(req, 300_000));
  if (!c.success) return fail(400, 'Demande invalide.');
  const d = c.data;
  const service: ServiceOAuth = d.service;
  if (!serviceConfigure(service))
    return fail(503, `${SERVICES[service].nom} n’est pas encore disponible dans Six.`);
  const relier = () => NextResponse.json({ relier: true }, { status: 409 });
  try {
    const j = await jetonsDe(u.id, service);
    if (!j) return relier();
    const r =
      d.service === 'canva'
        ? await creerCanva(j.access, d.source)
        : d.service === 'slack'
          ? await envoyerSlack(j.access, d.canal, d.texte)
          : d.service === 'notion'
            ? await creerNotion(j.access, d.contenu)
            : await creerDepot(j.access, d.nom, d.description, d.prive, d.readme);
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ErreurAccesService) return relier();
    return fail(502, e instanceof Error ? e.message : `${SERVICES[service].nom} ne répond pas.`);
  }
}
