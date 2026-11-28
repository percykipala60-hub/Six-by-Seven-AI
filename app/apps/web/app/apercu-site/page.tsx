'use client';

import { useEffect, useState } from 'react';
import { documentApercu } from '@/lib/artefacts';

const BANDEAU = 32;

export default function ApercuSite() {
  const [page, setPage] = useState('');
  useEffect(() => {
    function lire() {
      try {
        setPage(decodeURIComponent(location.hash.slice(1)));
      } catch {
        setPage('');
      }
    }
    lire();
    window.addEventListener('hashchange', lire);
    return () => window.removeEventListener('hashchange', lire);
  }, []);
  // Page publique : son contenu vient du lien, pas de Six. Le bandeau le dit, pour qu'un lien piégé ne puisse pas
  // faire passer une fausse page (par exemple une fausse connexion) pour une page de Six.
  return page ? (
    <>
      <p
        role="note"
        style={{
          position: 'fixed',
          inset: '0 0 auto 0',
          height: BANDEAU,
          margin: 0,
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: '#0f1a3a',
          color: '#fff',
          font: "600 12.5px/1.2 -apple-system,'Segoe UI',Roboto,Arial,sans-serif",
          zIndex: 1,
        }}
      >
        Aperçu d’un site créé avec Six · contenu non vérifié : ne saisissez aucun mot de passe ni
        code.
      </p>
      <iframe
        title="Aperçu du site créé avec Six"
        sandbox=""
        referrerPolicy="no-referrer"
        srcDoc={documentApercu(page)}
        style={{
          position: 'fixed',
          inset: `${BANDEAU}px 0 0 0`,
          width: '100%',
          height: `calc(100% - ${BANDEAU}px)`,
          border: 0,
          background: '#fff',
        }}
      />
    </>
  ) : (
    <p>Aucun site à afficher.</p>
  );
}
