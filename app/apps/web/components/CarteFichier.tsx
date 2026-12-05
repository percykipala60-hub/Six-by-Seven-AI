'use client';

import { Icon } from './Icon';

/**
 * Fichier livré par Six dans la conversation : une grande carte (icône du type — PDF, Word, PowerPoint, Excel —,
 * ou l'aperçu pour une image), son nom et son type ; un clic ouvre l'aperçu, la flèche le télécharge. Dessous, s'il
 * est rangé dans l'environnement, un lien bleu ouvre l'explorateur de Six directement sur ce fichier.
 */

type Genre = { libelle: string; couleur: string; image?: boolean };

/** Famille affichée sous le nom : « Document · DOCX », « Présentation · PPTX »… */
function famille(g: Genre): string {
  if (g.image) return 'Image';
  if (/PowerPoint/.test(g.libelle)) return 'Présentation';
  if (/Excel|CSV/.test(g.libelle)) return 'Tableur';
  if (/Page web/.test(g.libelle)) return 'Page web';
  return 'Document';
}

const GENRES: Record<string, Genre> = {
  pdf: { libelle: 'PDF', couleur: '#e5484d' },
  doc: { libelle: 'Word', couleur: '#2b6ce0' },
  docx: { libelle: 'Word', couleur: '#2b6ce0' },
  ppt: { libelle: 'PowerPoint', couleur: '#e0702b' },
  pptx: { libelle: 'PowerPoint', couleur: '#e0702b' },
  xls: { libelle: 'Excel', couleur: '#2e9e5b' },
  xlsx: { libelle: 'Excel', couleur: '#2e9e5b' },
  csv: { libelle: 'Tableau CSV', couleur: '#2e9e5b' },
  md: { libelle: 'Texte', couleur: '#8a93a6' },
  txt: { libelle: 'Texte', couleur: '#8a93a6' },
  html: { libelle: 'Page web', couleur: '#d4743a' },
  png: { libelle: 'Image', couleur: '#8b6cf0', image: true },
  jpg: { libelle: 'Image', couleur: '#8b6cf0', image: true },
  jpeg: { libelle: 'Image', couleur: '#8b6cf0', image: true },
  webp: { libelle: 'Image', couleur: '#8b6cf0', image: true },
  gif: { libelle: 'Image', couleur: '#8b6cf0', image: true },
  svg: { libelle: 'Image', couleur: '#8b6cf0', image: true },
};

export function genreFichier(nom: string): Genre & { extension: string } {
  const extension = /\.([a-z0-9]+)$/i.exec(nom)?.[1]?.toLowerCase() ?? '';
  return { extension, ...(GENRES[extension] ?? { libelle: 'Fichier', couleur: '#8a93a6' }) };
}

/** Tuile d'application, dans l'esprit des logiciels (W, P, X, PDF…), dessinée par Six (pas les logos officiels). */
const TUILES: Record<string, { lettre: string; de: string; a: string }> = {
  Word: { lettre: 'W', de: '#41a5ee', a: '#185abd' },
  PowerPoint: { lettre: 'P', de: '#ff8f6b', a: '#c43e1c' },
  Excel: { lettre: 'X', de: '#33c481', a: '#107c41' },
  'Tableau CSV': { lettre: 'X', de: '#33c481', a: '#107c41' },
  PDF: { lettre: 'PDF', de: '#ff6b6b', a: '#c71f1f' },
  'Page web': { lettre: '</>', de: '#ffb35c', a: '#d4743a' },
  Texte: { lettre: 'T', de: '#a3acbf', a: '#5d6678' },
};

export function TuileFichier({ nom }: { nom: string }) {
  const g = genreFichier(nom);
  const t = TUILES[g.libelle];
  if (!t)
    return (
      <span className="carte-fichier-icone" aria-hidden="true">
        <Icon name="file" size={18} stroke={1.8} />
      </span>
    );
  return (
    <span
      className="carte-fichier-tuile"
      style={{ background: `linear-gradient(145deg, ${t.de}, ${t.a})` }}
      data-long={t.lettre.length > 1 || undefined}
      aria-hidden="true"
    >
      <span className="carte-fichier-feuille" />
      <b>{t.lettre}</b>
    </span>
  );
}

export function CarteFichier({
  chemin,
  url,
  onApercu,
  onTelecharger,
  onVoirDansEnvironnement,
}: {
  /** Chemin dans l'environnement (ex. « rapports/plan.docx »). */
  chemin: string;
  /** Adresse du fichier (aperçu d'image et téléchargement). Absente : onTelecharger fabrique le fichier. */
  url?: string;
  onApercu: () => void;
  onTelecharger?: () => void;
  /** Absent : pas de lien vers l'environnement (pas d'explorateur ici). */
  onVoirDansEnvironnement?: () => void;
}) {
  const nom = chemin.split('/').pop() || chemin;
  const g = genreFichier(nom);
  return (
    <div className="carte-fichier-boite">
      <div className="carte-fichier">
        <button
          type="button"
          className="carte-fichier-corps"
          onClick={onApercu}
          title="Ouvrir l’aperçu"
        >
          {g.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- fichier de l'espace de travail (adresse locale)
            <img className="carte-fichier-image" src={url ?? ''} alt="" />
          ) : (
            <TuileFichier nom={nom} />
          )}
          <span className="carte-fichier-textes">
            <span className="carte-fichier-nom">{nom.replace(/\.[a-z0-9]+$/i, '')}</span>
            <span className="carte-fichier-type">
              {famille(g)}
              {g.extension ? ` · ${g.extension.toUpperCase()}` : ''}
            </span>
          </span>
        </button>
        {url ? (
          <a
            className="carte-fichier-telecharger"
            href={url}
            download={nom}
            title={`Télécharger ${nom}`}
            aria-label={`Télécharger ${nom}`}
          >
            <Icon name="down" size={17} stroke={2} />
          </a>
        ) : (
          onTelecharger && (
            <button
              type="button"
              className="carte-fichier-telecharger"
              onClick={onTelecharger}
              title={`Télécharger ${nom}`}
              aria-label={`Télécharger ${nom}`}
            >
              <Icon name="down" size={17} stroke={2} />
            </button>
          )
        )}
      </div>
      {onVoirDansEnvironnement && (
        <button type="button" className="carte-fichier-lien" onClick={onVoirDansEnvironnement}>
          Voir dans l’environnement : {chemin}
        </button>
      )}
    </div>
  );
}
