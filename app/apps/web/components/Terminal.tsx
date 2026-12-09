'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Icon } from './Icon';
import {
  EVT_COMMANDE_SIX,
  ecouterCommandesSix,
  effacerCommandesSix,
  lireCommandesSix,
  texteCommandesSix,
} from '@/lib/terminal-six';

/**
 * Terminal de Cosinus (app de bureau seulement) : un vrai shell de l'ordinateur (PowerShell sous Windows), ouvert
 * dans le dossier de la discussion. Plusieurs onglets, historique des commandes (flèches haut et bas), Ctrl+C ou
 * « Arrêter » pour interrompre, Ctrl+L pour effacer. Seule la personne y tape ; les commandes que Six lance (outil
 * executer_commande) s'affichent en direct dans un onglet « Six », en lecture seule (lib/terminal-six.ts).
 * Le shell tourne dans l'app de bureau (apps/bureau/terminal.cjs) ; la page affiche sa sortie.
 */

type Evenement = { id: number; type: 'sortie' | 'pret' | 'fin'; texte?: string; cwd?: string };
type Reponse<T> = { ok: true; resultat: T } | { ok: false; erreur: string };
type Pont = {
  piloter: <T>(c: Record<string, unknown>) => Promise<Reponse<T>>;
  surEvenement: (rappel: (e: Evenement) => void) => () => void;
};

export function pont(): Pont | null {
  if (typeof window === 'undefined') return null;
  const p = (window as unknown as { sixBureau?: { terminal?: Pont } }).sixBureau?.terminal;
  return p?.piloter ? p : null;
}

/** Vrai dans l'app de bureau (le terminal y est proposé). */
export function terminalDisponible(): boolean {
  return pont() !== null;
}

type Onglet = { id: number; cwd: string; sortie: string; pret: boolean; fini: boolean };

const SORTIE_MAX = 200_000; // caractères gardés par onglet (les plus anciens partent)
/** Onglet « Six » : les commandes lancées par Six, en lecture seule. */
const SIX = -1;
const HISTORIQUE_MAX = 100;

/** Sortie brute du shell → texte lisible : retours chariot Windows, séquences de couleur retirées. */
export function nettoyer(texte: string): string {
  // eslint-disable-next-line no-control-regex -- séquences ANSI envoyées par certains programmes
  return texte.replace(/\r\n/g, '\n').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
}

function invite(cwd: string): string {
  return `PS ${cwd}> `;
}

// ---------- Terminaux ouverts, gardés au niveau de la page ----------
// App de bureau récente (pont version 3) : les terminaux sont des onglets de la barre du haut, à côté du navigateur et
// des fichiers ; ils continuent quand un autre panneau est affiché ou que le volet est replié, et ne s'arrêtent qu'à la
// fermeture de leur onglet. Avant (version 2), ils s'arrêtaient avec le panneau.
type EtatTerminaux = { onglets: Onglet[]; actif: number | null; erreur: string };
let terminaux: EtatTerminaux = { onglets: [], actif: null, erreur: '' };
const abonnes = new Set<() => void>();
let branche = false;
let dossierTerminal = '';

function ongletsEnHaut(): boolean {
  if (typeof window === 'undefined') return false;
  const v = (window as unknown as { sixBureau?: { version?: number } }).sixBureau?.version ?? 0;
  return v >= 3;
}

function changer(f: (e: EtatTerminaux) => EtatTerminaux) {
  terminaux = f(terminaux);
  for (const a of abonnes) a();
  signalerBarre();
}

/** Les onglets de terminal pour la barre du haut : « Six » (commandes de Six), puis Terminal 1, Terminal 2… */
function signalerBarre() {
  if (!ongletsEnHaut()) return;
  const pontBureau = (window as unknown as { sixBureau?: { signaler?: (e: object) => void } })
    .sixBureau;
  const n = terminaux.onglets.length;
  pontBureau?.signaler?.({
    terminaux: {
      actif: terminaux.actif,
      liste: [
        ...(lireCommandesSix().length ? [{ id: SIX, nom: 'Six' }] : []),
        ...terminaux.onglets.map((o, i) => ({
          id: o.id,
          nom: n > 1 ? `Terminal ${i + 1}` : 'Terminal',
        })),
      ],
    },
  });
}

