'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { abregerMilieu, badgeType } from '@/lib/collage';
import type { PieceAffichee } from '@/lib/types';

const LIBELLE: Record<PieceAffichee['genre'], string> = {
  capture: 'Capture',
  image: 'Image',
  video: 'Vidéo',
  document: 'Document',
};

/**
 * Pièces jointes en cartes, l'image (capture, photo, première image d'une vidéo) en vignette ;
 * pour un document, son chemin (app de bureau) ou son nom, coupé au milieu, avec un badge de type (PDF, DOCX…) ;
 * pour un texte collé, ses premiers mots. Dans la barre de saisie, chaque carte a une croix pour la retirer.
 * « enLecture » : cartes provisoires des fichiers en cours de lecture.
 */
export function PiecesJointes({
  pieces,
  onRetirer,
  petit,
  enLecture = 0,
}: {
  pieces: (PieceAffichee & { id?: string })[];
  onRetirer?: (index: number) => void;
  petit?: boolean;
  enLecture?: number;
}) {
  // Clic sur une image : elle s'ouvre en grand, par-dessus tout (croix ou Échap pour fermer).
  const [zoom, setZoom] = useState<{
    src: string;
    alt: string;
    stockage?: string;
    nom?: string;
  } | null>(null);
  useEffect(() => {
    if (!zoom) return;
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(null);
    };
    window.addEventListener('keydown', echap);
    // Le navigateur interne de l'app de bureau est une fenêtre native : il se cache tant que l'image est ouverte.
    document.documentElement.dataset.recouvre = '';
    return () => {
      window.removeEventListener('keydown', echap);
      delete document.documentElement.dataset.recouvre;
    };
  }, [zoom]);
  if (!pieces.length && !enLecture) return null;
  return (
    <div className={`pieces${petit ? ' petit' : ''}`}>
      {zoom &&
        createPortal(
          <div className="zoom-voile" role="dialog" aria-modal="true" aria-label={zoom.alt}>
            {/* Clic à côté de l'image : fermer. */}
            <button
              type="button"
              className="zoom-fond"
              aria-label="Fermer"
              tabIndex={-1}
              onClick={() => setZoom(null)}
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL) */}
            <img src={zoom.src} alt={zoom.alt} />
            {zoom.stockage && (
              <button
                type="button"
                className="zoom-original"
                onClick={() => {
                  const { stockage, nom } = zoom;
                  if (stockage)
                    void import('@/lib/remote-fichiers').then((m) =>
                      m.ouvrirPiece(stockage, nom ?? 'image'),
                    );
                }}
              >
                Ouvrir l’original
              </button>
            )}
            <button
              type="button"
              className="zoom-fermer"
              aria-label="Fermer"
              title="Fermer (Échap)"
              onClick={() => setZoom(null)}
            >
              <Icon name="x" size={18} stroke={2.2} />
            </button>
          </div>,
          document.body,
        )}
      {pieces.map((p, i) => {
        const nomAffiche = p.chemin ?? p.nom;
        return (
          <div
            key={p.id ?? i}
            className={`piece piece-${p.genre}`}
            title={`${LIBELLE[p.genre]} : ${nomAffiche}`}
          >
            {p.apercu ? (
              <button
                type="button"
                className="piece-zoom"
                aria-label={
                  p.genre === 'video' && p.stockage ? `Lire ${p.nom}` : `Agrandir ${p.nom}`
                }
                title={p.genre === 'video' && p.stockage ? 'Lire la vidéo' : 'Agrandir'}
                onClick={() => {
                  // Vidéo gardée dans le compte : elle se lit en entier ; photo : agrandie, avec son original.
                  const s = p.stockage;
                  if (p.genre === 'video' && s)
                    void import('@/lib/remote-fichiers').then((m) => m.ouvrirPiece(s, p.nom));
                  else if (p.apercu)
                    setZoom({
                      src: p.apercu,
                      alt: `${LIBELLE[p.genre]} : ${p.nom}`,
                      ...(s ? { stockage: s, nom: p.nom } : {}),
                    });
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL) */}
                <img src={p.apercu} alt={`${LIBELLE[p.genre]} : ${p.nom}`} />
              </button>
            ) : p.stockage ? (
              // Fichier copié dans le stockage du compte : un clic l'ouvre (PDF, images…) ou le télécharge,
              // sur l'appareil qui l'a envoyé comme sur les autres.
              <button
                type="button"
                className="piece-zoom piece-fiche piece-ouvrir"
                title={`Ouvrir ${p.nom}`}
                onClick={() => {
                  const s = p.stockage;
                  if (s) void import('@/lib/remote-fichiers').then((m) => m.ouvrirPiece(s, p.nom));
                }}
              >
                <span className="piece-nom">{abregerMilieu(nomAffiche, petit ? 34 : 52)}</span>
                <span className="piece-ext">
                  {p.genre === 'document' ? badgeType(p.nom) : LIBELLE[p.genre]}
                </span>
              </button>
            ) : (
              <span className="piece-fiche">
                <span className={`piece-nom${p.extrait ? ' extrait' : ''}`}>
                  {p.extrait ?? abregerMilieu(nomAffiche, petit ? 34 : 52)}
                </span>
                <span className="piece-ext">
                  {p.genre === 'document' ? badgeType(p.nom) : LIBELLE[p.genre]}
                </span>
              </span>
            )}
            {p.genre === 'video' && (
              <span className="piece-badge" aria-hidden="true">
                <Icon name="play" size={10} stroke={2} />
              </span>
            )}
            {p.genre === 'capture' && p.apercu && (
              <span className="piece-badge" aria-hidden="true">
                <Icon name="pointeur" size={10} stroke={2} />
              </span>
            )}
            {onRetirer && (
              <button
                type="button"
                className="piece-retirer"
                aria-label={`Retirer ${p.nom}`}
                title="Retirer"
                onClick={() => onRetirer(i)}
              >
                <Icon name="x" size={11} stroke={2.6} />
              </button>
            )}
          </div>
        );
      })}
      {Array.from({ length: enLecture }, (_, i) => (
        <div key={`lecture-${i}`} className="piece piece-lecture" role="status">
          <span className="piece-fiche">
            <span className="piece-nom">Lecture…</span>
          </span>
        </div>
      ))}
    </div>
  );
}
