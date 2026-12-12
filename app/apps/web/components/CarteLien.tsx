'use client';

import { Icon } from './Icon';

/**
 * Lien seul sur sa ligne dans une réponse de Six : une carte avec un bouton « Ouvrir » (comme les cartes de fichier),
 * pour que la personne aille sur le site d'un clic. Dans l'app de bureau, le site s'ouvre dans le navigateur de Six
 * quand la discussion en a un (SevenChat écoute « six-ouvrir-page ») ; sinon dans un nouvel onglet ou le navigateur
 * de l'ordinateur. Adresses http/https seulement.
 */
export function CarteLien({ url, titre }: { url: string; titre?: string }) {
  if (!URL.canParse(url)) return null;
  const domaine = new URL(url).hostname.replace(/^www\./, '');
  const ouvrir = (e: React.MouseEvent) => {
    const detail = { url, pris: false };
    window.dispatchEvent(new CustomEvent('six-ouvrir-page', { detail }));
    if (detail.pris) e.preventDefault();
  };
  return (
    <div className="six-carte-lien">
      <span className="six-carte-lien-icone" aria-hidden="true">
        <Icon name="globe" />
      </span>
      <span className="six-carte-lien-texte">
        <b>{titre && titre !== url ? titre : domaine}</b>
        <span>{domaine}</span>
      </span>
      <a
        className="six-carte-lien-bouton"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={ouvrir}
      >
        Ouvrir
      </a>
    </div>
  );
}
