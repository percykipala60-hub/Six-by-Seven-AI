'use client';

/**
 * Pages que Six a ouvertes dans le navigateur de l'app pendant une tâche : une carte par page sous sa réponse, comme
 * dans Claude (aperçu de la page, titre, adresse, bouton « Ouvrir »). « Ouvrir » affiche la page dans le navigateur
 * de l'app (ou un onglet du navigateur de l'ordinateur ailleurs).
 */
type Page = { url: string; titre?: string; apercu?: string };

function hote(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Aperçu réduit (JPEG, 480 px de large) : léger dans la discussion gardée sur l'appareil. */
export function reduireApercu(image: string): Promise<string | null> {
  return new Promise((fini) => {
    const img = new Image();
    img.onload = () => {
      const l = Math.min(480, img.naturalWidth || 480);
      const h = Math.round(((img.naturalHeight || 270) * l) / (img.naturalWidth || 480));
      const c = document.createElement('canvas');
      c.width = l;
      c.height = Math.min(h, 300);
      const g = c.getContext('2d');
      if (!g) return fini(null);
      g.drawImage(img, 0, 0, l, h);
      fini(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => fini(null);
    img.src = image;
  });
}

export function PagesOuvertes({
  pages,
  onOuvrir,
}: {
  pages: Page[];
  onOuvrir: (url: string) => void;
}) {
  return (
    <div className="pages-ouvertes">
      {pages.map((p) => (
        <div key={p.url} className="page-ouverte">
          {p.apercu ? (
            // eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL)
            <img className="page-ouverte-apercu" src={p.apercu} alt="" />
          ) : (
            <div className="page-ouverte-apercu vide" aria-hidden="true" />
          )}
          <div className="page-ouverte-pied">
            <div className="page-ouverte-txt">
              <span className="page-ouverte-titre">{p.titre || hote(p.url)}</span>
              <span className="page-ouverte-hote">{hote(p.url)}, ouverte dans le navigateur</span>
            </div>
            <button type="button" className="page-ouverte-btn" onClick={() => onOuvrir(p.url)}>
              Ouvrir
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
