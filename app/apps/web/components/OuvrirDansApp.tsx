'use client';

import { useEffect, useState } from 'react';

/**
 * Lien de partage ou de remote ouvert dans le navigateur d'un téléphone : bandeau « Ouvrir dans l'app Six » en haut.
 * iPhone : six://ouvrir?u=… (l'app ouvre cette même page, déjà connectée) ; Android : intent:// avec retour au
 * navigateur si l'app n'est pas installée. Rien dans l'app elle-même ni sur ordinateur.
 */
export function OuvrirDansApp() {
  const [lien, setLien] = useState('');
  useEffect(() => {
    const ua = navigator.userAgent;
    const dansApp = Boolean(
      (
        window as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.(),
    );
    if (dansApp || /; wv\)/.test(ua)) return;
    const ici = new URL(window.location.href);
    ici.searchParams.delete('web');
    if (/iPhone|iPad|iPod/.test(ua)) {
      setLien(`six://ouvrir?u=${encodeURIComponent(ici.toString())}`);
    } else if (/Android/.test(ua)) {
      const retour = new URL(ici);
      retour.searchParams.set('web', '1');
      setLien(
        `intent://${ici.host}${ici.pathname}${ici.search}#Intent;scheme=https;package=com.sevenai.six;` +
          `S.browser_fallback_url=${encodeURIComponent(retour.toString())};end`,
      );
    }
  }, []);
  if (!lien) return null;
  return (
    <a className="ouvrir-app" href={lien}>
      <span>Ouvrir dans l&apos;app Six</span>
    </a>
  );
}
