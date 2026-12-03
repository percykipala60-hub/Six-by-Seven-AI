'use client';

import { copierTexte } from '@/lib/presse-papiers';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from './Icon';
import type { Artefact } from '@/lib/artefacts';
import type { ChatMessage, UsageJetons } from '@/lib/types';
import { contexteDe, jetonsCourts } from '@/lib/contexte-session';
import type { EtatRemote } from './RemoteDiscussion';

const CLE_SESSION = 'six-session-ouverte';

/** Ferme un menu au clic dehors ou avec Échap. */
function useFermeture(ouvert: boolean, boite: RefObject<HTMLElement | null>, fermer: () => void) {
  useEffect(() => {
    if (!ouvert) return;
    const surClic = (e: PointerEvent) => {
      if (!boite.current?.contains(e.target as Node)) fermer();
    };
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fermer();
    };
    window.addEventListener('pointerdown', surClic);
    window.addEventListener('keydown', surTouche);
    return () => {
      window.removeEventListener('pointerdown', surClic);
      window.removeEventListener('keydown', surTouche);
    };
  }, [ouvert, boite, fermer]);
}

/**
 * Panneau de session : un bouton en haut à droite ouvre un petit menu avec
 * l'environnement, le remote, le contexte utilisé, les fichiers livrés et ce qui tourne encore.
 */
