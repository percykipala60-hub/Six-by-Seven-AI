import { NextResponse } from 'next/server';
import { fail, foreignOrigin } from '@/lib/http';
import { utilise } from '@/lib/quotas';
import {
  abonnements,
  appelant,
  lancementOuvert,
  fenetreLancement,
  limitesGratuites,
  offres,
  packsCredits,
  appleOuvert,
  paiementDisponible,
  premiumEnVeille,
} from '@/lib/premium';
import { etatUsage } from '@/lib/usage-forfait';
import { adminDisponible, lireProfilFacturation, listerPaiements } from '@/lib/supabase-serveur';
import { libelleOffre, numeroRecu } from '@/lib/recu';
import { lireCredits } from '@/lib/credits';

/** État du forfait du compte qui appelle : forfait, offres, limites de session et de semaine, factures. */
export async function GET(req: Request) {
  if (foreignOrigin(req)) return fail(403, 'Requête non autorisée.');
  const a = await appelant(req);
  const veille = premiumEnVeille();
  const [analyses, messages, usage, paiements, credits, profil] = await Promise.all([
    utilise('analyses', a.cle),
    utilise('messages', a.cle),
    etatUsage(a.cle, a.forfait, veille),
    a.utilisateur ? listerPaiements(a.utilisateur.id).catch(() => []) : Promise.resolve([]),
    a.utilisateur ? lireCredits(a.utilisateur.id) : Promise.resolve({ solde: 0, actif: true }),
    a.utilisateur && adminDisponible()
      ? lireProfilFacturation(a.utilisateur.id).catch(() => null)
      : Promise.resolve(null),
  ]);
  const demain = new Date();
  demain.setUTCHours(24, 0, 0, 0);
  return NextResponse.json(
    {
      connecte: Boolean(a.utilisateur),
      premium: a.premium,
      forfait: a.forfait,
      jusquA: a.jusquA?.toISOString() ?? null,
      offres: offres(),
      abonnements: abonnements(),
      lancement: lancementOuvert(),
      lancementFin: lancementOuvert() ? new Date(fenetreLancement()?.fin ?? 0).toISOString() : null,
      limites: limitesGratuites(),
      paiementDisponible: paiementDisponible(),
      apple: appleOuvert(),
      veille,
      usage,
      // Moyen de paiement du dernier achat réussi (aujourd'hui : l'App Store ; la carte arrivera sur le site).
      numeroFiscal: profil?.numero_fiscal || null,
      moyenPaiement: paiements.find((p) => p.statut === 'REUSSI')?.canal ?? null,
      factures: paiements
        .filter((p) => p.statut === 'REUSSI')
        .map((p) => ({
          reference: p.reference,
          numero: numeroRecu(p),
          libelle: libelleOffre(p.offre),
          montant: p.montant,
          devise: p.devise,
          date: p.cree,
        })),
      credits: {
        solde: Math.floor(credits.solde / 10) / 100,
        actif: credits.actif,
        packs: packsCredits(),
      },
      utilise: { analyses, messages },
      remiseAZero: demain.toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
