'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { estBureau } from '@/lib/plateforme';
import { identifiantAppareil, nomCetAppareil } from '@/lib/securite';
import { lireEnvironnements } from '@/lib/environnements';
import { avecDossier } from '@/lib/recuperer';
import { SEPARATEUR, servirDemandes } from '@/lib/remote-espace';
import {
  ecouterDemandes,
  lienAppairage,
  signalerOrdinateur,
  type DemandeOrdinateur,
} from '@/lib/ordinateurs';

/**
 * App de bureau seulement : l'ordinateur se signale au compte (nom, environnements) chaque minute, et répond aux
 * téléphones du compte. « qr » : affiche un grand code QR à scanner ; « tache » : ouvre la tâche dans Cosinus.
 */
/** Cette page est une fenêtre cachée de l'app de bureau (elle traite une discussion du téléphone). */
function estTravailleur(): boolean {
  return Boolean(
    (window as unknown as { sixBureau?: { travailleur?: boolean } }).sixBureau?.travailleur,
  );
}

export function PresenceBureau() {
  const router = useRouter();
  const [qr, setQr] = useState<{ id: string; image: string; code: string } | null>(null);

  // Fichiers de l'ordinateur demandés par un téléphone du compte : envoyés quelle que soit la discussion affichée.
  useEffect(() => {
    if (!estBureau() || estTravailleur()) return;
    let fini = false;
    let occupe = false;
    const t = setInterval(() => {
      if (fini || occupe) return;
      occupe = true;
      const locaux = lireEnvironnements()
        .filter((e) => e.type !== 'cloud' && e.dossiers[0])
        .map((e) => e.dossiers[0]);
      void servirDemandes('', async (demande) => {
        const i = demande.indexOf(SEPARATEUR);
        // « dossier|chemin » ; une ancienne demande sans dossier est cherchée dans chaque environnement.
        const essais =
          i > 0
            ? locaux.includes(demande.slice(0, i))
              ? [[demande.slice(0, i), demande.slice(i + 1)]]
              : []
            : locaux.map((d) => [d, demande]);
        for (const [dossier, chemin] of essais) {
          const r = await fetch(avecDossier(dossier, { f: chemin }), { cache: 'no-store' }).catch(
            () => null,
          );
          if (r?.ok) return await r.blob();
        }
        return null;
      })
        .catch(() => {})
        .finally(() => {
          occupe = false;
        });
    }, 3000);
    return () => {
      fini = true;
      clearInterval(t);
    };
  }, []);

  // Un téléphone a écrit dans une discussion qui n'est pas ouverte ici : on l'ouvre pour que Six la traite (sauf si
  // Six travaille déjà sur la discussion affichée ; il la reprendra ensuite).
  useEffect(() => {
    if (!estBureau() || estTravailleur()) return;
    let fini = false;
    // Une discussion déjà ouverte pour cette raison n'est pas rouverte avant 2 minutes (pas de va-et-vient).
    const essais = new Map<string, number>();
    const verifier = async () => {
      const html = document.documentElement;
      if (fini || html.hasAttribute('data-six-occupe')) return;
      const sb = await supabase();
      if (!sb) return;
      const { data: remotes } = await sb
        .from('six_remotes')
        .select('discussion,lien')
        .eq('public_lecture', false);
      const liste = (remotes ?? []) as { discussion: string; lien: string }[];
      if (!liste.length) return;
      const { data: attente } = await sb
        .from('six_remote_envois')
        .select('lien')
        .eq('etat', 'attente')
        .in(
          'lien',
          liste.map((r) => r.lien),
        )
        .limit(1);
      const lien = (attente as { lien: string }[] | null)?.[0]?.lien;
      const discussion = liste.find((r) => r.lien === lien)?.discussion;
      if (!discussion || fini || html.dataset.remoteOuverte === discussion) return;
      if (html.hasAttribute('data-six-occupe')) return;
      if (Date.now() - (essais.get(discussion) ?? 0) < 120_000) return;
      essais.set(discussion, Date.now());
      const chemin = `/cosinus?c=${encodeURIComponent(discussion)}`;
      const pont = (
        window as unknown as {
          sixBureau?: { travailArrierePlan?: (c: string) => Promise<boolean> };
        }
      ).sixBureau;
      // Traitée dans une fenêtre cachée : la personne garde ce qu'elle regarde ; sinon (ancienne app), on l'ouvre.
      if (pont?.travailArrierePlan) {
        if (!(await pont.travailArrierePlan(chemin).catch(() => false))) router.push(chemin);
      } else router.push(chemin);
    };
    const t = setInterval(() => void verifier().catch(() => {}), 5000);
    return () => {
      fini = true;
      clearInterval(t);
    };
  }, [router]);

  useEffect(() => {
    if (!estBureau() || estTravailleur()) return;
    let fini = false;
    let arreter: (() => void) | undefined;
    let minuterie: ReturnType<typeof setInterval> | undefined;
    const appareil = identifiantAppareil();
    let ecouteAuth: (() => void) | undefined;
    void supabase().then(async (sb) => {
      if (!sb || fini) return;
      // Le compte peut se connecter APRÈS l'ouverture de l'app : l'ordinateur se signale dès la connexion (et
      // s'arrête à la déconnexion), sans attendre un redémarrage.
      const arreterSignal = () => {
        arreter?.();
        arreter = undefined;
        if (minuterie) clearInterval(minuterie);
        minuterie = undefined;
      };
      const demarrer = () => {
        if (fini || minuterie) return;
        const signaler = () =>
          void signalerOrdinateur(
            sb,
            appareil,
            nomCetAppareil(),
            // Pas « Auto » : seulement de vrais environnements (dossiers de cet ordinateur, Cloud, GitHub).
            lireEnvironnements()
              .filter((e) => e.id !== 'cloud:auto')
              .map((e) => ({ id: e.id, nom: e.nom })),
          ).catch((e) => console.warn(e));
        signaler();
        minuterie = setInterval(signaler, 60_000);
        arreter = ecouterDemandes(sb, appareil, (d: DemandeOrdinateur) => {
          if (d.genre === 'qr') {
            if (d.etat !== 'attente' || !d.code || new Date(d.expire).getTime() < Date.now()) {
              setQr((q) => (q?.id === d.id ? null : q));
              return;
            }
            const code = d.code;
            void import('qrcode').then(async ({ default: QRCode }) => {
              const image = await QRCode.toDataURL(
                lienAppairage(window.location.origin, d.id, code),
                {
                  margin: 1,
                  width: 600,
                  errorCorrectionLevel: 'M',
                },
              );
              if (!fini) setQr({ id: d.id, image, code });
            });
          } else if (d.genre === 'tache' && d.etat === 'attente') {
            void sb.from('six_ordinateur_demandes').update({ etat: 'pris' }).eq('id', d.id);
            const env = d.donnees.environnement ?? '';
            router.push(
              `/cosinus?${env ? `e=${encodeURIComponent(env)}&` : ''}tache=${encodeURIComponent(d.id)}`,
            );
          }
        });
      };
      const { data } = await sb.auth.getSession();
      if (fini) return;
      if (data.session) demarrer();
      // Jamais d'appel à Supabase DANS l'écouteur (il bloquerait la connexion, avertissement de supabase-js) :
      // on le fait juste après, hors de l'écouteur.
      const { data: abonnement } = sb.auth.onAuthStateChange((_evenement, session) => {
        setTimeout(() => (session ? demarrer() : arreterSignal()), 0);
      });
      ecouteAuth = () => abonnement.subscription.unsubscribe();
    });
    return () => {
      fini = true;
      ecouteAuth?.();
      arreter?.();
      if (minuterie) clearInterval(minuterie);
    };
  }, [router]);

  // Le code expire au bout de 3 minutes : on le retire de l'écran.
  useEffect(() => {
    if (!qr) return;
    const t = setTimeout(() => setQr(null), 180_000);
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQr(null);
    };
    window.addEventListener('keydown', echap);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', echap);
    };
  }, [qr]);

  // Au premier plan : le navigateur intégré (vue native) se cache tant que le code est affiché.
  useEffect(() => {
    if (!qr) return;
    const html = document.documentElement;
    html.dataset.recouvre = '';
    return () => {
      delete html.dataset.recouvre;
    };
  }, [qr]);

  if (!qr) return null;
  return (
    <div
      className="appairage-voile"
      role="dialog"
      aria-modal="true"
      aria-label="Ajouter un téléphone"
    >
      <div className="appairage-carte">
        <h2>Scannez ce code avec votre téléphone</h2>
        <p>Il pourra utiliser Cosinus à travers cet ordinateur.</p>
        {/* Image du code fabriquée ici par la bibliothèque qrcode, à partir de notre propre lien. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- image locale (data:), pas d'optimisation utile */}
        <img className="appairage-qr" src={qr.image} alt="Code QR à scanner" />
        <p className="appairage-code">
          Ou tapez le code <strong>{qr.code.replace(/(\d{3})(\d{3})/, '$1 $2')}</strong>
        </p>
        <button type="button" onClick={() => setQr(null)}>
          Fermer
        </button>
      </div>
    </div>
  );
}
