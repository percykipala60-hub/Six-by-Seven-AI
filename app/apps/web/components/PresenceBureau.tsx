'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { estBureau } from '@/lib/plateforme';
import { identifiantAppareil, nomCetAppareil } from '@/lib/securite';
import { lireEnvironnements } from '@/lib/environnements';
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
export function PresenceBureau() {
  const router = useRouter();
  const [qr, setQr] = useState<{ id: string; image: string; code: string } | null>(null);

  useEffect(() => {
    if (!estBureau()) return;
    let fini = false;
    let arreter: (() => void) | undefined;
    let minuterie: ReturnType<typeof setInterval> | undefined;
    const appareil = identifiantAppareil();
    void supabase().then(async (sb) => {
      if (!sb || fini) return;
      const { data } = await sb.auth.getSession();
      if (fini || !data.session) return;
      const signaler = () =>
        void signalerOrdinateur(
          sb,
          appareil,
          nomCetAppareil(),
          // Pas « Auto » : seulement de vrais environnements (dossiers de cet ordinateur, Cloud, GitHub).
          lireEnvironnements()
            .filter((e) => e.id !== 'cloud:auto')
            .map((e) => ({ id: e.id, nom: e.nom })),
        ).catch(() => {});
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
    });
    return () => {
      fini = true;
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
