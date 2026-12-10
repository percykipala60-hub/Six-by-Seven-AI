'use client';

import { useState } from 'react';
import type { SourceWeb } from '@/lib/agent/sources-web';

/**
 * Sources d'une réponse faite par recherche sur internet, comme dans un moteur de réponse : une carte par source
 * (numéro cité dans la réponse, titre, site), qui s'ouvre dans un nouvel onglet. Les premières sont montrées, les
 * autres sur « Voir les N sources ». Aucune image chargée d'un autre site (pas d'icône de site demandée à un tiers).
 */
function hote(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const VISIBLES = 4;

export function SourcesWeb({ sources }: { sources: SourceWeb[] }) {
  const [tout, setTout] = useState(false);
  const montrees = tout ? sources : sources.slice(0, VISIBLES);
  return (
    <section className="sources-web" aria-label="Sources">
      <p className="sources-web-titre">
        Sources <span>{sources.length}</span>
      </p>
      <ol className="sources-web-liste">
        {montrees.map((s) => {
          const site = hote(s.url);
          return (
            <li key={s.n}>
              <a
                className="source-web"
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                title={s.extrait ? `${s.titre}\n\n${s.extrait}` : s.titre}
              >
                <span className="source-web-titre">{s.titre}</span>
                <span className="source-web-site">
                  <span className="source-web-initiale" aria-hidden="true">
                    {site.charAt(0).toUpperCase()}
                  </span>
                  <span className="source-web-hote">{site}</span>
                  <span className="source-web-n">{s.n}</span>
                </span>
              </a>
            </li>
          );
        })}
        {!tout && sources.length > VISIBLES && (
          <li>
            <button
              type="button"
              className="source-web source-web-plus"
              onClick={() => setTout(true)}
            >
              Voir les {sources.length} sources
            </button>
          </li>
        )}
      </ol>
    </section>
  );
}
