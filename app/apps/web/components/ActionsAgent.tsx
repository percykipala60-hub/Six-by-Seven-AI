'use client';

import { blocsTour, type ActionAgent } from '@/lib/actions-agent';
import { TexteMis } from './TexteMis';

/**
 * Ce que Six a fait : ses phrases de travail (« Je lis le plan… ») entre des lignes
 * de résumé discrètes qu'on déplie (« Lu plan.docx, lancé 2 commandes › », « Modifié rapport.docx +12 −3 › »), dans
 * l'ordre où tout s'est passé. Dépliée, une ligne montre chaque action, le code lancé et ce qu'il a renvoyé.
 * Même format sur PC et au téléphone (remote).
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
        const m = b.modification;
        return (
          <details key={i} className="six-tour-ligne" data-echec={b.echecs > 0 || undefined}>
            <summary>
              <span className="six-tour-resume">
                {m ? (
                  <>
                    Modifié <b>{m.fichier ?? 'un fichier'}</b>
                    {m.ajout ? <span className="six-action-ajout"> +{m.ajout}</span> : null}
                    {m.retrait ? <span className="six-action-retrait"> −{m.retrait}</span> : null}
                    {m.echec ? ' · échec' : null}
                  </>
                ) : (
                  b.resume
                )}
              </span>
              {dernier && <span className="six-tour-encours" aria-label="en cours" />}
              <span className="six-tour-chevron" aria-hidden="true">
                ›
              </span>
            </summary>
            <ol>
              {b.actions.map((x, k) => (
                <li key={k} data-echec={x.echec || undefined}>
                  <span>
                    {x.texte}
                    {x.echec ? ' — échec' : ''}
                  </span>
                  {(x.code || x.sortie) && (
                    <div className="six-action-code">
                      {x.code && <pre aria-label="Code lancé">{x.code}</pre>}
                      {x.sortie && <pre aria-label="Résultat">{x.sortie}</pre>}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
