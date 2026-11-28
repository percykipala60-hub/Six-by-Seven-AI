'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Menu au premier plan, indépendant de ce qui le contient (jamais coupé par un cadre qui défile) : il est placé
 * au-dessus ou en dessous de son bouton selon la place à l'écran. Le clic dans le menu ne le ferme pas
 * (attribut data-flottant, reconnu par les fermetures « clic à côté »).
 */
export function Flottant({
  children,
  className,
  vers = 'auto',
  aligner = 'gauche',
  role = 'menu',
}: {
  children: ReactNode;
  className?: string;
  /** Côté préféré ; il change si la place manque. */
  vers?: 'haut' | 'bas' | 'auto';
  aligner?: 'gauche' | 'droite';
  role?: string;
}) {
  const ancre = useRef<HTMLSpanElement>(null);
  const boite = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({
    position: 'fixed',
    top: 0,
    left: 0,
    visibility: 'hidden',
  });

  useLayoutEffect(() => {
    const placer = () => {
      const a = ancre.current?.parentElement?.getBoundingClientRect();
      const b = boite.current;
      if (!a || !b) return;
      const h = b.offsetHeight;
      const w = b.offsetWidth;
      const dessous = window.innerHeight - a.bottom;
      const dessus = a.top;
      const tientDessous = dessous >= h + 10;
      const tientDessus = dessus >= h + 10;
      const enHaut =
        vers === 'haut'
          ? tientDessus || dessus > dessous
          : vers === 'bas'
            ? !tientDessous && dessus > dessous
            : !tientDessous && (tientDessus || dessus > dessous);
      const gauche = aligner === 'droite' ? a.right - w : a.left;
      setStyle({
        position: 'fixed',
        zIndex: 400,
        left: Math.max(8, Math.min(gauche, window.innerWidth - w - 8)),
        ...(enHaut
          ? { bottom: window.innerHeight - a.top + 6, top: 'auto' }
          : { top: a.bottom + 6, bottom: 'auto' }),
        maxHeight: Math.max(160, (enHaut ? dessus : dessous) - 16),
        visibility: 'visible',
      });
    };
    placer();
    window.addEventListener('resize', placer);
    window.addEventListener('scroll', placer, true);
    return () => {
      window.removeEventListener('resize', placer);
      window.removeEventListener('scroll', placer, true);
    };
  }, [vers, aligner]);

  return (
    <>
      <span ref={ancre} hidden />
      {createPortal(
        <div ref={boite} data-flottant="" role={role} className={className} style={style}>
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
