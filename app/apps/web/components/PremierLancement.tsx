'use client';

import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Icon } from './Icon';
import {
  autorisationsProposees,
  demanderMicro as demanderMicroAppareil,
  demanderNotifications,
  etatMicro,
  etatNotifications,
  noterAutorisationsProposees,
  type EtatAutorisation,
} from '@/lib/autorisations';
import { appliquerMode } from '@/lib/theme-ids';
import { applyThemeIcon } from '@/lib/theme-icon';

/**
 * Premier lancement (une fois, après la connexion) : 1) les autorisations dont Six a besoin (notifications, micro),
 * chacune demandée au clic de la personne ; 2) l'apparence : thème et police, appliqués tout de suite pour qu'elle
 * voie le résultat avant de valider. Tout se change ensuite dans Réglages → Apparence et Notifications.
 * 03/12 : si l'accueil est déjà fait mais que le micro ou les notifications n'ont jamais été proposés, la carte
 * s'ouvre une fois avec les autorisations seules — c'est la seule demande, pour toute l'app (plus à chaque discussion).
 */

const CLE = 'six-bienvenue';

type Etat = EtatAutorisation;

const THEMES: {
  id: string;
  label: string;
  mode: 'auto' | 'light' | 'dark';
  accent: string;
  fond: string;
  encre: string;
  trait: string;
}[] = [
  {
    id: 'clair',
    label: 'Clair',
    mode: 'light',
    accent: 'bleu',
    fond: '#f4f6fb',
    encre: '#141a2a',
    trait: '#2a52a0',
  },
  {
    id: 'sombre',
    label: 'Sombre bleu',
    mode: 'dark',
    accent: 'bleu',
    fond: '#12151c',
    encre: '#eef0f5',
    trait: '#7fa2ea',
  },
  {
    id: 'noir',
    label: 'Noir',
    mode: 'dark',
    accent: 'noir',
    fond: '#0d0d0d',
    encre: '#ededed',
    trait: '#e0e0e0',
  },
  {
    id: 'auto',
    label: 'Comme l’appareil',
    mode: 'auto',
    accent: 'bleu',
    fond: 'linear-gradient(135deg,#f4f6fb 50%,#12151c 50%)',
    encre: '#7fa2ea',
    trait: '#7fa2ea',
  },
];

const POLICES = [
  { id: 'systeme', label: 'Appareil', family: 'var(--font-systeme)' },
  { id: 'times', label: 'Times', family: '"Times New Roman", Times, Tinos, serif' },
  { id: 'georgia', label: 'Georgia', family: 'Georgia, Gelasio, serif' },
  { id: 'calibri', label: 'Calibri', family: 'Calibri, Carlito, "Segoe UI", sans-serif' },
];

function ecrire(cle: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, v);
  } catch {
    /* stockage bloqué */
  }
}

