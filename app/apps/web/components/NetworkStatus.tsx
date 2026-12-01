'use client';

import { useEffect, useState } from 'react';
import type { EtatReconnexion } from '@/lib/reconnexion';

/** Retire l'ancien service worker PWA et signale les coupures réseau de l'application mobile. */
export function NetworkStatus() {
  const [offline, setOffline] = useState(false);
  // Reconnexion en cours (lib/reconnexion.ts) : « Connexion perdue, nouvelle tentative 3/10… », visible partout.
  const [reco, setReco] = useState<EtatReconnexion | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const ecouter = (e: Event) => {
      const d = (e as CustomEvent<EtatReconnexion>).detail;
      clearTimeout(t);
      if (d.essai > 0) setReco(d);
      else if (d.echec) {
        setReco(d);
        t = setTimeout(() => setReco(null), 6000);
      } else {
        setReco({ essai: 0, max: d.max });
        t = setTimeout(() => setReco(null), 2000);
      }
    };
    window.addEventListener('six-reconnexion', ecouter);
    return () => {
      window.removeEventListener('six-reconnexion', ecouter);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    async function removeLegacyPwa() {
      if (!('serviceWorker' in navigator)) return;
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) =>
            [registration.active, registration.waiting, registration.installing].some(
              (worker) => worker?.scriptURL === new URL('/sw.js', location.origin).href,
            ),
          )
          .map((registration) => registration.unregister()),
      );
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((key) => key === 'six-share' || key.startsWith('six-v'))
            .map((key) => caches.delete(key)),
        );
      }
    }
    void removeLegacyPwa().catch((error: unknown) => {
      console.error("[native-app] impossible de supprimer l'ancien service worker", error);
    });
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const bandeau = reco && (
    <div
      className="six-reconnexion"
      role="status"
      data-etat={reco.echec ? 'echec' : reco.essai ? 'essai' : 'ok'}
    >
      {reco.essai > 0 && <span className="six-reconnexion-rond" aria-hidden="true" />}
      {reco.echec
        ? `Connexion impossible après ${reco.max} tentatives. Vérifiez votre connexion.`
        : reco.essai > 0
          ? `Connexion perdue, nouvelle tentative ${reco.essai}/${reco.max}…`
          : 'Connexion rétablie.'}
    </div>
  );
  if (!offline) return bandeau || null;
  return (
    <>
      {bandeau}
      <div className="demo" role="status" style={{ margin: '8px 16px 0' }}>
        Pas de réseau. Vous pouvez continuer à préparer votre texte, l&apos;analyse reprendra au
        retour du réseau.
      </div>
    </>
  );
}
