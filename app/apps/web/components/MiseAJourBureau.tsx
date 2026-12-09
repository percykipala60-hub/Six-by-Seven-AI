'use client';

/**
 * Mise à jour de l'app de bureau (le .exe), dans le volet gauche : le bouton n'apparaît que lorsqu'une version plus
 * récente existe. Un clic la télécharge ; une fois téléchargée, « Redémarrer » l'installe (Six se rouvre à jour).
 * Sans clic pendant 3 jours, l'app de bureau la télécharge d'elle-même ; Six fermé (caché près de l'horloge), elle
 * s'installe en silence (apps/bureau/mise-a-jour.cjs et main.cjs). Rien sur le web ni sur téléphone.
 */
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

type EtatMiseAJour = {
  etat: 'aucune' | 'disponible' | 'telechargement' | 'prete' | 'erreur';
  version?: string;
  progres?: number;
};

type PontMiseAJour = {
  etat: () => Promise<EtatMiseAJour | null>;
  telecharger: () => Promise<EtatMiseAJour | null>;
  installer: () => Promise<boolean>;
  surEtat: (rappel: (e: EtatMiseAJour) => void) => () => void;
};

function pont(): PontMiseAJour | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { sixBureau?: { miseAJour?: PontMiseAJour } }).sixBureau?.miseAJour;
}

function useMiseAJour(): EtatMiseAJour | null {
  const [etat, setEtat] = useState<EtatMiseAJour | null>(null);
  useEffect(() => {
    const p = pont();
    if (!p) return;
    let actif = true;
    void p
      .etat()
      .then((e) => {
        if (actif && e) setEtat(e);
      })
      .catch(() => {});
    const arreter = p.surEtat((e) => setEtat(e));
    return () => {
      actif = false;
      arreter?.();
    };
  }, []);
  return etat && etat.etat !== 'aucune' ? etat : null;
}

function textes(e: EtatMiseAJour) {
  const v = e.version ? ` ${e.version}` : '';
  switch (e.etat) {
    case 'telechargement':
      return {
        court: `Téléchargement… ${e.progres ?? 0} %`,
        long: `Téléchargement de la version${v} : ${e.progres ?? 0} %`,
      };
    case 'prete':
      return {
        court: 'Redémarrer pour mettre à jour',
        long: `Version${v} prête : redémarrer Six pour l’installer`,
      };
    case 'erreur':
      return {
        court: 'Réessayer la mise à jour',
        long: `Le téléchargement de la version${v} n’a pas abouti : réessayer`,
      };
    default:
      return {
        court: 'Mise à jour disponible',
        long: `Nouvelle version${v} disponible : la télécharger`,
      };
  }
}

function agir(e: EtatMiseAJour) {
  const p = pont();
  if (!p) return;
  if (e.etat === 'prete') void p.installer();
  else if (e.etat === 'disponible' || e.etat === 'erreur') void p.telecharger();
}

/** Anneau de progression du téléchargement (à la place de l'icône). */
function Anneau({ progres }: { progres: number }) {
  const r = 8;
  const tour = 2 * Math.PI * r;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={tour}
        strokeDashoffset={tour * (1 - Math.max(0, Math.min(100, progres)) / 100)}
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}

/** Rail (volet gauche réduit) : une icône, au-dessus des réglages. */
export function MiseAJourRail() {
  const e = useMiseAJour();
  if (!e) return null;
  const t = textes(e);
  return (
    <button
      type="button"
      className={`rail-btn rail-maj ${e.etat}`}
      onClick={() => agir(e)}
      disabled={e.etat === 'telechargement'}
      aria-label={t.long}
      title={t.long}
    >
      {e.etat === 'telechargement' ? (
        <Anneau progres={e.progres ?? 0} />
      ) : (
        <Icon name={e.etat === 'prete' ? 'refresh' : 'telecharger'} size={20} stroke={1.9} />
      )}
    </button>
  );
}

/** Panneau ouvert : une ligne, au-dessus du profil. */
export function MiseAJourPanneau() {
  const e = useMiseAJour();
  if (!e) return null;
  const t = textes(e);
  return (
    <button
      type="button"
      className={`drawer-maj ${e.etat}`}
      onClick={() => agir(e)}
      disabled={e.etat === 'telechargement'}
      title={t.long}
    >
      {e.etat === 'telechargement' ? (
        <Anneau progres={e.progres ?? 0} />
      ) : (
        <Icon name={e.etat === 'prete' ? 'refresh' : 'telecharger'} size={18} stroke={1.9} />
      )}
      <span>{t.court}</span>
      {e.version && e.etat !== 'telechargement' && (
        <span className="drawer-maj-version">{e.version}</span>
      )}
    </button>
  );
}
