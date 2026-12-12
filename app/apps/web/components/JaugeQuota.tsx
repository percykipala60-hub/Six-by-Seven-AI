'use client';

import { useEffect, useRef, useState } from 'react';
import { dans, jourEtHeure, type EtatUsage } from '@/lib/forfaits';
import { lireEtatPremium } from '@/lib/premium-client';

/** Événement envoyé par le chat à chaque appel au modèle pendant une tâche (l'usage à jour). */
export const EVENEMENT_QUOTA = 'six-quota';

/**
 * Jauge des limites dans la barre de saisie : un anneau qui se remplit à mesure que la session de 5 heures (ou la
 * semaine, si elle est plus avancée) est utilisée, et qui avance en direct pendant une tâche. Un clic montre le
 * détail : session, semaine, et quand elles se renouvellent.
 */
export function JaugeQuota({
  occupe,
  onUtilisation,
  enHaut = false,
}: {
  occupe: boolean;
  onUtilisation?: () => void;
  /** En haut de l'écran du téléphone (12/12) ; ailleurs, dans la barre de saisie. */
  enHaut?: boolean;
}) {
  const [usage, setUsage] = useState<EtatUsage | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const boite = useRef<HTMLSpanElement>(null);

  // Lue au départ, puis après chaque réponse (une question simple compte aussi).
  useEffect(() => {
    if (occupe) return;
    let vivant = true;
    void lireEtatPremium().then((e) => vivant && e?.usage && setUsage(e.usage));
    return () => {
      vivant = false;
    };
  }, [occupe]);

  useEffect(() => {
    const surQuota = (e: Event) => {
      const u = (e as CustomEvent<EtatUsage>).detail;
      if (u?.session && u.semaine) setUsage(u);
    };
    window.addEventListener(EVENEMENT_QUOTA, surQuota);
    return () => window.removeEventListener(EVENEMENT_QUOTA, surQuota);
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    const fermer = (e: PointerEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener('pointerdown', fermer);
    return () => document.removeEventListener('pointerdown', fermer);
  }, [ouvert]);

  if (!usage) return null;
  // Forfait le plus cher (Ultra+) : pas de limite de 5 heures, seulement la semaine.
  const avecSession = usage.forfait !== 'ultraplus';
  // Un seul rond (12/12) : il montre la limite la plus avancée. La semaine d'abord ; dès que la session de 5 heures
  // la dépasse, c'est elle. Un clic montre les deux.
  const part = Math.max(avecSession ? usage.session.part : 0, usage.semaine.part);
  const resume = `${avecSession ? `Session : ${usage.session.part} % · ` : ''}Semaine : ${usage.semaine.part} %`;

  return (
    <span className={`jauge-quota-boite${enHaut ? ' jauge-quota-haut-ecran' : ''}`} ref={boite}>
      <button
        type="button"
        className="jauge-quota jauge-quota-rond"
        data-niveau={niveau(part)}
        aria-label={`Utilisation du forfait. ${resume}`}
        aria-expanded={ouvert}
        title={resume}
        onClick={() => setOuvert((o) => !o)}
      >
        <Anneau part={part} taille={20} />
      </button>
      {ouvert && (
        <span className="jauge-quota-detail" role="dialog" aria-label="Utilisation du forfait">
          <span className="jauge-quota-ronds">
            {avecSession && (
              <Rond
                titre="Session (5 h)"
                part={usage.session.part}
                bas={
                  usage.session.fin
                    ? `Se renouvelle ${dans(usage.session.fin)}`
                    : 'Commence à votre prochain message'
                }
              />
            )}
            <Rond
              titre="Cette semaine"
              part={usage.semaine.part}
              bas={`Se renouvelle ${jourEtHeure(usage.semaine.fin)}`}
            />
          </span>
          <span className="jauge-quota-note">
            {usage.sansLimite
              ? 'Pendant le lancement, rien n’est bloqué : la jauge montre déjà ce que chaque demande utilise.'
              : 'Une longue tâche (rapport, recherche) compte plus qu’une question courte. Six s’arrête proprement avant de dépasser votre limite.'}
          </span>
          {onUtilisation && (
            <button
              type="button"
              className="jauge-quota-lien"
              onClick={() => {
                setOuvert(false);
                onUtilisation();
              }}
            >
              Voir l’utilisation
            </button>
          )}
        </span>
      )}
    </span>
  );
}

const niveau = (p: number) => (p >= 90 ? 'haut' : p >= 70 ? 'moyen' : 'bas');

/** Anneau qui se remplit (part en %), dans le sens des aiguilles d'une montre depuis midi. */
function Anneau({ part, taille }: { part: number; taille: number }) {
  return (
    <svg
      className="jauge-quota-anneau"
      viewBox="0 0 24 24"
      width={taille}
      height={taille}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <circle
        cx="12"
        cy="12"
        r="9"
        data-niveau={niveau(part)}
        pathLength={100}
        strokeDasharray={`${Math.max(part > 0 ? 3 : 0, Math.min(100, part))} 100`}
      />
    </svg>
  );
}

function Rond({ titre, part, bas }: { titre: string; part: number; bas: string }) {
  return (
    <span
      className="jauge-quota-rond-detail"
      role="progressbar"
      aria-label={titre}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={part}
    >
      <span className="jauge-quota-rond-cercle">
        <Anneau part={part} taille={64} />
        <b>{part} %</b>
      </span>
      <span className="jauge-quota-rond-titre">{titre}</span>
      <span className="jauge-quota-bas">{bas}</span>
    </span>
  );
}
