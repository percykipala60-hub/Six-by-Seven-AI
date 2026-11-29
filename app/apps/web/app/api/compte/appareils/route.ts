import { NextResponse } from 'next/server';
import { fail, guard, readJson } from '@/lib/http';
import { appareilsRetirables, peutRetirer } from '@/lib/droits-appareils';
import {
  creerCodeRetrait,
  echecRetrait,
  lireJetonsAppareils,
  lireRetraits,
  lireVus,
  noterRetrait,
  noterVu,
  oublierCodeRetrait,
  verifierCodeRetrait,
} from '@/lib/appareils-serveur';
import { composerAvisRetrait, composerCodeRetrait, envoyerParResend } from '@/lib/emails-auth';
import {
  adminDisponible,
  compteAMotDePasse,
  deconnecterAppareil,
  listerAppareils,
  listerMesAppareils,
  presenceOrdinateurs,
  sessionDuJeton,
  sessionsDesAppareils,
  supprimerOrdinateur,
  utilisateurDeRequete,
  verifierMotDePasse,
} from '@/lib/supabase-serveur';

/**
 * Appareils connectés au compte (Réglages → Appareils connectés). Tous les appareils sont égaux.
 * GET ?appareil=… : les appareils encore connectés (un appareil déconnecté disparaît), « vu à », jetons du mois.
 * POST ?appareil=… { action: 'code', cible | tous } : envoie un code à 6 chiffres à l'adresse du compte.
 * POST ?appareil=… { action: 'retirer', cible | tous, code, motDePasse? } : retire (session supprimée, ordinateur
 *   retiré de la liste), seulement avec le bon code et, si le compte en a un, le bon mot de passe ; e-mail d'avis.
 * Un appareil ne se retire jamais lui-même (il se déconnecte). L'appareil qui demande n'est reconnu que si sa
 * session est bien celle enregistrée pour lui (pas d'usurpation).
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const APPAREIL = /^[A-Za-z0-9_-]{8,64}$/;
const SANS_CACHE = { 'cache-control': 'no-store' };

/** Le compte, la liste de ses appareils, et l'appareil qui fait la demande (vérifié par sa session). */
async function contexte(req: Request) {
  const u = await utilisateurDeRequete(req);
  if (!u) return null;
  const jeton = /^Bearer\s+(\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  const demande = new URL(req.url).searchParams.get('appareil') ?? '';
  const [liste, sessions] = await Promise.all([listerAppareils(u.id), sessionsDesAppareils(u.id)]);
  const session = sessionDuJeton(jeton);
  const moi =
    APPAREIL.test(demande) && session && sessions.get(demande) === session ? demande : null;
  return { u, liste, moi };
}

/** La plus récente de plusieurs dates ISO (les absentes sont ignorées). */
const plusRecente = (...dates: (string | undefined)[]) =>
  dates
    .filter((d): d is string => typeof d === 'string' && !Number.isNaN(Date.parse(d)))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];

