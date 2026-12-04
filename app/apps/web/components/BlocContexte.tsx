'use client';

import type { ReactNode } from 'react';
import { contexteDe, jetonsCourts } from '@/lib/contexte-session';
import type { ChatMessage } from '@/lib/types';

/**
 * Bloc « Contexte » : la mémoire de travail du modèle occupée par la discussion (au dernier appel), et par quoi.
 * Le même sur l'ordinateur (panneau de session) et sur le téléphone (Remote).
 */
export function BlocContexte({
  messages,
  modele,
  total = 0,
  children,
}: {
  messages: Pick<ChatMessage, 'role' | 'content' | 'usage'>[];
  modele?: string;
  /** Jetons de toute la discussion (toutes les étapes), si connus. */
  total?: number;
  /** Sous le détail : actions (par exemple « Résumer maintenant »). */
  children?: ReactNode;
}) {
  const ctx = contexteDe(messages as ChatMessage[], modele);
  return (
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
          {total > 0 && (
            <p className="session-vide">
              Toute la discussion : {total.toLocaleString('fr-FR')} jetons
            </p>
          )}
          {children}
        </>
      ) : (
        <p className="session-vide">Rien encore</p>
      )}
    </section>
  );
}