export function PremierLancement() {
  const [ouvert, setOuvert] = useState(false);
  const [etape, setEtape] = useState<1 | 2>(1);
  // Accueil déjà fait : seulement les autorisations (une fois).
  const [seules, setSeules] = useState(false);
  const [notifs, setNotifs] = useState<Etat>('inconnu');
  const [micro, setMicro] = useState<Etat>('inconnu');
  const [theme, setTheme] = useState('');
  const [police, setPolice] = useState('systeme');

  useEffect(() => {
    let accueilFait: boolean;
    try {
      accueilFait = localStorage.getItem(CLE) === '1';
    } catch {
      return;
    }
    let actif = true;
    void (async () => {
      let n = await etatNotifications();
      let m = await etatMicro();
      if (!actif) return;
      // Téléphone (app native) : les demandes du SYSTÈME s'ouvrent tout de suite, au premier lancement — micro
      // (et reconnaissance vocale sur iPhone), puis notifications avec sons et pastilles. Pas de carte avant.
      const systemeDirect = Capacitor.isNativePlatform() && !autorisationsProposees();
      if (systemeDirect) {
        if (m === 'inconnu') m = await demanderMicroAppareil();
        if (n === 'inconnu') n = await demanderNotifications();
        noterAutorisationsProposees();
        if (!actif) return;
      }
      setNotifs(n);
      setMicro(m);
      if (!accueilFait) {
        if (systemeDirect) setEtape(2);
        setPolice(document.documentElement.dataset.font ?? 'systeme');
        setOuvert(true);
      } else if (!autorisationsProposees() && (n === 'inconnu' || m === 'inconnu')) {
        setSeules(true);
        setOuvert(true);
      }
    })();
    return () => {
      actif = false;
    };
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    const html = document.documentElement;
    // Le navigateur natif de l'app de bureau se cache tant que la fenêtre est ouverte (sinon il passe devant).
    html.dataset.recouvre = '';
    return () => {
      delete html.dataset.recouvre;
    };
  }, [ouvert]);

  if (!ouvert) return null;

  const demanderNotifs = async () => setNotifs(await demanderNotifications());
  const demanderMicro = async () => setMicro(await demanderMicroAppareil());
  const aDemander = notifs === 'inconnu' || micro === 'inconnu';
  const toutAutoriser = async () => {
    if (notifs === 'inconnu') await demanderNotifs();
    if (micro === 'inconnu') await demanderMicro();
  };

  const choisirTheme = (id: string) => {
    const t = THEMES.find((x) => x.id === id);
    if (!t) return;
    setTheme(id);
    const html = document.documentElement;
    if (t.accent === 'bleu') delete html.dataset.accent;
    else html.dataset.accent = t.accent;
    ecrire('six-accent', t.accent === 'bleu' ? null : t.accent);
    appliquerMode(html, t.mode, t.accent);
    ecrire('six-theme', t.mode === 'auto' ? null : t.mode);
    void applyThemeIcon();
  };
  const choisirPolice = (id: string) => {
    setPolice(id);
    const html = document.documentElement;
    if (id === 'systeme') delete html.dataset.font;
    else html.dataset.font = id;
    ecrire('six-font', id === 'systeme' ? null : id);
  };
  const terminer = () => {
    ecrire(CLE, '1');
    noterAutorisationsProposees();
    setOuvert(false);
  };
  const apresAutorisations = () => {
    noterAutorisationsProposees();
    if (seules) setOuvert(false);
    else setEtape(2);
  };

  const ligne = (
    icone: 'bell' | 'mic',
    titre: string,
    sous: string,
    etat: Etat,
    demander: () => void,
  ) =>
    etat === 'absent' ? null : (
      <div className="bienvenue-ligne">
        <span className="bienvenue-icone">
          <Icon name={icone} size={18} stroke={1.8} />
        </span>
        <span className="bienvenue-texte">
          <b>{titre}</b>
          <small>{sous}</small>
        </span>
        {etat === 'oui' ? (
          <span className="bienvenue-ok">
            <Icon name="check" size={14} stroke={2.4} /> Autorisé
          </span>
        ) : etat === 'non' ? (
          <span className="bienvenue-non">Refusé (réglages de l’appareil)</span>
        ) : (
          <button type="button" className="btn ghost" onClick={() => void demander()}>
            Autoriser
          </button>
        )}
      </div>
    );

  return (
    <div className="confirm-voile bienvenue-voile" role="presentation">
      <div
        className="confirm bienvenue"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bienvenue-titre"
      >
        {!seules && <p className="bienvenue-etape">Étape {etape} sur 2</p>}
        {etape === 1 ? (
          <>
            <h2 id="bienvenue-titre">{seules ? 'Autorisations de Six' : 'Bienvenue dans Six'}</h2>
            <p>
              {seules
                ? 'Accordées une fois pour toute l’app : Six ne vous les redemandera plus à chaque discussion. Vous pourrez les changer à tout moment.'
                : 'Pour bien fonctionner, Six a besoin de ces autorisations. Vous pourrez les changer à tout moment.'}
            </p>
            <div className="bienvenue-liste">
              {ligne(
                'bell',
                'Notifications',
                'Savoir quand Six a fini de répondre ou a besoin de vous.',
                notifs,
                demanderNotifs,
              )}
              {ligne('mic', 'Micro', 'Dicter vos messages et parler à Six.', micro, demanderMicro)}
            </div>
            <div className="confirm-acts">
              {aDemander ? (
                <>
                  <button type="button" className="btn ghost" onClick={apresAutorisations}>
                    Plus tard
                  </button>
                  {/* Un seul bouton : il ouvre directement les demandes du système (micro, notifications). */}
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void toutAutoriser().then(apresAutorisations)}
                  >
                    Autoriser
                  </button>
                </>
              ) : (
                <button type="button" className="btn primary" onClick={apresAutorisations}>
                  {seules ? 'Terminé' : 'Continuer'}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <h2 id="bienvenue-titre">Votre apparence</h2>
            <p>Choisissez un thème et une police : l’app change tout de suite.</p>
            <div className="bienvenue-themes" role="radiogroup" aria-label="Thème">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={theme === t.id}
                  className="bienvenue-theme"
                  onClick={() => choisirTheme(t.id)}
                >
                  <span className="bienvenue-apercu" style={{ background: t.fond }}>
                    <i style={{ background: t.encre }} />
                    <i style={{ background: t.trait }} />
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="bienvenue-polices" role="radiogroup" aria-label="Police">
              {POLICES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={police === p.id}
                  className="bienvenue-police"
                  style={{ fontFamily: p.family }}
                  onClick={() => choisirPolice(p.id)}
                >
                  Aa
                  <small>{p.label}</small>
                </button>
              ))}
            </div>
            <div className="confirm-acts">
              <button type="button" className="btn ghost" onClick={() => setEtape(1)}>
                Retour
              </button>
              <button type="button" className="btn primary" onClick={terminer}>
                Commencer
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
