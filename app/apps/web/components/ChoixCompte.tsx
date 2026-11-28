'use client';
import { useEffect, useState } from 'react';
import { profilsBureau } from '@/lib/profils-bureau';
import { Icon } from './Icon';
import { Flottant } from './Flottant';

/** Initiale d'un compte (pastille ronde), à partir de son adresse ou de son nom. */
function initiale(nom: string): string {
  return (nom.trim()[0] ?? '?').toUpperCase();
}

/** App de bureau : les autres comptes Six ouverts sur ce PC, pour passer de l'un à l'autre. */
export function ChoixCompte() {
  const [liste, setListe] = useState<{ id: string; nom: string }[]>();
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    void profilsBureau()
      ?.liste()
      .then(setListe)
      .catch(() => setErreur('Comptes indisponibles.'));
  }, []);
  const pont = profilsBureau();
  if (!pont || !liste) return null;
  const agir = (action: Promise<void>) =>
    void action.catch(() => setErreur('Changement de compte impossible.'));
  return (
    <details data-menu className="comptes-pc" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary className="menu-compte-el">
        <Icon name="user" size={18} stroke={1.75} />
        <span className="menu-compte-libelle">Changer de compte</span>
        <Icon name="chevron" size={14} stroke={2} />
      </summary>
      {ouvert && (
        <Flottant vers="bas" className="comptes-pc-liste">
          {liste.map((p) => (
            <button
              type="button"
              className="menu-compte-el"
              key={p.id}
              onClick={() => agir(pont.choisir(p.id))}
            >
              <span className="comptes-pc-pastille" aria-hidden="true">
                {initiale(p.nom)}
              </span>
              <span className="menu-compte-libelle">{p.nom}</span>
            </button>
          ))}
          <button type="button" className="menu-compte-el" onClick={() => agir(pont.ajouter())}>
            <span className="comptes-pc-pastille comptes-pc-ajout" aria-hidden="true">
              <Icon name="plus" size={14} stroke={2} />
            </span>
            <span className="menu-compte-libelle">Ajouter un compte</span>
          </button>
          <button
            type="button"
            className="menu-compte-el comptes-pc-danger"
            onClick={() => agir(pont.toutQuitter())}
          >
            <Icon name="logout" size={16} stroke={1.8} />
            <span className="menu-compte-libelle">Déconnecter tous les comptes</span>
          </button>
          {erreur && (
            <p role="alert" className="comptes-pc-erreur">
              {erreur}
            </p>
          )}
        </Flottant>
      )}
    </details>
  );
}
