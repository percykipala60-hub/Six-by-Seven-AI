'use client';

import { useState } from 'react';
import { blocsTour, type ActionAgent } from '@/lib/actions-agent';
import { TexteMis } from './TexteMis';

/**
 * Ce que Six a fait, comme Claude : ses phrases de travail (« Je lis le plan… ») entre des lignes de résumé
 * discrètes (« Exécuté 5 commandes, créé 1 fichier, modifié TexteMis.tsx +126 −5 ⌄ »), dans l'ordre où tout s'est
 * passé. Dépliée, une ligne montre une carte : une rangée par action, qu'on déplie à son tour pour voir la commande
 * lancée ($ …) et ce qu'elle a renvoyé. Même format sur PC et au téléphone (remote).
 */
export function ActionsAgent({ actions, enCours }: { actions: ActionAgent[]; enCours?: boolean }) {
  const blocs = blocsTour(actions);
  return (
    <div className="six-actions six-tour">
      {blocs.map((b, i) => {
        const dernier = enCours && i === blocs.length - 1;
        if (b.type === 'note')
          return (
            <div key={i} className="six-tour-note">
              <TexteMis texte={b.texte} />
            </div>
          );
        return (
          <details key={i} className="six-tour-ligne" data-echec={b.echecs > 0 || undefined}>
            <summary>
              <span className="six-tour-resume">{b.resume}</span>
              <Chiffres ajout={b.ajout} retrait={b.retrait} />
              <Vignette src={b.actions.findLast((x) => x.apercu)?.apercu} />
              {dernier && <span className="six-tour-encours" aria-label="en cours" />}
              <span className="six-tour-chevron" aria-hidden="true">
                ›
              </span>
            </summary>
            <div className="six-tour-carte">
              {b.actions.map((x, k) => (
                <Rangee key={k} action={x} />
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

/**
 * Petit carré : l'écran que Six a regardé (capture après un geste sur l'ordinateur), comme les captures d'un agent.
 * Un clic l'agrandit ; un autre la referme.
 */
function Vignette({ src }: { src?: string }) {
  const [grande, setGrande] = useState(false);
  if (!src || !src.startsWith('data:image/')) return null;
  return (
    <>
      <button
        type="button"
        className="six-vignette"
        aria-label="Voir la capture d'écran"
        title="Ce que Six a vu"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setGrande(true);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- image locale (data URL), sans optimisation */}
        <img src={src} alt="" />
      </button>
      {grande && (
        <button
          type="button"
          className="six-vignette-grande"
          aria-label="Fermer la capture d'écran"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setGrande(false);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- image locale (data URL), sans optimisation */}
          <img src={src} alt="Capture d'écran vue par Six" />
        </button>
      )}
    </>
  );
}

function Chiffres({ ajout, retrait }: { ajout?: number; retrait?: number }) {
  if (!ajout && !retrait) return null;
  return (
    <span className="six-tour-chiffres">
      {ajout ? <span className="six-action-ajout">+{ajout}</span> : null}
      {retrait ? <span className="six-action-retrait">−{retrait}</span> : null}
    </span>
  );
}

/** Une action de la carte : son titre, et dépliée, la commande lancée puis sa sortie. */
function Rangee({ action: x }: { action: ActionAgent }) {
  const titre =
    x.genre === 'modification' ? (
      <>
        {x.cree ? 'Créé' : 'Modifié'} <b>{x.fichier ?? 'un fichier'}</b>{' '}
        <Chiffres ajout={x.ajout} retrait={x.retrait} />
      </>
    ) : (
      x.texte
    );
  const detail = x.code || x.sortie;
  if (!detail)
    return (
      <div className="six-tour-rangee" data-echec={x.echec || undefined}>
        <span className="six-tour-titre">{titre}</span>
        <Vignette src={x.apercu} />
      </div>
    );
  return (
    <details className="six-tour-rangee" data-echec={x.echec || undefined}>
      <summary>
        <span className="six-tour-titre">
          {titre}
          {x.echec ? ' — échec' : ''}
        </span>
        <Vignette src={x.apercu} />
        <span className="six-tour-chevron" aria-hidden="true">
          ›
        </span>
      </summary>
      <div className="six-action-code">
        {x.code && (
          <pre aria-label="Code lancé">
            {x.genre === 'commande' ? <span className="six-action-invite">$ </span> : null}
            {x.code}
          </pre>
        )}
        {x.sortie && <pre aria-label="Résultat">{x.sortie}</pre>}
      </div>
    </details>
  );
}
