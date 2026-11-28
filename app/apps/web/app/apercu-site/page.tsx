'use client';

import { useEffect, useState } from 'react';
import { documentApercu } from '@/lib/artefacts';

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
  return page ? (
    <iframe
      title="Aperçu du site créé avec Six"
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={documentApercu(page)}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        border: 0,
        background: '#fff',
      }}
    />
  ) : (
    <p>Aucun site à afficher.</p>
  );
}
