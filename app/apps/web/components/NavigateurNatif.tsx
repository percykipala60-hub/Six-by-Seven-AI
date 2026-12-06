'use client';

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { PoigneeNavigateur } from './NavigateurComplet';
import { Icon } from './Icon';
import { Afficheur } from './Afficheur';
import {
  ecouterFil,
  lireFil,
  lirePieces,
  type MessageFil,
  type PieceFil,
} from '@/lib/fil-flottant';

/**
 * Navigateur de Cosinus dans l'application de bureau (apps/bureau) : un vrai navigateur Chromium posé par l'app de
 * bureau exactement sur cette zone. Tous les sites s'affichent, nets et fluides. Ici, on ne fait que lui donner sa
 * place (position et taille), l'adresse à ouvrir, et suivre ce qu'il affiche.
 */

export type EtatNatif = {
  url: string;
  titre: string;
  charge: boolean;
  retour: boolean;
  avant: boolean;
};
type PontBureau = {
  version: number;
  navigateur: {
    /** Discussion affichée : ses propres onglets et son propre profil (cookies, connexions aux sites). */
    contexte?: (contexte: string) => Promise<boolean>;
    /** Premier message d'une discussion : son brouillon de navigation devient le sien. */
    adopter?: (de: string, vers: string) => Promise<boolean>;
    afficher: (b: { x: number; y: number; largeur: number; hauteur: number }) => Promise<boolean>;
    cacher: () => Promise<boolean>;
    capture?: () => Promise<string | null>;
    /** Sélection en direct dans la page : attend un clic sur un élément (null : Échap, fin ou autre page). */
    selectionner?: () => Promise<ElementSelectionne | null>;
    finSelection?: () => Promise<boolean>;
    /** Barre de saisie posée PAR-DESSUS le site (couche transparente de l'app de bureau). */
    flottant?: (
      b: { x: number; y: number; largeur: number; hauteur: number },
      etat: EtatCouche,
    ) => Promise<boolean>;
    cacherFlottant?: () => Promise<boolean>;
    surFlottant?: (
      f: (m: {
        type: string;
        texte?: string;
        hauteur?: number;
        nom?: string;
        mime?: string;
        donnees?: ArrayBuffer | Uint8Array;
        index?: number;
        outil?: string;
      }) => void,
    ) => () => void;
    ouvrir: (url: string) => Promise<boolean>;
    retour: () => Promise<boolean>;
    avant: () => Promise<boolean>;
    recharger: () => Promise<boolean>;
    etat: () => Promise<boolean>;
    surEtat: (f: (e: EtatNatif) => void) => () => void;
    nouvelOnglet?: (url?: string) => Promise<boolean>;
    choisirOnglet?: (id: number) => Promise<boolean>;
    fermerOnglet?: (id: number) => Promise<boolean>;
    rechercher?: (
      texte: string,
      options?: { suite?: boolean; precedent?: boolean },
    ) => Promise<boolean>;
    arreterRecherche?: () => Promise<boolean>;
    menu?: (x: number, y: number) => Promise<boolean>;
    surOnglets?: (f: (e: { actif: number; onglets: OngletNatif[] }) => void) => () => void;
    surCommande?: (f: (c: { type: string }) => void) => () => void;
    surRecherche?: (f: (r: { trouves: number; position: number }) => void) => () => void;
  };
};
/** État affiché par la barre posée par-dessus le site. */
type EtatCouche = {
  reduit?: boolean;
  conversation?: boolean;
  /** Derniers messages, quand la conversation est ouverte (affichée dans la couche, au-dessus du site). */
  fil?: MessageFil[];
  pieces?: PieceFil[];
  couleurs: Record<string, string>;
  logo?: string;
  /** Petite barre des repères : affichée, outil choisi, repères en cours ; seule (sans la barre de saisie). */
  outils?: boolean;
  outil?: string;
  actifs?: boolean;
  seulementOutils?: boolean;
};

/** Élément choisi par la personne dans la vraie page (sélection en direct). */
export type ElementSelectionne = {
  n: number;
  balise: string;
  texte: string;
  lien: string;
  selecteur: string;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
  page: { largeur: number; hauteur: number };
  /** Image de l'élément seul (data URL), ou null. */
  image: string | null;
};
export type OngletNatif = { id: number; titre: string; url: string; charge: boolean };

/**
 * Bas de la place libre pour la page : le navigateur natif passe au-dessus de tout le HTML de l'app, donc il s'arrête
 * juste au-dessus de la barre de saisie flottante (et de la conversation dépliée, ou de la bulle quand elle est
 * réduite) pour qu'elles restent toujours visibles et utilisables.
 */
