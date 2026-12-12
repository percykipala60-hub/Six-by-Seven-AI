'use client';

import { useEffect, useRef, useState } from 'react';
import { envoyerCodeRetrait, retirerAppareil, type CibleRetrait } from '@/lib/appareils';

/**
 * Fenêtre « Retirer un appareil » : prouver que c'est bien le titulaire du compte avant de retirer un autre
 * appareil. 1) nous envoyons un code à 6 chiffres à l'adresse du compte ; 2) on le saisit, avec le mot de passe du
 * compte s'il en a un ; 3) l'appareil est retiré (sa session est fermée) et un e-mail d'avis part.
 */
export function RetraitAppareil({
  cible,
  nom,
  onFermer,
}: {
  cible: CibleRetrait;
  /** « Windows · Chrome », ou « tous les autres appareils ». */
  nom: string;
  onFermer: (retire: boolean) => void;
}) {
  const [etape, setEtape] = useState<'envoi' | 'saisie'>('envoi');
  const [motDePasseRequis, setMotDePasseRequis] = useState(false);
  const [code, setCode] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const champCode = useRef<HTMLInputElement>(null);

  // Installé une seule fois (12/12 : refait à chaque rafraîchissement de la page Appareils, il cachait puis
  // remontrait le navigateur intégré ; tout bougeait et le menu « Coller » se refermait avant qu'on le touche).
  const fermer = useRef(onFermer);
  const occupeRef = useRef(occupe);
  useEffect(() => {
    fermer.current = onFermer;
    occupeRef.current = occupe;
  });
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) =>
      e.key === 'Escape' && !occupeRef.current && fermer.current(false);
    document.addEventListener('keydown', surTouche);
    document.documentElement.dataset.recouvre = '';
    return () => {
      delete document.documentElement.dataset.recouvre;
      document.removeEventListener('keydown', surTouche);
    };
  }, []);

  async function envoyer() {
    setOccupe(true);
    setErreur('');
    const r = await envoyerCodeRetrait(cible);
    setOccupe(false);
    if ('erreur' in r) return setErreur(r.erreur);
    setMotDePasseRequis(r.motDePasse === true);
    setEtape('saisie');
    window.setTimeout(() => champCode.current?.focus(), 50);
  }

  async function retirer() {
    setOccupe(true);
    setErreur('');
    const r = await retirerAppareil(cible, code, motDePasseRequis ? motDePasse : undefined);
    setOccupe(false);
    if ('erreur' in r) {
      setErreur(r.erreur);
      if (/expiré|nouveau code/i.test(r.erreur)) {
        setCode('');
        setEtape('envoi');
      }
      return;
    }
    onFermer(true);
  }

  const pret = /^\d{6}$/.test(code) && (!motDePasseRequis || motDePasse.length > 0);

  return (
    <div
      className="confirm-voile"
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && !occupe && onFermer(false)}
    >
      <form
        className="confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="retrait-titre"
        onSubmit={(e) => {
          e.preventDefault();
          if (etape === 'envoi') void envoyer();
          else if (pret) void retirer();
        }}
      >
        <h2 id="retrait-titre">Retirer {nom} ?</h2>
        {etape === 'envoi' ? (
          <p>
            Pour vérifier que c’est bien vous, nous envoyons un code à 6 chiffres à l’adresse e-mail
            du compte. L’appareil retiré sera déconnecté et devra se reconnecter.
          </p>
        ) : (
          <>
            <p>
              Saisissez le code reçu par e-mail
              {motDePasseRequis ? ', puis le mot de passe du compte' : ''}.
            </p>
            <input
              ref={champCode}
              className="confirm-champ confirm-champ-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              maxLength={6}
              aria-label="Code à 6 chiffres"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            {motDePasseRequis && (
              <input
                className="confirm-champ"
                type="password"
                autoComplete="current-password"
                placeholder="Mot de passe du compte"
                aria-label="Mot de passe du compte"
                value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
              />
            )}
            <button
              type="button"
              className="confirm-lien"
              disabled={occupe}
              onClick={() => void envoyer()}
            >
              Renvoyer un code
            </button>
          </>
        )}
        {erreur && (
          <p className="confirm-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="confirm-acts">
          <button
            type="button"
            className="btn ghost"
            onClick={() => onFermer(false)}
            disabled={occupe}
          >
            Annuler
          </button>
          <button
            type="submit"
            className={`btn ${etape === 'envoi' ? 'primary' : 'danger'}`}
            disabled={occupe || (etape === 'saisie' && !pret)}
          >
            {occupe ? 'Un instant…' : etape === 'envoi' ? 'Envoyer le code' : 'Retirer'}
          </button>
        </div>
      </form>
    </div>
  );
}