/** Sortie des shells (même quand le panneau est caché) et commandes de la barre du haut : branchées une fois. */
function brancher() {
  const p = pont();
  if (branche || !p) return;
  branche = true;
  p.surEvenement((e) =>
    changer((t) => ({
      ...t,
      onglets: t.onglets.map((o) => {
        if (o.id !== e.id) return o;
        if (e.type === 'sortie') {
          const sortie = (o.sortie + nettoyer(e.texte ?? '')).slice(-SORTIE_MAX);
          return { ...o, sortie };
        }
        if (e.type === 'pret') return { ...o, pret: true, fini: false, cwd: e.cwd ?? o.cwd };
        return { ...o, pret: false, fini: true };
      }),
    })),
  );
  if (!ongletsEnHaut()) return;
  ecouterCommandesSix(() => signalerBarre());
  window.addEventListener(EVT_COMMANDE_SIX, () => changer((t) => ({ ...t, actif: SIX })));
  window.addEventListener('six-bureau', (ev) => {
    const d = (ev as CustomEvent<{ type?: string; id?: number }>).detail;
    if (d?.type === 'terminal-choisir' && typeof d.id === 'number') {
      const id = d.id;
      if (id === SIX || terminaux.onglets.some((o) => o.id === id))
        changer((t) => ({ ...t, actif: id }));
    } else if (d?.type === 'terminal-fermer' && typeof d.id === 'number') {
      if (d.id === SIX) effacerCommandesSix();
      else void fermerTerminal(d.id);
    } else if (d?.type === 'terminal-nouveau') void ouvrirTerminal(dossierTerminal);
    else if (d?.type === 'terminal-tout-fermer') toutFermer();
  });
}

async function ouvrirTerminal(cwd: string) {
  const p = pont();
  if (!p) return;
  const r = await p.piloter<{ id: number; cwd: string }>({ action: 'ouvrir', cwd });
  if (!r.ok) {
    changer((t) => ({ ...t, erreur: r.erreur }));
    return;
  }
  const o = { id: r.resultat.id, cwd: r.resultat.cwd, sortie: '', pret: false, fini: false };
  changer((t) => ({ onglets: [...t.onglets, o], actif: o.id, erreur: '' }));
}

async function fermerTerminal(id: number) {
  const p = pont();
  if (p) await p.piloter({ action: 'fermer', id });
  changer((t) => {
    const reste = t.onglets.filter((o) => o.id !== id);
    return { ...t, onglets: reste, actif: t.actif === id ? (reste.at(-1)?.id ?? null) : t.actif };
  });
}

function toutFermer() {
  const p = pont();
  for (const o of terminaux.onglets) void p?.piloter({ action: 'fermer', id: o.id });
  changer(() => ({ onglets: [], actif: null, erreur: '' }));
}

const sAbonner = (a: () => void) => {
  abonnes.add(a);
  return () => {
    abonnes.delete(a);
  };
};
const lireTerminaux = () => terminaux;