function basLibre(r: DOMRect, couche = false): number {
  const html = document.documentElement;
  // Discussion réduite : sa bulle est dans la rangée d'onglets, la page va jusqu'en bas.
  if (!html.hasAttribute('data-chat-flottant') || html.hasAttribute('data-chat-reduit'))
    return r.bottom;
  // Barre (et conversation) posées par-dessus le site (app de bureau) : la page garde toute sa hauteur.
  if (couche) return r.bottom;
  const choix = couche
    ? '.seven-fil'
    : html.hasAttribute('data-chat-ouvert')
      ? '.seven-composer, .chat-flottant-outils, .seven-fil'
      : '.seven-composer, .chat-flottant-outils';
  let bas = r.bottom;
  document.querySelectorAll<HTMLElement>(choix).forEach((o) => {
    const q = o.getBoundingClientRect();
    if (!q.width || !q.height) return;
    if (q.right <= r.left || q.left >= r.right || q.bottom <= r.top || q.top >= r.bottom) return;
    bas = Math.min(bas, q.top - 10);
  });
  return Math.max(r.top, bas);
}

/** Le pont de l'application de bureau, s'il existe (absent dans un navigateur web ordinaire). */
export function pontBureau(): PontBureau | null {
  if (typeof window === 'undefined') return null;
  const p = (window as unknown as { sixBureau?: PontBureau }).sixBureau;
  return p?.navigateur ? p : null;
}