export async function GET(req: Request) {
  const blocked = await guard(req, false, 'leger');
  if (blocked) return blocked;
  // Sans clé d'administration (serveur local, par exemple) : la liste reste visible, en lecture seule.
  if (!adminDisponible()) {
    try {
      const jeton = /^Bearer\s+(\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
      const liste = await listerMesAppareils(jeton);
      return NextResponse.json(
        {
          appareils: liste
            .filter((a) => a.connecte)
            .map((a) => ({ ...a, vu: a.derniere_connexion, jetons: 0, retirable: false })),
          moi: null,
          retraits: [],
        },
        { headers: SANS_CACHE },
      );
    } catch {
      return fail(503, 'La liste des appareils est indisponible pour le moment.');
    }
  }
  try {
    const c = await contexte(req);
    if (!c) return fail(401, 'Connexion requise.');
    if (c.moi) await noterVu(c.u.id, c.moi);
    const [vus, ordinateurs, jetons, retraits] = await Promise.all([
      lireVus(c.u.id),
      presenceOrdinateurs(c.u.id).catch(() => new Map<string, string>()),
      lireJetonsAppareils(c.u.id),
      lireRetraits(c.u.id),
    ]);
    return NextResponse.json(
      {
        appareils: c.liste
          .filter((a) => a.connecte || a.appareil === c.moi)
          .map((a) => ({
            ...a,
            vu: plusRecente(vus[a.appareil], ordinateurs.get(a.appareil), a.derniere_connexion),
            jetons: jetons[a.appareil] ?? 0,
            retirable: peutRetirer(c.liste, c.moi, a.appareil),
          })),
        moi: c.moi,
        retraits,
      },
      { headers: SANS_CACHE },
    );
  } catch {
    return fail(503, 'La liste des appareils est indisponible pour le moment.');
  }
}

/** Ancienne déconnexion sans preuve : refusée (une ancienne version de l'app la demanderait encore). */
export async function DELETE() {
  return fail(
    403,
    'Pour retirer un appareil, mettez Six à jour : un code envoyé par e-mail est maintenant demandé.',
  );
}

type Corps = {
  action?: unknown;
  cible?: unknown;
  tous?: unknown;
  code?: unknown;
  motDePasse?: unknown;
};

export async function POST(req: Request) {
  const blocked = await guard(req, false, 'leger');
  if (blocked) return blocked;
  if (!adminDisponible())
    return fail(503, 'La gestion des appareils est indisponible pour le moment.');
  const b = ((await readJson(req, 4_000)) ?? {}) as Corps;
  const action = b.action === 'code' || b.action === 'retirer' ? b.action : null;
  const tous = b.tous === true;
  const cible = typeof b.cible === 'string' ? b.cible : '';
  if (!action) return fail(400, 'Demande invalide.');
  if (!tous && !APPAREIL.test(cible)) return fail(400, 'Appareil invalide.');
  try {
    const c = await contexte(req);
    if (!c) return fail(401, 'Connexion requise.');
    if (!c.moi)
      return fail(403, 'Cet appareil n’est pas reconnu. Déconnectez-vous puis reconnectez-vous.');
    const cibles = tous ? appareilsRetirables(c.liste, c.moi) : [cible];
    if (!cibles.length) return fail(400, 'Aucun autre appareil à retirer.');
    if (cibles.includes(c.moi))
      return fail(
        403,
        'Un appareil ne peut pas se retirer lui-même : utilisez « Se déconnecter ».',
      );
    if (cibles.some((x) => !peutRetirer(c.liste, c.moi, x)))
      return fail(404, 'Cet appareil n’est plus connecté au compte.');
    const nom = (id: string) => c.liste.find((a) => a.appareil === id)?.nom || 'Appareil';
    const motDePasseRequis = await compteAMotDePasse(
      c.u.id,
      c.liste.map((a) => a.methode),
    );

    if (action === 'code') {
      if (!c.u.email) return fail(400, 'Ce compte n’a pas d’adresse e-mail pour recevoir le code.');
      const code = await creerCodeRetrait(c.u.id, c.moi, cibles);
      if (!code) return fail(429, 'Trop de codes demandés. Réessayez dans une heure.');
      const cle = (process.env.RESEND_API_KEY ?? '').trim();
      const mail = composerCodeRetrait({
        cible: tous ? `${cibles.length} appareils` : nom(cibles[0]),
        depuis: nom(c.moi),
        code,
      });
      if (cle) {
        if (!(await envoyerParResend(cle, c.u.email, mail.objet, mail.html)))
          return fail(503, 'Le code n’a pas pu être envoyé. Réessayez dans un instant.');
      } else if (process.env.NODE_ENV !== 'production') {
        console.info(`[appareils] code de retrait (essai local, pas d'envoi d'e-mail) : ${code}`);
      } else return fail(503, 'L’envoi d’e-mails est indisponible pour le moment.');
      return NextResponse.json({ ok: true, motDePasse: motDePasseRequis }, { headers: SANS_CACHE });
    }

    // action === 'retirer'
    const code = typeof b.code === 'string' ? b.code.trim() : '';
    const motDePasse = typeof b.motDePasse === 'string' ? b.motDePasse : '';
    if (motDePasseRequis && !motDePasse) return fail(400, 'Le mot de passe du compte est demandé.');
    const verdict = await verifierCodeRetrait(c.u.id, c.moi, cibles, code);
    if (verdict === 'absent') return fail(400, 'Ce code a expiré. Demandez-en un nouveau.');
    if (verdict === 'epuise') return fail(429, 'Trop d’essais. Demandez un nouveau code.');
    if (verdict === 'faux') return fail(400, 'Code incorrect.');
    if (motDePasseRequis && !(await verifierMotDePasse(c.u.email, motDePasse))) {
      await echecRetrait(c.u.id);
      return fail(400, 'Mot de passe incorrect.');
    }
    await oublierCodeRetrait(c.u.id);
    await Promise.all(
      cibles.map(async (x) => {
        await deconnecterAppareil(c.u.id, x);
        await supprimerOrdinateur(c.u.id, x).catch(() => {});
      }),
    );
    const quand = new Date();
    const noms = cibles.map(nom);
    await noterRetrait(c.u.id, { quand: quand.toISOString(), cibles: noms, depuis: nom(c.moi) });
    const cle = (process.env.RESEND_API_KEY ?? '').trim();
    if (cle && c.u.email) {
      const avis = composerAvisRetrait({ cibles: noms, depuis: nom(c.moi), quand });
      void envoyerParResend(cle, c.u.email, avis.objet, avis.html).catch(() => {});
    }
    return NextResponse.json({ ok: true, retires: cibles.length }, { headers: SANS_CACHE });
  } catch {
    return fail(503, 'Le retrait de l’appareil est impossible pour le moment.');
  }
}