export function Terminal({
  dossier,
  agrandi = false,
  onAgrandir,
  onFermer,
}: {
  dossier: string;
  /** Panneau agrandi (bouton « Réduire ») ou non (« Agrandir »). */
  agrandi?: boolean;
  onAgrandir?: () => void;
  /** Ferme le panneau du terminal (les shells s'arrêtent). */
  onFermer?: () => void;
}) {
  const { onglets, actif, erreur } = useSyncExternalStore(sAbonner, lireTerminaux, lireTerminaux);
  const setActif = (id: number | null) => changer((t) => ({ ...t, actif: id }));
  const setErreur = (e: string) => changer((t) => ({ ...t, erreur: e }));
  const setOnglets = (f: (o: Onglet[]) => Onglet[]) =>
    changer((t) => ({ ...t, onglets: f(t.onglets) }));
  const enHaut = ongletsEnHaut();
  const [saisie, setSaisie] = useState('');
  const historique = useRef<string[]>([]);
  const position = useRef(-1);
  const fin = useRef<HTMLDivElement | null>(null);
  const champ = useRef<HTMLInputElement | null>(null);
  // Commandes de Six : l'onglet « Six » les montre ; une nouvelle commande le met au premier plan.
  const [six, setSix] = useState(lireCommandesSix);
  useEffect(() => {
    const lire = () => setSix(lireCommandesSix());
    const montrer = () => setActif(SIX);
    window.addEventListener(EVT_COMMANDE_SIX, montrer);
    const stop = ecouterCommandesSix(lire);
    return () => {
      stop();
      window.removeEventListener(EVT_COMMANDE_SIX, montrer);
    };
  }, []);
  useEffect(() => {
    dossierTerminal = dossier;
  }, [dossier]);
  const ouvrir = () => ouvrirTerminal(dossier);

  // À l'ouverture du panneau : un premier terminal, sauf s'il y en a déjà (gardés au niveau de la page). Ouvert pour
  // une commande de Six : son onglet suffit (la personne ouvre son propre terminal avec « + »).
  // Ancienne barre (version 2) : les shells se ferment avec le panneau.
  useEffect(() => {
    if (!pont()) return;
    brancher();
    if (!terminaux.onglets.length) {
      if (lireCommandesSix().length) changer((t) => ({ ...t, actif: SIX }));
      else void ouvrirTerminal(dossierTerminal || dossier);
    } else signalerBarre();
    return () => {
      if (!ongletsEnHaut()) toutFermer();
    };
    // Un seul démarrage par ouverture du panneau ; un changement de dossier ne relance pas les shells ouverts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const courant = onglets.find((o) => o.id === actif) ?? null;

  // Toujours en bas de la sortie, comme un terminal.
  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' });
  }, [courant?.sortie, courant?.pret]);

  async function executer(commande: string) {
    const p = pont();
    if (!p || !courant) return;
    if (commande.trim()) {
      historique.current = [...historique.current.filter((h) => h !== commande), commande].slice(
        -HISTORIQUE_MAX,
      );
    }
    position.current = -1;
    if (/^\s*(cls|clear)\s*$/i.test(commande)) {
      effacer();
      return;
    }
    const ligne = `${invite(courant.cwd)}${commande}\n`;
    setOnglets((liste) =>
      liste.map((o) =>
        o.id === courant.id
          ? { ...o, pret: false, fini: false, sortie: (o.sortie + ligne).slice(-SORTIE_MAX) }
          : o,
      ),
    );
    const r = await p.piloter({ action: 'ecrire', id: courant.id, commande });
    if (!r.ok) setErreur(r.erreur);
  }

  function effacer() {
    if (actif === SIX) {
      effacerCommandesSix();
      return;
    }
    if (!courant) return;
    setOnglets((liste) => liste.map((o) => (o.id === courant.id ? { ...o, sortie: '' } : o)));
  }

  async function arreter() {
    const p = pont();
    if (!p || !courant) return;
    await p.piloter({ action: 'arreter', id: courant.id });
  }

  const fermer = fermerTerminal;

  function clavier(e: KeyboardEvent<HTMLInputElement>) {
    const h = historique.current;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!courant?.pret) return;
      const c = saisie;
      setSaisie('');
      void executer(c);
    } else if (e.key === 'ArrowUp' && h.length) {
      e.preventDefault();
      position.current = position.current < 0 ? h.length - 1 : Math.max(0, position.current - 1);
      setSaisie(h[position.current] ?? '');
    } else if (e.key === 'ArrowDown' && position.current >= 0) {
      e.preventDefault();
      position.current += 1;
      if (position.current >= h.length) {
        position.current = -1;
        setSaisie('');
      } else setSaisie(h[position.current] ?? '');
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault();
      void arreter();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      effacer();
    }
  }

  if (!pont())
    return (
      <div className="terminal-indispo">
        <Icon name="terminal" size={26} stroke={1.6} />
        <p>Le terminal est disponible dans l’application Six pour ordinateur.</p>
      </div>
    );

  return (
    <div className="terminal">
      <div className="terminal-onglets" role="tablist" aria-label="Terminaux">
        {/* Barre du haut récente : ses onglets (Six, Terminal 1…) et son « + » remplacent ceux-ci. */}
        {!enHaut && six.length > 0 && (
          <div
            className="terminal-onglet terminal-onglet-six"
            data-actif={actif === SIX || undefined}
          >
            <button
              type="button"
              role="tab"
              aria-selected={actif === SIX}
              title="Commandes lancées par Six (lecture seule)"
              onClick={() => setActif(SIX)}
            >
              <Icon name="terminal" size={13} stroke={2} />
              Six
              {six.some((c) => !c.fin) && (
                <span className="terminal-six-actif" aria-label="en cours" />
              )}
            </button>
          </div>
        )}
        {!enHaut &&
          onglets.map((o, i) => (
            <div key={o.id} className="terminal-onglet" data-actif={o.id === actif || undefined}>
              <button
                type="button"
                role="tab"
                aria-selected={o.id === actif}
                onClick={() => {
                  setActif(o.id);
                  champ.current?.focus();
                }}
              >
                <Icon name="terminal" size={13} stroke={2} />
                Terminal{onglets.length > 1 ? ` ${i + 1}` : ''}
              </button>
              <button
                type="button"
                className="terminal-fermer"
                aria-label={`Fermer le terminal ${i + 1}`}
                onClick={() => void fermer(o.id)}
              >
                <Icon name="x" size={12} stroke={2} />
              </button>
            </div>
          ))}
        {!enHaut && (
          <button
            type="button"
            className="terminal-ajout"
            aria-label="Nouveau terminal"
            title="Nouveau terminal"
            onClick={() => void ouvrir()}
          >
            <Icon name="plus" size={14} stroke={2} />
          </button>
        )}
        <span className="terminal-espace" />
        {courant && !courant.pret && !courant.fini && (
          <button
            type="button"
            className="terminal-arret"
            title="Arrêter la commande (Ctrl+C)"
            onClick={() => void arreter()}
          >
            Arrêter
          </button>
        )}
        <button
          type="button"
          className="terminal-ajout"
          aria-label="Effacer le terminal"
          title="Effacer (Ctrl+L)"
          disabled={!courant && actif !== SIX}
          onClick={effacer}
        >
          <Icon name="trash" size={14} stroke={1.8} />
        </button>
        {onAgrandir && (
          <button
            type="button"
            className="terminal-ajout"
            aria-label={agrandi ? 'Réduire le terminal' : 'Agrandir le terminal'}
            title={agrandi ? 'Réduire' : 'Agrandir'}
            aria-pressed={agrandi}
            onClick={onAgrandir}
          >
            <Icon name={agrandi ? 'reduire' : 'agrandir'} size={14} stroke={1.9} />
          </button>
        )}
        {onFermer && (
          <button
            type="button"
            className="terminal-ajout"
            aria-label="Fermer le panneau du terminal"
            title="Fermer"
            onClick={onFermer}
          >
            <Icon name="x" size={14} stroke={2} />
          </button>
        )}
      </div>
      {erreur && (
        <p className="terminal-erreur" role="alert">
          {erreur}
        </p>
      )}
      {/* Un clic dans la sortie remet le curseur dans la ligne de commande (sauf pendant une sélection). */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className="terminal-ecran"
        onClick={() => {
          if (!window.getSelection()?.toString()) champ.current?.focus();
        }}
      >
        {actif === SIX ? (
          <>
            <pre className="terminal-sortie" aria-live="polite">
              {texteCommandesSix(six)}
            </pre>
            <p className="terminal-fin" ref={fin}>
              Lecture seule : tout ce que Six fait dans cet environnement (les commandes, avec votre
              accord).
            </p>
          </>
        ) : courant ? (
          <>
            <pre className="terminal-sortie" aria-live="polite">
              {courant.sortie}
            </pre>
            {courant.fini ? (
              <p className="terminal-fin">
                Le shell s’est arrêté. Tapez une commande pour le relancer.
              </p>
            ) : null}
            <div className="terminal-ligne" ref={fin}>
              <span className="terminal-invite" aria-hidden="true">
                {courant.pret || courant.fini ? invite(courant.cwd) : ''}
              </span>
              <input
                ref={champ}
                className="terminal-saisie"
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                onKeyDown={clavier}
                aria-label={`Commande, dans ${courant.cwd}`}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- le terminal s'ouvre pour qu'on y tape
                autoFocus
              />
            </div>
          </>
        ) : (
          <p className="terminal-fin">Aucun terminal ouvert. Touchez + pour en ouvrir un.</p>
        )}
      </div>
    </div>
  );
}
