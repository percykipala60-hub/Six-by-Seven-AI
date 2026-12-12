'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';

export interface Demande {
  titre: string;
  texte: string;
  action: string; // libellé du bouton qui confirme (« Effacer », « Se déconnecter »…)
  danger?: boolean; // action qu'on ne peut pas rattraper : bouton rouge
  onConfirmer: () => void | Promise<void>;
  /** Fermée sans confirmer (Annuler, Échap, clic à côté). */
  onAnnuler?: () => void;
  /** Code à montrer tel quel (un script SQL, par exemple). */
  code?: string;
}

/**
 * Fenêtre de confirmation dans l'app, pour les gestes qu'on ne peut pas rattraper (effacer, se déconnecter).
 * Remplace window.confirm, bloqué dans certaines vues web et peu lisible sur téléphone.
 * Usage : const [demande, demander] = useConfirmer(); … demander({ … }); … {demande}
 */
export function useConfirmer(): [React.ReactNode, (d: Demande) => void] {
  const [d, setD] = useState<Demande | null>(null);
  return [
    // Rendue sur la page elle-même (portail), jamais dans le volet ou le menu qui l'a demandée : sinon un parent
    // transformé (volet du téléphone) la coupe. Toujours au premier plan.
    d
      ? createPortal(
          <Confirmer
            demande={d}
            onFermer={(confirme) => {
              if (!confirme) d.onAnnuler?.();
              setD(null);
            }}
          />,
          document.body,
        )
      : null,
    setD,
  ];
}

function Confirmer({
  demande,
  onFermer,
}: {
  demande: Demande;
  onFermer: (confirme?: boolean) => void;
}) {
  const annuler = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  // Installé une seule fois, même si la page parente se rafraîchit (sinon le focus sautait et l'écran bougeait).
  const fermer = useRef(onFermer);
  useEffect(() => {
    fermer.current = onFermer;
  });
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    annuler.current?.focus(); // le choix sûr reçoit le focus
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && fermer.current(false);
    document.addEventListener('keydown', surTouche);
    // Le navigateur natif de l'app de bureau se cache tant que la fenêtre est ouverte (sinon il passe devant).
    document.documentElement.dataset.recouvre = '';
    return () => {
      delete document.documentElement.dataset.recouvre;
      document.removeEventListener('keydown', surTouche);
      avant?.focus?.();
    };
  }, []);

  async function confirmer() {
    setBusy(true);
    try {
      await demande.onConfirmer();
    } finally {
      setBusy(false);
      onFermer(true);
    }
  }

  return (
    <div
      className="confirm-voile"
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && !busy && onFermer(false)}
    >
      <div
        className="confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-titre"
        aria-describedby="confirm-texte"
      >
        <h2 id="confirm-titre">{demande.titre}</h2>
        <p id="confirm-texte">{demande.texte}</p>
        {demande.code && <pre className="confirm-code">{demande.code}</pre>}
        <div className="confirm-acts">
          <button
            ref={annuler}
            className="btn ghost"
            onClick={() => onFermer(false)}
            disabled={busy}
          >
            Annuler
          </button>
          <button
            className={`btn ${demande.danger ? 'danger' : 'primary'}`}
            onClick={() => void confirmer()}
            disabled={busy}
          >
            {busy ? 'Un instant…' : demande.action}
          </button>
        </div>
      </div>
    </div>
  );
}