export function NavigateurNatif({
  contexte,
  url,
  rechargement,
  onAdresse,
  poignee,
  masque,
}: {
  /** Discussion (« chat:… » ou « cosinus:… ») : rien ne se partage avec les autres discussions. */
  contexte: string;
  url: string;
  rechargement: number;
  onAdresse: (url: string) => void;
  poignee?: Ref<PoigneeNavigateur>;
  /** Quelque chose s'affiche par-dessus la page (annotations) : le navigateur se retire le temps qu'il faut. */
  masque?: boolean;
}) {
  const zone = useRef<HTMLDivElement>(null);
  // Hauteur de la barre posée par-dessus le site (elle la signale quand elle grandit : plusieurs lignes, pièces).
  const hauteurCouche = useRef(104);
  const [charge, setCharge] = useState(false);
  const rappel = useRef(onAdresse);
  rappel.current = onAdresse;
  const derniere = useRef('');
  const pont = pontBureau();

  // En premier (avant d'afficher ou d'ouvrir une page) : les onglets de cette discussion seulement.
  useEffect(() => {
    void pont?.navigateur.contexte?.(contexte);
  }, [pont, contexte]);

  useImperativeHandle(
    poignee,
    () => ({
      retour: () => void pont?.navigateur.retour(),
      avant: () => void pont?.navigateur.avant(),
      ouvrir: (u: string) => {
        derniere.current = u;
        void pont?.navigateur.ouvrir(u);
      },
    }),
    [pont],
  );

  /*
   * Document que Chromium n'affiche pas (Word, Excel, PowerPoint), ouvert depuis le navigateur : l'afficheur de Six
   * le montre à la place de la page (le navigateur natif se retire le temps qu'il soit ouvert).
   */
  const [document_, setDocument] = useState<{ nom: string; url: string } | null>(null);
  useEffect(() => {
    const n = pont?.navigateur;
    if (!n?.surCommande) return;
    return n.surCommande((c) => {
      const d = c as { type: string; nom?: string; donnees?: ArrayBuffer | Uint8Array };
      if (d.type !== 'document' || !d.nom || !d.donnees) return;
      const url = URL.createObjectURL(new Blob([d.donnees]));
      setDocument((avant) => {
        if (avant) URL.revokeObjectURL(avant.url);
        return { nom: d.nom ?? 'document', url };
      });
    });
  }, [pont]);
  const fermerDocument = () =>
    setDocument((avant) => {
      if (avant) URL.revokeObjectURL(avant.url);
      return null;
    });

  // Un écran recouvre la page (image agrandie, fenêtre de confirmation…) : le navigateur natif, qui passerait
  // par-dessus, se cache le temps qu'il soit ouvert.
  const [recouvert, setRecouvert] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const lire = () => setRecouvert(html.hasAttribute('data-recouvre'));
    lire();
    const obs = new MutationObserver(lire);
    obs.observe(html, { attributes: true, attributeFilter: ['data-recouvre'] });
    return () => obs.disconnect();
  }, []);

  // Place et taille : suivies en continu (redimensionnement du volet, de la fenêtre) ; retiré en quittant la vue.
  useEffect(() => {
    const el = zone.current;
    if (!pont || !el) return;
    if (masque || recouvert || document_) {
      void pont.navigateur.cacher();
      return;
    }
    let image = 0;
    const html = document.documentElement;
    const placer = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        // Barre de saisie par-dessus le site : seulement quand la discussion est devenue la barre flottante.
        const couche = Boolean(pont.navigateur.flottant) && html.hasAttribute('data-chat-flottant');
        // Petite barre des repères (Volet.tsx publie data-reperes-*) : sur la barre posée, ou seule en bas au milieu.
        const outils = {
          outils: html.hasAttribute('data-reperes-outils'),
          outil: html.dataset.reperesOutil ?? '',
          actifs: html.hasAttribute('data-reperes-actifs'),
        };
        void pont.navigateur.afficher({
          x: r.left,
          y: r.top,
          largeur: r.width,
          hauteur: Math.max(0, basLibre(r, couche) - r.top),
        });
        if (couche) {
          html.dataset.coucheFlottante = '';
          const reduit = html.hasAttribute('data-chat-reduit');
          const style = getComputedStyle(html);
          const couleurs = Object.fromEntries(
            ['--card', '--ink', '--muted', '--line', '--brand'].map((k) => [
              k,
              style.getPropertyValue(k).trim(),
            ]),
          );
          const largeur = Math.min(640, r.width - 32);
          const h = hauteurCouche.current;
          void pont.navigateur.flottant?.(
            reduit
              ? { x: r.right - 58, y: r.bottom - 58, largeur: 40, hauteur: 40 }
              : {
                  x: r.left + (r.width - largeur) / 2,
                  y: r.bottom - h - 16,
                  largeur,
                  hauteur: h,
                },
            {
              reduit,
              conversation: html.hasAttribute('data-chat-ouvert'),
              fil: html.hasAttribute('data-chat-ouvert') ? lireFil() : [],
              pieces: lirePieces(),
              couleurs,
              logo: `${location.origin}/icon.png`,
              ...outils,
            },
          );
        } else if (outils.outils && pont.navigateur.flottant) {
          delete html.dataset.coucheFlottante;
          const style = getComputedStyle(html);
          void pont.navigateur.flottant(
            { x: r.left + r.width / 2 - 130, y: r.bottom - 64, largeur: 260, hauteur: 52 },
            {
              seulementOutils: true,
              couleurs: Object.fromEntries(
                ['--card', '--ink', '--muted', '--line', '--brand'].map((k) => [
                  k,
                  style.getPropertyValue(k).trim(),
                ]),
              ),
              ...outils,
            },
          );
        } else {
          delete html.dataset.coucheFlottante;
          void pont.navigateur.cacherFlottant?.();
        }
      });
    };
    const finFil = ecouterFil(placer);
    // Actions de la barre posée par-dessus le site : transmises à la discussion (SevenChat).
    const finCouche = pont.navigateur.surFlottant?.((m) => {
      if (m.type === 'taille' && typeof m.hauteur === 'number') {
        if (Math.abs(m.hauteur - hauteurCouche.current) > 1) {
          hauteurCouche.current = m.hauteur;
          placer();
        }
      } else if (m.type === 'envoyer' && m.texte)
        window.dispatchEvent(new CustomEvent('six-flottant-envoyer', { detail: m.texte }));
      else if (m.type === 'fichier' && m.donnees && m.nom) {
        const f = new File([m.donnees], m.nom, { type: m.mime || '' });
        window.dispatchEvent(new CustomEvent('six-flottant-fichiers', { detail: [f] }));
      } else if (m.type === 'retirer' && typeof m.index === 'number')
        window.dispatchEvent(new CustomEvent('six-flottant-retirer', { detail: m.index }));
      else if (m.type === 'reduire') window.dispatchEvent(new Event('six-chat-reduire'));
      else if (m.type === 'agrandir') window.dispatchEvent(new Event('six-chat-afficher'));
      else if (m.type === 'conversation') window.dispatchEvent(new Event('six-chat-conversation'));
      else if (m.type === 'outil' && typeof m.outil === 'string')
        window.dispatchEvent(new CustomEvent('six-outil-repere', { detail: m.outil }));
      else if (m.type === 'masquer-outils') window.dispatchEvent(new Event('six-outils-masquer'));
    });
    placer();
    // Navigateur natif affiché : la bulle flottante de la discussion laisse la place à celle de la rangée d'onglets.
    document.documentElement.dataset.navigateurNatif = '';
    const obs = new ResizeObserver(placer);
    obs.observe(el);
    // La barre de saisie flottante (ou sa bulle) reste toujours visible : la page s'arrête juste au-dessus.
    document.querySelectorAll('.seven-composer, .seven-fil').forEach((n) => obs.observe(n));
    const obsBarre = new MutationObserver(placer);
    obsBarre.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-chat-flottant',
        'data-chat-reduit',
        'data-chat-ouvert',
        'data-pieces-jointes',
        'data-theme',
        'data-accent',
        'data-reperes-outils',
        'data-reperes-outil',
        'data-reperes-actifs',
      ],
    });
    window.addEventListener('resize', placer);
    // Le volet peut bouger sans changer de taille (barre latérale repliée, animation) : on se recale aussi à la fin des transitions.
    document.addEventListener('transitionend', placer);
    return () => {
      cancelAnimationFrame(image);
      obs.disconnect();
      obsBarre.disconnect();
      window.removeEventListener('resize', placer);
      document.removeEventListener('transitionend', placer);
      delete document.documentElement.dataset.navigateurNatif;
      delete document.documentElement.dataset.coucheFlottante;
      finCouche?.();
      finFil();
      void pont.navigateur.cacherFlottant?.();
      void pont.navigateur.cacher();
    };
  }, [pont, masque, recouvert, document_]);

  useEffect(() => {
    if (!pont) return;
    const fin = pont.navigateur.surEtat((e) => {
      setCharge(e.charge);
      // Onglet vide (nouvel onglet) : la barre d'adresse se vide aussi.
      if (!e.url || e.url === 'about:blank') {
        if (derniere.current) {
          derniere.current = '';
          rappel.current('');
        }
      } else if (/^(https?|file):\/\//.test(e.url) && e.url !== derniere.current) {
        derniere.current = e.url;
        rappel.current(e.url);
      }
    });
    void pont.navigateur.etat();
    return fin;
  }, [pont]);

  // Adresse tapée dans la barre (pas celle où la page est allée d'elle-même).
  useEffect(() => {
    if (!pont || !url || url === derniere.current) return;
    // Une autre page demandée : le document affiché par-dessus laisse la place.
    if (!/\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$/i.test(url)) fermerDocument();
    derniere.current = url;
    void pont.navigateur.ouvrir(url);
  }, [pont, url]);

  const premier = useRef(rechargement);
  useEffect(() => {
    if (pont && rechargement !== premier.current) void pont.navigateur.recharger();
  }, [pont, rechargement]);

  return (
    <div ref={zone} className="volet-natif">
      {charge && !document_ && <span className="volet-complet-charge" aria-hidden="true" />}
      {document_ && (
        <div className="natif-document">
          <div className="natif-document-tete">
            <span title={document_.nom}>{document_.nom}</span>
            <button type="button" onClick={fermerDocument} aria-label="Fermer le document">
              <Icon name="x" size={13} stroke={2.2} />
            </button>
          </div>
          <div className="natif-document-contenu">
            <Afficheur nom={document_.nom} url={document_.url} ouvrirAilleurs={false} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Rangée d'onglets du navigateur de l'app de bureau (au-dessus de la barre d'adresse). */
export function OngletsNatifs({ onNouvel }: { onNouvel?: () => void }) {
  const pont = pontBureau();
  const [etat, setEtat] = useState<{ actif: number; onglets: OngletNatif[] }>({
    actif: 0,
    onglets: [],
  });
  useEffect(() => {
    if (!pont?.navigateur.surOnglets) return;
    const fin = pont.navigateur.surOnglets(setEtat);
    void pont.navigateur.etat();
    return fin;
  }, [pont]);
  const n = pont?.navigateur;
  if (!n?.nouvelOnglet) return null;
  const libelle = (o: OngletNatif) => {
    if (o.titre && o.titre !== o.url) return o.titre;
    try {
      const u = new URL(o.url);
      // Fichier de l'ordinateur : son nom.
      if (u.protocol === 'file:')
        return decodeURIComponent(u.pathname.split('/').pop() ?? '') || 'Fichier';
      return u.hostname.replace(/^www\./, '') || 'Nouvel onglet';
    } catch {
      return 'Nouvel onglet';
    }
  };
  return (
    <div className="nav-onglets" role="tablist" aria-label="Onglets du navigateur">
      {etat.onglets.map((o) => (
        <div
          key={o.id}
          className={`nav-onglet${o.id === etat.actif ? ' actif' : ''}`}
          title={o.url || libelle(o)}
        >
          <button
            type="button"
            role="tab"
            aria-selected={o.id === etat.actif}
            className="nav-onglet-titre"
            onClick={() => void n.choisirOnglet?.(o.id)}
          >
            {o.charge && <span className="nav-onglet-charge" aria-hidden="true" />}
            <span>{libelle(o)}</span>
          </button>
          <button
            type="button"
            className="nav-onglet-fermer"
            aria-label={`Fermer l'onglet ${libelle(o)}`}
            onClick={() => void n.fermerOnglet?.(o.id)}
          >
            <Icon name="x" size={12} stroke={2.2} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="nav-onglet-nouveau"
        aria-label="Nouvel onglet (Ctrl+T)"
        title="Nouvel onglet (Ctrl+T)"
        onClick={() => {
          void n.nouvelOnglet?.();
          onNouvel?.();
        }}
      >
        <Icon name="plus" size={15} stroke={2} />
      </button>
      {/* Discussion réduite : sa bulle se pose ici (pas par-dessus la page, que le navigateur natif recouvrirait). */}
      <button
        type="button"
        className="nav-onglet-discussion"
        aria-label="Afficher la discussion"
        title="Afficher la discussion"
        onClick={() => window.dispatchEvent(new Event('six-chat-afficher'))}
      >
        <Icon name="chat" size={16} stroke={1.9} />
      </button>
    </div>
  );
}

/** Bouton « ⋯ » : menu de réglages du navigateur (zoom, recherche, impression, capture, données…). */
export function BoutonMenuNatif() {
  const pont = pontBureau();
  if (!pont?.navigateur.menu) return null;
  return (
    <button
      type="button"
      className="volet-action"
      aria-label="Plus d'options du navigateur"
      title="Plus d'options"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        void pont.navigateur.menu?.(Math.round(r.right - 260), Math.round(r.bottom + 4));
      }}
    >
      <Icon name="plus-points" size={16} stroke={2.4} />
    </button>
  );
}

/** Recherche dans la page (Ctrl+F ou menu ⋯) : une petite barre sous la barre d'adresse. */
export function RechercheNatif({ onHistorique }: { onHistorique: () => void }) {
  const pont = pontBureau();
  const [ouverte, setOuverte] = useState(false);
  const [texte, setTexte] = useState('');
  const [resultat, setResultat] = useState({ trouves: 0, position: 0 });
  const champ = useRef<HTMLInputElement>(null);
  const rappel = useRef(onHistorique);
  rappel.current = onHistorique;
  useEffect(() => {
    const n = pont?.navigateur;
    if (!n?.surCommande || !n.surRecherche) return;
    const a = n.surCommande((c) => {
      if (c.type === 'rechercher') {
        setOuverte(true);
        setTimeout(() => champ.current?.select(), 0);
      } else if (c.type === 'historique') rappel.current();
    });
    const b = n.surRecherche(setResultat);
    return () => {
      a();
      b();
    };
  }, [pont]);
  if (!ouverte) return null;
  const fermer = () => {
    setOuverte(false);
    setTexte('');
    void pont?.navigateur.arreterRecherche?.();
  };
  return (
    <div className="volet-recherche" role="search">
      <Icon name="search" size={14} stroke={2} />
      <input
        ref={champ}
        type="search"
        aria-label="Rechercher dans la page"
        placeholder="Rechercher dans la page"
        value={texte}
        onChange={(e) => {
          setTexte(e.target.value);
          void pont?.navigateur.rechercher?.(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            fermer();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            void pont?.navigateur.rechercher?.(texte, { suite: true, precedent: e.shiftKey });
          }
        }}
      />
      <span className="volet-recherche-compte">
        {texte ? `${resultat.position}/${resultat.trouves}` : ''}
      </span>
      <button
        type="button"
        className="volet-action"
        aria-label="Résultat précédent"
        onClick={() => void pont?.navigateur.rechercher?.(texte, { suite: true, precedent: true })}
      >
        <Icon name="up" size={14} stroke={2} />
      </button>
      <button
        type="button"
        className="volet-action"
        aria-label="Résultat suivant"
        onClick={() => void pont?.navigateur.rechercher?.(texte, { suite: true })}
      >
        <Icon name="down" size={14} stroke={2} />
      </button>
      <button
        type="button"
        className="volet-action"
        aria-label="Fermer la recherche"
        onClick={fermer}
      >
        <Icon name="x" size={14} stroke={2} />
      </button>
    </div>
  );
}
