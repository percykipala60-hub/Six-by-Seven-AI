'use client';

import { useEffect, useState } from 'react';
import { entetesCompte } from './premium-client';
import { FICHIER_INSTRUCTIONS, INSTRUCTIONS_DOSSIER_MAX } from './travail';

/**
 * Lecture des fichiers de l'explorateur. Les fichiers du Cloud (/api/cloud/…) demandent la session du compte :
 * l'en-tête est ajouté ici. Une image, une vidéo ou un son du Cloud ne peut pas porter d'en-tête dans « src » : il
 * est d'abord téléchargé, puis affiché depuis une adresse locale (blob:).
 */
export const estCloud = (url: string) => url.startsWith('/api/cloud/');

/**
 * Adresse de l'espace de travail local. Dans l'app de bureau, c'est elle qui lit les dossiers de l'ordinateur
 * (six-espace://… dans l'app Electron, https://espace.six.invalid/… dans Six pour Windows) : le site en ligne n'y a
 * pas accès. Ailleurs, le serveur local (/api/sixtouch/espace).
 */
export function urlEspace(): string {
  if (typeof window === 'undefined') return '/api/sixtouch/espace';
  const pont = (window as unknown as { sixBureau?: { espaceLocal?: string } }).sixBureau;
  return pont?.espaceLocal || '/api/sixtouch/espace';
}

/** L'espace est servi par l'app de l'ordinateur (Electron ou Windows), pas par un serveur. */
export function espaceSurOrdinateur(): boolean {
  return urlEspace() !== '/api/sixtouch/espace';
}

/**
 * Instructions d'un projet Cosinus écrites dans son dossier de travail (SIX.md à la racine), lues sur l'ordinateur
 * par l'app de bureau ou le serveur local. '' s'il n'y en a pas ou si l'espace ne répond pas vite.
 */
export async function lireInstructionsDossier(dossier: string): Promise<string> {
  try {
    const r = await fetch(avecDossier(dossier, { f: FICHIER_INSTRUCTIONS }), {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return '';
    return (await r.text()).trim().slice(0, INSTRUCTIONS_DOSSIER_MAX);
  } catch {
    return '';
  }
}

export function avecDossier(dossier: string, params: Record<string, string>): string {
  const cloud = dossier.startsWith('cloud:') ? dossier.slice(6) : '';
  const base = cloud ? '/api/cloud/espace' : urlEspace();
  const q = new URLSearchParams({
    ...(cloud ? { e: cloud } : dossier ? { d: dossier } : {}),
    ...params,
  }).toString();
  return q ? `${base}?${q}` : base;
}

export async function recuperer(url: string, init: RequestInit = {}): Promise<Response> {
  const auth = estCloud(url) ? await entetesCompte() : {};
  return fetch(url, {
    cache: 'no-store',
    ...init,
    headers: { ...auth, ...(init.headers as Record<string, string> | undefined) },
  });
}

/** Adresse utilisable dans src/href : telle quelle en local, en blob: pour le Cloud (libérée ensuite). */
export function useSourceMedia(url: string): string {
  const [source, setSource] = useState(estCloud(url) ? '' : url);
  useEffect(() => {
    if (!estCloud(url)) {
      setSource(url);
      return;
    }
    let lien = '';
    let annule = false;
    setSource('');
    recuperer(url)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b || annule) return;
        lien = URL.createObjectURL(b);
        setSource(lien);
      })
      .catch(() => {});
    return () => {
      annule = true;
      if (lien) URL.revokeObjectURL(lien);
    };
  }, [url]);
  return source;
}
