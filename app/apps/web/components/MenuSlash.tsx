'use client';

import { useEffect, useRef } from 'react';
import type { Commande } from '@/lib/commandes-slash';

/**
 * Menu des commandes « / », ouvert au-dessus de la barre de saisie. Flèches pour choisir, Entrée ou Tab pour valider,
 * Échap pour fermer (géré par la barre) ; un clic ou un toucher valide aussi.
 */
export function MenuSlash({
  commandes,
  actif,
  onChoisir,
  onSurvol,
}: {
  commandes: Commande[];
  actif: number;
  onChoisir: (c: Commande) => void;
  onSurvol: (i: number) => void;
}) {
  const liste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    liste.current
      ?.querySelector<HTMLElement>(`[data-i="${actif}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [actif]);

  if (!commandes.length)
    return (
      <div className="slash-menu" role="listbox" aria-label="Commandes">
        <p className="slash-vide">Aucune commande ne correspond.</p>
      </div>
    );
  return (
    <div className="slash-menu" role="listbox" aria-label="Commandes" ref={liste}>
      {commandes.map((c, i) => (
        <div key={c.nom}>
          {(i === 0 || commandes[i - 1]?.groupe !== c.groupe) && (
            <p className="slash-groupe">{c.groupe}</p>
          )}
          <button
            type="button"
            role="option"
            aria-selected={i === actif}
            data-i={i}
            className="slash-option"
            // mousedown : la barre garde le focus (le clic ne la quitte pas avant de choisir).
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => onSurvol(i)}
            onClick={() => onChoisir(c)}
          >
            <span className="slash-nom">/{c.nom}</span>
            <span className="slash-desc">{c.description}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
