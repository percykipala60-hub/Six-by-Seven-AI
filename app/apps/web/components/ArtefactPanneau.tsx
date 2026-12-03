'use client';

import { copierTexte } from '@/lib/presse-papiers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Diapositives } from './Diapositives';
import { Afficheur } from './Afficheur';
import type { FichierApercu } from './Artefacts';
import { recuperer } from '@/lib/recuperer';
import { PHOTO_RESTAURANT, PHOTO_RESTAURANT_URL } from '@/lib/photos-site';
import { Icon } from './Icon';
import { THEMES, lirePresentation, theme as trouverTheme } from '@/lib/presentation';
import {
  LIBELLE_GENRE,
  blocsDocument,
  documentApercu,
  formatDocument,
  genreArtefact,
  iconeArtefact,
  lireTableau,
  typeMime,
  type Artefact,
} from '@/lib/artefacts';

/**
 * Panneau d'un artefact (lib/artefacts.ts) : à côté de la discussion sur grand écran (comme le volet de Cosinus,
 * html[data-artefact] dans globals.css), en plein écran sur téléphone. Copier, télécharger, passer d'une version à
 * l'autre (même nom de fichier plus loin dans la discussion). Une page s'affiche en aperçu statique : scripts,
 * formulaires et ressources externes bloqués (documentApercu).
 *
 * Chargé à la demande (next/dynamic) : rien de ce code ne pèse sur l'ouverture du Chat.
 */