export function PanneauSession({
  environnement,
  dossier,
  cloud,
  usage,
  sorties,
  occupe,
  enFile,
  onOuvrirSortie,
  remote,
  cosinus,
  messages = [],
  modele,
  depot,
}: {
  /** Messages de la discussion et dernier modèle : pour le détail du contexte. */
  messages?: ChatMessage[];
  modele?: string;
  /** Cloud relié à GitHub : « propriétaire/dépôt ». */
  depot?: string;
  environnement?: string;
  dossier?: string;
  cloud?: boolean;
  usage?: UsageJetons;
  sorties: Artefact[];
  occupe: boolean;
  enFile: number;
  onOuvrirSortie: (nom: string) => void;
  remote: EtatRemote;
  /** Cosinus montre l'environnement ; le Chat n'en a pas. */
  cosinus: boolean;
}) {
  // Grand écran : panneau fixé à droite de l'écran de base, ouvert ou fermé d'une fois sur l'autre.
  // Petit écran : menu sous le bouton, qui se ferme en cliquant ailleurs.
  const [ouvert, setOuvert] = useState(false);
  const [ancre, setAncre] = useState(false);
  const [options, setOptions] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grand = window.matchMedia('(min-width: 1280px)');
    const suivre = () => setAncre(grand.matches);
    suivre();
    if (grand.matches && localStorage.getItem(CLE_SESSION) === '1') setOuvert(true);
    grand.addEventListener('change', suivre);
    return () => grand.removeEventListener('change', suivre);
  }, []);
  useEffect(() => {
    if (ancre) localStorage.setItem(CLE_SESSION, ouvert ? '1' : '0');
    const html = document.documentElement;
    if (ancre && ouvert) html.dataset.session = '';
    else delete html.dataset.session;
    return () => {
      delete html.dataset.session;
    };
  }, [ancre, ouvert]);
  useFermeture(ouvert && !ancre, boite, () => setOuvert(false));
  // App de bureau : le bouton « Session » est dans la barre du haut de la fenêtre ; elle l'ouvre et montre son état.
  useEffect(() => {
    const commande = (e: Event) => {
      if ((e as CustomEvent<{ type?: string }>).detail?.type === 'session') setOuvert((o) => !o);
    };
    window.addEventListener('six-bureau', commande);
    return () => window.removeEventListener('six-bureau', commande);
  }, []);
  useEffect(() => {
    const pont = (window as unknown as { sixBureau?: { signaler?: (e: object) => void } })
      .sixBureau;
    pont?.signaler?.({ session: ouvert });
    return () => pont?.signaler?.({ session: false });
  }, [ouvert]);

  const jetons = usage ? usage.entree + usage.sortie : 0;
  const court = (chemin: string) =>
    chemin.length > 34 ? chemin.slice(0, 12) + '…' + chemin.slice(-18) : chemin;
  const nomDossier = dossier ? dossier.split(/[\\/]/).filter(Boolean).pop() : undefined;
  const ctx = contexteDe(messages, modele);

  return (
    <div className="volet-boutons session-boite" ref={boite}>
      <button
        type="button"
        className="volet-bouton"
        aria-expanded={ouvert}
        aria-pressed={ancre ? ouvert : undefined}
        aria-label="Session"
        title="Session"
        onClick={() => setOuvert((o) => !o)}
      >
        <Icon name="liste" size={19} stroke={1.8} />
      </button>
      {ouvert && (
        <div
          className={'session-panneau' + (ancre ? ' session-ancre' : '')}
          role={ancre ? 'complementary' : 'dialog'}
          aria-label="Session"
        >
          {cosinus && (
            <section>
              <h3>Environnement</h3>
              {cosinus && (
                <>
                  <p>
                    <Icon name="ordinateur" size={16} stroke={1.8} />
                    <span>{environnement || 'Sans environnement'}</span>
                  </p>
                  <p title={dossier}>
                    <Icon name="file" size={16} stroke={1.8} />
                    <span>
                      {cloud ? (
                        'Fichiers du compte (cloud)'
                      ) : dossier ? (
                        <>
                          {nomDossier}
                          <span className="session-chemin"> · {court(dossier)}</span>
                        </>
                      ) : (
                        'Aucun dossier'
                      )}
                    </span>
                  </p>
                  {depot && (
                    <p title={depot}>
                      <Icon name="partager" size={16} stroke={1.8} />
                      <span>GitHub · {depot}</span>
                    </p>
                  )}
                </>
              )}
              {cosinus && (
                <>
                  {/* Pilotage à distance (ex-« Sur mes téléphones », 03/12) : interrupteur — bleu seulement quand la discussion est vraiment visible sur les téléphones. */}
                  <div className="session-remote">
                    <Icon name="phone" size={16} stroke={1.8} />
                    <span title="Suivre et piloter cette discussion depuis votre téléphone">
                      Pilotage à distance
                    </span>
                    <button
                      type="button"
                      role="switch"
                      className="session-interrupteur"
                      aria-checked={remote.visible}
                      aria-label={
                        remote.visible
                          ? 'Arrêter le pilotage à distance'
                          : 'Activer le pilotage à distance'
                      }
                      disabled={remote.occupe || !remote.possible}
                      onClick={() => void remote.montrer(!remote.visible)}
                    />
                  </div>
                  {/* Lien de partage : pour d'autres personnes (lecture seule, écriture pour les adresses autorisées). */}
                  <div className="session-remote">
                    <Icon name="partager" size={16} stroke={1.8} />
                    <span>Lien de partage</span>
                    <button
                      type="button"
                      className="session-plus"
                      aria-expanded={options}
                      aria-label="Personnes autorisées à écrire"
                      title="Personnes autorisées à écrire"
                      onClick={() => setOptions((o) => !o)}
                    >
                      <Icon name="points" size={16} stroke={2.4} />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      className="session-interrupteur"
                      aria-checked={remote.lienPublic}
                      aria-label={remote.lienPublic ? 'Couper le lien' : 'Créer un lien de partage'}
                      disabled={remote.occupe || !remote.actif}
                      title={remote.actif ? undefined : 'Disponible dès le premier message'}
                      onClick={() => void remote.partagerLien(!remote.lienPublic)}
                    />
                  </div>
                  {options && (
                    <div className="session-options">
                      <AdressesAutorisees
                        adresses={remote.adresses}
                        desactive={remote.occupe || !remote.actif}
                        onChanger={(texte) => {
                          remote.setAdresses(texte);
                          void remote.enregistrerAdresses(texte);
                        }}
                      />
                    </div>
                  )}
                  {remote.erreur && (
                    <p role="alert" className="session-erreur">
                      {remote.erreur}
                    </p>
                  )}
                </>
              )}
            </section>
          )}
          <section className="session-contexte">
            <h3>Contexte</h3>
            {messages.length ? (
              <>
                <div className="session-contexte-tete">
                  <b>
                    {ctx.estime ? '≈ ' : ''}
                    {ctx.pct.toLocaleString('fr-FR')} % utilisé
                  </b>
                  <span>
                    {jetonsCourts(ctx.utilise)} / {jetonsCourts(ctx.max)}
                  </span>
                </div>
                <div
                  className="session-barre"
                  role="meter"
                  aria-label="Contexte utilisé"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ctx.pct}
                >
                  {ctx.parts
                    .filter((p) => p.cle !== 'libre' && p.jetons > 0)
                    .map((p) => (
                      <span
                        key={p.cle}
                        data-part={p.cle}
                        style={{ width: `${(100 * p.jetons) / ctx.max}%` }}
                      />
                    ))}
                </div>
                <ul className="session-parts">
                  {ctx.parts.map((p) => (
                    <li key={p.cle}>
                      <i data-part={p.cle} aria-hidden="true" />
                      <span>{p.nom}</span>
                      <span>{jetonsCourts(p.jetons)}</span>
                      <span>
                        {((100 * p.jetons) / ctx.max).toLocaleString('fr-FR', {
                          maximumFractionDigits: 1,
                        })}{' '}
                        %
                      </span>
                    </li>
                  ))}
                </ul>
                {jetons > 0 && (
                  <p className="session-vide">
                    Toute la discussion : {jetons.toLocaleString('fr-FR')} jetons
                  </p>
                )}
              </>
            ) : (
              <p className="session-vide">Rien encore</p>
            )}
          </section>
          {messages.some((m) => m.epingle) && (
            <section>
              <h3>Épinglés</h3>
              {messages.map((m, i) =>
                m.epingle ? (
                  <button
                    type="button"
                    key={i}
                    className="session-ligne"
                    onClick={() => {
                      document
                        .querySelector(`[data-message="${i}"]`)
                        ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                      setOuvert(false);
                    }}
                  >
                    <Icon name="epingle" size={16} stroke={1.8} />
                    <span>{m.content.replace(/\s+/g, ' ').slice(0, 70)}</span>
                  </button>
                ) : null,
              )}
            </section>
          )}
          <section>
            <h3>Sorties</h3>
            {sorties.length ? (
              sorties.map((s) => (
                <button
                  type="button"
                  key={s.nom}
                  className="session-ligne"
                  onClick={() => {
                    onOuvrirSortie(s.nom);
                    setOuvert(false);
                  }}
                >
                  <Icon name="file" size={16} stroke={1.8} />
                  <span>{s.nom}</span>
                </button>
              ))
            ) : (
              <p className="session-vide">Aucun fichier livré</p>
            )}
          </section>
          <section>
            <h3>Tâches en cours</h3>
            <p className={occupe || enFile ? undefined : 'session-vide'}>
              {occupe ? 'Six travaille' : 'Rien en cours'}
              {enFile > 0 && ` · ${enFile} en attente`}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

/** Bouton « Partager » : apparaît seulement quand le remote est activé, et donne le lien. */
export function BoutonRemote({ remote }: { remote: EtatRemote }) {
  const [ouvert, setOuvert] = useState(false);
  const [copie, setCopie] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  useFermeture(ouvert, boite, () => setOuvert(false));
  if (!remote.actif) return null;
  return (
    <div className="volet-boutons session-boite" ref={boite}>
      <button
        type="button"
        className="volet-bouton session-partager"
        aria-expanded={ouvert}
        onClick={() => setOuvert((o) => !o)}
      >
        <Icon name="up" size={16} stroke={2} />
        Partager
      </button>
      {ouvert && (
        <div className="session-panneau" role="dialog" aria-label="Partager">
          <section>
            <h3>{remote.prive ? 'Lien privé · lire et écrire' : 'Lien public · lecture seule'}</h3>
            <input readOnly value={remote.lien} onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="session-ligne"
              onClick={() =>
                void copierTexte(remote.lien)
                  .then(() => {
                    setCopie(true);
                    setTimeout(() => setCopie(false), 1500);
                  })
                  .catch(() => {
                    /* le lien reste sélectionnable dans le champ */
                  })
              }
            >
              <Icon name={copie ? 'check' : 'copy'} size={16} stroke={1.8} />
              <span>{copie ? 'Lien copié' : 'Copier le lien'}</span>
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

/** Adresses autorisées à écrire, en étiquettes : Entrée (ou virgule) ajoute, la croix retire. */
function AdressesAutorisees({
  adresses,
  desactive,
  onChanger,
}: {
  adresses: string;
  desactive: boolean;
  onChanger: (texte: string) => void;
}) {
  const [saisie, setSaisie] = useState('');
  const [erreur, setErreur] = useState('');
  const liste = adresses
    .split(/[\s,;]+/)
    .map((a) => a.trim())
    .filter(Boolean);
  const ajouter = () => {
    const a = saisie.trim().toLowerCase().replace(/[,;]$/, '');
    if (!a) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) {
      setErreur('Adresse e-mail invalide.');
      return;
    }
    setErreur('');
    setSaisie('');
    if (!liste.includes(a)) onChanger([...liste, a].join(', '));
  };
  return (
    <div className="adresses">
      <span className="adresses-titre">Personnes autorisées à écrire</span>
      <div className="adresses-champ">
        {liste.map((a) => (
          <span key={a} className="adresse">
            {a}
            <button
              type="button"
              aria-label={`Retirer ${a}`}
              disabled={desactive}
              onClick={() => onChanger(liste.filter((x) => x !== a).join(', '))}
            >
              <Icon name="x" size={11} stroke={2.4} />
            </button>
          </span>
        ))}
        <input
          type="email"
          placeholder={liste.length ? 'Ajouter…' : 'nom@exemple.com'}
          value={saisie}
          disabled={desactive}
          aria-label="Ajouter une adresse e-mail"
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              ajouter();
            }
          }}
          onBlur={ajouter}
        />
      </div>
      {erreur && <small className="adresses-erreur">{erreur}</small>}
    </div>
  );
}
