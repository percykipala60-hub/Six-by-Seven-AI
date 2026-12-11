import { NextResponse } from 'next/server';
import { z } from 'zod';
import { callAI } from '@/lib/ai';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { autoriserDemande, depenserCredits, noterUsage } from '@/lib/credits';
import { coutDemande } from '@/lib/forfaits';
import { fail, guard, providerFail, readJson } from '@/lib/http';
import { mesurerJetons, surCoutDemande } from '@/lib/jetons-serveur';
import { appelant } from '@/lib/premium';
import {
  CONSIGNE_REEXPLIQUER,
  COURS_MAX,
  FichesSchema,
  FlashcardsSchema,
  GuideSchema,
  QuizSchema,
  ReexplicationSchema,
  TITRE_MAX,
  consigneOutil,
  demandeOutil,
  extraireJson,
} from '@/lib/reviso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Six Reviso : fiches de cours, flashcards, quiz ou apprentissage guidé tirés du cours d'un carnet, et
 * réexplication d'une étape mal comprise. Le carnet reste chez l'élève (téléphone ou compte) : seul le texte du
 * cours passe ici, le temps de la demande, et rien n'en est gardé.
 */
const Corps = z.discriminatedUnion('action', [
  z.object({
    action: z.enum(['fiches', 'flashcards', 'quiz', 'guide']),
    titre: z.string().trim().max(TITRE_MAX),
    matiere: z.string().trim().max(TITRE_MAX),
    cours: z
      .string()
      .trim()
      .min(20)
      .max(COURS_MAX + 200),
    consigne: z.string().trim().max(400).optional(),
  }),
  z.object({
    action: z.literal('reexpliquer'),
    titre: z.string().trim().max(TITRE_MAX),
    matiere: z.string().trim().max(TITRE_MAX),
    etape: z.object({ titre: z.string().max(400), explication: z.string().max(2400) }),
    cours: z.string().trim().max(8000).optional(),
  }),
]);

const SCHEMAS = {
  fiches: FichesSchema,
  flashcards: FlashcardsSchema,
  quiz: QuizSchema,
  guide: GuideSchema,
  reexpliquer: ReexplicationSchema,
} as const;

const JETONS = {
  fiches: 3500,
  flashcards: 3000,
  quiz: 3500,
  guide: 3500,
  reexpliquer: 900,
} as const;

async function traiter(req: Request) {
  const bloque = await guard(req, true);
  if (bloque) return bloque;
  // Un cours de 40 000 caractères, chacun pouvant être échappé sur six octets dans le JSON.
  const brut = await readJson(req, 300_000);
  if (!brut) return fail(400, 'Cours illisible ou trop long. Raccourcissez-le.');
  const p = Corps.safeParse(brut);
  if (!p.success)
    return fail(
      400,
      'Ajoutez d’abord un cours un peu plus long à ce carnet (texte, PDF ou photo).',
    );
  const c = p.data;
  const a = await appelant(req);
  // Même forfait que le Chat : limites de session et de semaine, puis crédits d'utilisation.
  const acces = await autoriserDemande(a);
  if (!acces.ok) return fail(402, acces.message);
  const payeur = acces.credits ? a.utilisateur : null;
  surCoutDemande((entree, sortie, modele, brutEntree) => {
    const cout = coutDemande(modele, entree, sortie, brutEntree);
    void (payeur ? depenserCredits(payeur.id, cout) : noterUsage(a, cout));
  });

  const [systeme, demande] =
    c.action === 'reexpliquer'
      ? [
          CONSIGNE_REEXPLIQUER,
          [
            `Matière : ${c.matiere || 'non précisée'}`,
            `Étape mal comprise : ${c.etape.titre}`,
            `Explication déjà donnée :\n${c.etape.explication}`,
            c.cours ? `Extrait du cours :\n"""\n${c.cours}\n"""` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        ]
      : [consigneOutil(c.action), demandeOutil(c)];

  const schema = SCHEMAS[c.action];
  try {
    // Deux essais : un modèle renvoie parfois un JSON incomplet ; le second essai le lui rappelle.
    for (let essai = 0; essai < 2; essai++) {
      const texte = await callAI(
        'redaction',
        systeme,
        essai
          ? `${demande}\n\nRappel : réponds seulement par l'objet JSON demandé, complet et valide.`
          : demande,
        JETONS[c.action],
        a.illimite,
      );
      const r = schema.safeParse(extraireJson(texte));
      if (r.success) return NextResponse.json(r.data, { headers: { 'Cache-Control': 'no-store' } });
    }
    return fail(502, 'Six n’a pas réussi à préparer ce contenu. Réessayez dans un instant.');
  } catch (e) {
    return providerFail(e);
  }
}

export function POST(req: Request) {
  return mesurerJetons(() => traiter(req), surJetonsAppareil(req));
}