export default function ArtefactPanneau({
  versions,
  version: versionInitiale,
  fichier,
  onFermer,
}: {
  /** Versions du même fichier, de la plus ancienne à la plus récente. */
  versions: Artefact[];
  version?: number;
  fichier?: FichierApercu;
  onFermer: () => void;
}) {
  const dernier = versions.length - 1;
  const nom = versions[0]?.nom;
  const [version, setVersion] = useState(versionInitiale ?? dernier);
  const [source, setSource] = useState(false); // HTML et tableau : voir le texte brut
  // Page HTML : aperçu sur ordinateur (toute la largeur du panneau) ou sur téléphone (390 px).
  const [telephone, setTelephone] = useState(false);
  const [copie, setCopie] = useState(false);
  const panneau = useRef<HTMLElement>(null);
  useEffect(() => {
    setVersion(Math.min(versionInitiale ?? dernier, dernier));
    setSource(false);
  }, [nom, versionInitiale, dernier]);
  const artefact = versions[Math.min(version, dernier)] ?? versions[dernier];
  const contenu = artefact.contenu;
  const genre = genreArtefact(artefact);
  // Présentation : diapositives lues dans le JSON de Six ; le thème se change ici (aperçu et fichier .pptx).
  const presentation = useMemo(
    () => (genre === 'presentation' ? lirePresentation(contenu) : null),
    [genre, contenu],
  );
  const [theme, setTheme] = useState('');
  useEffect(() => setTheme(presentation?.theme ?? ''), [presentation]);
  const [export_, setExport] = useState<'' | 'encours' | 'erreur'>('');
  const [urlBlob, setUrlBlob] = useState('');
  const format = fichier ? undefined : formatDocument(artefact);
  const [preparation, setPreparation] = useState(false);
  const [blobDocument, setBlobDocument] = useState<Blob | null>(null);
  useEffect(() => {
    setBlobDocument(null);
    setExport('');
    if (!format) return;
    const ctl = new AbortController();
    setPreparation(true);
    const nom = artefact.nom.slice(0, -(format.length + 1));
    async function creer() {
      if (format === 'pdf') {
        const { construirePdfSeven } = await import('@/lib/pdf-seven');
        return (await construirePdfSeven([{ role: 'assistant', content: contenu }], nom)).output(
          'blob',
        );
      }
      const r = await fetch('/api/document', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contenu, nom, format }),
        signal: ctl.signal,
      });
      if (!r.ok) throw new Error('Document indisponible.');
      return r.blob();
    }
    void creer()
      .then((blob) => {
        if (!ctl.signal.aborted) setBlobDocument(blob);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setExport('erreur');
      })
      .finally(() => {
        if (!ctl.signal.aborted) setPreparation(false);
      });
    return () => ctl.abort();
  }, [artefact.nom, contenu, format]);
  const blobApercu = fichier && 'blob' in fichier ? fichier.blob : blobDocument;
  useEffect(() => {
    if (!blobApercu) {
      setUrlBlob('');
      return;
    }
    const url = URL.createObjectURL(blobApercu);
    setUrlBlob(url);
    return () => URL.revokeObjectURL(url);
  }, [blobApercu]);
  const urlFichier = fichier && 'url' in fichier ? fichier.url : urlBlob;
  const estSite = /\.html?$/i.test(artefact.nom);
  const [siteLu, setSiteLu] = useState<{ url: string; contenu: string } | null>(null);
  useEffect(() => {
    if (!fichier || !estSite || !urlFichier) return;
    const ctl = new AbortController();
    recuperer(urlFichier, { signal: ctl.signal })
      .then((r) => (r.ok ? r.text() : undefined))
      .then((texte) => {
        if (typeof texte === 'string' && !ctl.signal.aborted)
          setSiteLu({ url: urlFichier, contenu: texte });
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [fichier, estSite, urlFichier]);
  const htmlSite = fichier ? (siteLu?.url === urlFichier ? siteLu.contenu : undefined) : contenu;

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.artefact = 'ouvert';
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && onFermer();
    document.addEventListener('keydown', surTouche);
    panneau.current?.focus();
    return () => {
      delete html.dataset.artefact;
      document.removeEventListener('keydown', surTouche);
    };
  }, [onFermer]);

  // Téléphone : « Enregistrer ou partager » ouvre la feuille du système (Fichiers, WhatsApp, Mail…). Le fichier
  // est préparé d'avance, car iOS n'ouvre cette feuille qu'au moment même du toucher.
  const [tactile, setTactile] = useState(false);
  const [aPartager, setAPartager] = useState<File | null>(null);
  useEffect(() => {
    const t =
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      matchMedia('(pointer: coarse)').matches;
    setTactile(t);
    setAPartager(null);
    if (!t) return;
    let annule = false;
    (async () => {
      let blob: Blob | null = null;
      if (presentation) {
        const { pptxEnOctets } = await import('@/lib/pptx');
        const octets = await pptxEnOctets(presentation, theme);
        blob = new Blob([octets as BlobPart], {
          type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        });
      } else if (blobApercu) blob = blobApercu;
      else if (!fichier && !(estSite && contenu.includes(PHOTO_RESTAURANT_URL)))
        blob = new Blob([contenu], { type: typeMime(artefact) });
      if (!blob || annule) return;
      const nom =
        presentation && !/\.pptx$/i.test(artefact.nom) ? `${artefact.nom}.pptx` : artefact.nom;
      const f = new File([blob], nom, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare({ files: [f] })) setAPartager(f);
    })().catch(() => {});
    return () => {
      annule = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refait quand le contenu ou le thème change
  }, [presentation, theme, blobApercu, contenu, artefact.nom]);

  async function copier() {
    try {
      await copierTexte(contenu);
      setCopie(true);
      setTimeout(() => setCopie(false), 1600);
    } catch {
      setCopie(false);
    }
  }

  async function telechargerPresentation() {
    if (!presentation) return;
    setExport('encours');
    try {
      const { telechargerPptx } = await import('@/lib/pptx');
      await telechargerPptx(presentation, artefact.nom, theme);
      setExport('');
    } catch {
      setExport('erreur');
    }
  }

  async function telecharger() {
    if (aPartager) {
      void navigator.share({ files: [aPartager] }).catch(() => {});
      return;
    }
    if (presentation) {
      void telechargerPresentation();
      return;
    }
    let blob: Blob;
    try {
      if (blobApercu) blob = blobApercu;
      else if (fichier && 'url' in fichier) {
        setExport('encours');
        const r = await recuperer(fichier.url);
        if (!r.ok) throw new Error('Fichier indisponible.');
        blob = await r.blob();
      } else {
        let source = contenu;
        if (estSite && source.includes(PHOTO_RESTAURANT_URL)) {
          setExport('encours');
          const reponse = await fetch(PHOTO_RESTAURANT);
          if (!reponse.ok) throw new Error('Photo indisponible.');
          const photo = await reponse.blob();
          const data = await new Promise<string>((resolve, reject) => {
            const lecture = new FileReader();
            lecture.onload = () => resolve(String(lecture.result));
            lecture.onerror = () => reject(lecture.error);
            lecture.readAsDataURL(photo);
          });
          source = source.replaceAll(PHOTO_RESTAURANT_URL, data);
        }
        blob = new Blob([source], { type: typeMime(artefact) });
      }
      setExport('');
    } catch {
      setExport('erreur');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = artefact.nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const apercu =
    genre === 'page' || genre === 'tableau' || (genre === 'presentation' && presentation !== null);
  const versEdge = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  function ouvrirSite() {
    if (htmlSite === undefined) return;
    const url = new URL('/apercu-site', window.location.origin);
    url.hash = encodeURIComponent(htmlSite);
    window.open(
      versEdge ? `microsoft-edge:${url.href}` : url.href,
      '_blank',
      'noopener,noreferrer',
    );
  }
  return (
    <aside
      ref={panneau}
      className="volet artefact-panneau"
      aria-label={`Artefact : ${artefact.nom}`}
      tabIndex={-1}
    >
      <div className="artefact-tete">
        <span className="artefact-icone" aria-hidden="true">
          <Icon name={iconeArtefact(genre)} />
        </span>
        <div className="grow">
          <h2 className="artefact-titre" title={artefact.nom}>
            {artefact.nom}
          </h2>
          <p className="artefact-sous">
            {fichier ? 'Fichier' : LIBELLE_GENRE[genre]}
            {!fichier && artefact.langage && genre === 'code' ? ` · ${artefact.langage}` : ''}
          </p>
        </div>
        <button
          type="button"
          className="volet-action"
          aria-label="Fermer l’artefact"
          title="Fermer"
          onClick={onFermer}
        >
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="artefact-barre">
        {versions.length > 1 && (
          <div className="artefact-versions" role="group" aria-label="Versions">
            <button
              type="button"
              className="volet-action"
              aria-label="Version précédente"
              disabled={version <= 0}
              onClick={() => setVersion((v) => Math.max(0, v - 1))}
            >
              <Icon name="back" size={16} />
            </button>
            <span aria-live="polite">
              Version {Math.min(version, dernier) + 1} sur {versions.length}
            </span>
            <button
              type="button"
              className="volet-action"
              aria-label="Version suivante"
              disabled={version >= dernier}
              onClick={() => setVersion((v) => Math.min(dernier, v + 1))}
            >
              <Icon name="chevron" size={16} />
            </button>
          </div>
        )}
        {!fichier && !format && apercu && (
          <div className="artefact-onglets" role="group" aria-label="Affichage">
            <button
              type="button"
              className="volet-onglet"
              aria-pressed={!source}
              onClick={() => setSource(false)}
            >
              {genre === 'page' ? 'Aperçu' : genre === 'presentation' ? 'Diapositives' : 'Tableau'}
            </button>
            <button
              type="button"
              className="volet-onglet"
              aria-pressed={source}
              onClick={() => setSource(true)}
            >
              {genre === 'page' ? 'Code' : 'Texte'}
            </button>
          </div>
        )}
        {!fichier && genre === 'page' && !source && (
          <div className="artefact-ecrans" role="group" aria-label="Taille de l’aperçu">
            <button
              type="button"
              className="volet-action"
              aria-pressed={!telephone}
              aria-label="Aperçu sur ordinateur"
              title="Ordinateur"
              onClick={() => setTelephone(false)}
            >
              <Icon name="panneau" size={16} />
            </button>
            <button
              type="button"
              className="volet-action"
              aria-pressed={telephone}
              aria-label="Aperçu sur téléphone"
              title="Téléphone"
              onClick={() => setTelephone(true)}
            >
              <Icon name="phone" size={16} />
            </button>
          </div>
        )}
        {estSite && (
          <button
            type="button"
            className="volet-onglet"
            onClick={ouvrirSite}
            disabled={htmlSite === undefined}
          >
            {versEdge ? 'Ouvrir dans Edge' : 'Ouvrir dans le navigateur'}
          </button>
        )}
        <span className="grow" />
        {presentation && (
          <a
            className="volet-onglet"
            href="https://www.canva.com/help/powerpoint-import/"
            target="_blank"
            rel="noreferrer"
          >
            Guide d’import Canva
          </a>
        )}
        {!fichier && (
          <button
            type="button"
            className="volet-action"
            aria-label={copie ? 'Copié' : 'Copier'}
            title={copie ? 'Copié' : 'Copier'}
            onClick={() => void copier()}
          >
            <Icon name={copie ? 'check' : 'copy'} size={17} />
          </button>
        )}
        {/* L'aperçu (Afficheur) a déjà son bouton « Télécharger » fixé en bas : pas de flèche en double ici. */}
        {!((fichier || format) && urlFichier && !(fichier && estSite)) && (
          <button
            type="button"
            className="volet-action"
            aria-label={
              tactile
                ? `Enregistrer ou partager (${artefact.nom})`
                : `Télécharger (${artefact.nom})`
            }
            title={
              tactile
                ? 'Enregistrer ou partager'
                : presentation
                  ? 'Télécharger en PowerPoint (.pptx)'
                  : 'Télécharger'
            }
            disabled={export_ === 'encours' || Boolean(format && !blobDocument)}
            onClick={telecharger}
          >
            <Icon name={tactile ? 'partager' : 'down'} size={17} />
          </button>
        )}
      </div>
      {export_ === 'erreur' && (
        <p role="alert" className="seven-erreur artefact-alerte">
          Le fichier n’a pas pu être téléchargé. Réessayez.
        </p>
      )}
      <div className="artefact-corps">
        {fichier && estSite && htmlSite !== undefined ? (
          <iframe
            className="artefact-cadre"
            title={`Aperçu de ${artefact.nom}`}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={documentApercu(htmlSite)}
          />
        ) : fichier || format ? (
          urlFichier ? (
            <Afficheur
              key={urlFichier}
              nom={artefact.nom}
              url={urlFichier}
              ouvrirAilleurs={false}
            />
          ) : preparation ? (
            <p role="status" className="volet-rien">
              Préparation de l’aperçu…
            </p>
          ) : null
        ) : presentation && !source ? (
          <>
            <details className="artefact-themes" key={artefact.nom}>
              <summary>
                <strong>Thèmes PowerPoint</strong>
                <span>{trouverTheme(theme || presentation.theme).nom}</span>
              </summary>
              <div className="artefact-themes-grille" role="group" aria-label="Thèmes PowerPoint">
                {THEMES.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    aria-pressed={t.id === (theme || presentation.theme)}
                    onClick={() => setTheme(t.id)}
                  >
                    <span
                      aria-hidden="true"
                      className="artefact-theme-apercu"
                      style={{
                        background: t.fondFort ?? t.fond,
                        color: t.encreFort,
                        borderBottomColor: t.accent,
                      }}
                    >
                      Aa
                    </span>
                    <span>{t.nom}</span>
                  </button>
                ))}
              </div>
            </details>
            <Diapositives presentation={presentation} theme={theme || presentation.theme} />
          </>
        ) : genre === 'page' && !source ? (
          <iframe
            className={`artefact-cadre${telephone ? ' artefact-cadre-telephone' : ''}`}
            title={`Aperçu : ${artefact.nom}`}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={documentApercu(contenu)}
          />
        ) : genre === 'tableau' && !source ? (
          <Tableau texte={contenu} />
        ) : genre === 'document' ? (
          <Document texte={contenu} />
        ) : (
          <pre className="artefact-code">
            <code>{contenu}</code>
          </pre>
        )}
      </div>
    </aside>
  );
}

function Tableau({ texte }: { texte: string }) {
  const lignes = useMemo(() => lireTableau(texte), [texte]);
  if (!lignes.length) return <p className="volet-rien">Ce tableau est vide.</p>;
  const [entete, ...corps] = lignes;
  return (
    <div className="artefact-tableau">
      <table>
        <thead>
          <tr>
            {entete.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {corps.map((l, i) => (
            <tr key={i}>
              {l.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Document({ texte }: { texte: string }) {
  const blocs = useMemo(() => blocsDocument(texte), [texte]);
  return (
    <div className="artefact-doc">
      {blocs.map((b, i) => {
        if (b.genre === 'titre') {
          const Titre = b.niveau === 1 ? 'h3' : b.niveau === 2 ? 'h4' : 'h5';
          return <Titre key={i}>{b.texte}</Titre>;
        }
        if (b.genre === 'liste') {
          const Liste = b.ordonnee ? 'ol' : 'ul';
          return (
            <Liste key={i}>
              {b.elements.map((e, j) => (
                <li key={j}>{e}</li>
              ))}
            </Liste>
          );
        }
        if (b.genre === 'code')
          return (
            <pre key={i} className="artefact-code">
              <code>{b.texte}</code>
            </pre>
          );
        return <p key={i}>{b.texte}</p>;
      })}
    </div>
  );
}
