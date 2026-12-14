'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';

/**
 * Demandes d'accord de l'app de bureau (contrôle de l'ordinateur, une application, une commande), affichées DANS la
 * conversation (13/12), comme un message de Six avec ses boutons, à la fin du fil (#accord-discussion, posé par
 * SevenChat) ; sur une page sans discussion, au premier plan. La question et la raison dans un bandeau, un
 * cadre avec ce qui est demandé (nom, chemin ou commande, badge), la durée, puis « Refuser » (Échap),
 * « Toujours autoriser » et « Autoriser pour cette session » (Ctrl+Entrée, jusqu'à la fermeture de l'app).
 * L'app de bureau attend la réponse ; si la conversation n'est pas affichée, elle ouvre sa propre fenêtre d'accord
 * (apps/bureau/accord.html, même forme).
 */
type Choix = 'non' | 'une-fois' | 'toujours';
type Element = { nom: string; detail?: string; badge?: string };
type Demande = { id: number; titre: string; texte: string; garanties?: boolean; element?: Element };
type Pont = {
  surDemande: (rappel: (d: Demande) => void) => () => void;
  recu: (id: number) => void;
  repondre: (id: number, choix: Choix) => void;
};

/** L'icône de ce qui est demandé : micro, dossier, notifications, commande, contrôle de l'ordinateur… */
function iconeDe(e: Element): IconName {
  const t = `${e.nom} ${e.badge ?? ''}`.toLowerCase();
  if (/micro/.test(t)) return 'mic';
  if (/notif/.test(t)) return 'bell';
  if (/dossier/.test(t)) return 'dossier';
  if (/commande|terminal/.test(t)) return 'terminal';
  if (/cam[ée]ra|image/.test(t)) return 'image';
  if (/contr[oô]le|ordinateur|application/.test(t)) return 'ordinateur';
  return 'shield';
}

function pont(): Pont | null {
  if (typeof window === 'undefined') return null;
  const p = (window as unknown as { sixBureau?: { accord?: Pont } }).sixBureau?.accord;
  return p?.surDemande ? p : null;
}

export function AccordBureau() {
  const [demandes, setDemandes] = useState<Demande[]>([]);
  useEffect(() => {
    const p = pont();
    if (!p) return;
    return p.surDemande((d) => {
      p.recu(d.id);
      setDemandes((liste) => [...liste.filter((x) => x.id !== d.id), d]);
    });
  }, []);
  const repondre = (d: Demande, choix: Choix) => {
    pont()?.repondre(d.id, choix);
    setDemandes((liste) => liste.filter((x) => x.id !== d.id));
  };
  // Clavier : Échap refuse, Ctrl+Entrée autorise pour cette session (la plus ancienne demande).
  useEffect(() => {
    if (!demandes.length) return;
    const surTouche = (e: KeyboardEvent) => {
      const d = demandes[0];
      if (e.key === 'Escape') {
        e.preventDefault();
        repondre(d, 'non');
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        repondre(d, 'une-fois');
      }
    };
    window.addEventListener('keydown', surTouche, true);
    return () => window.removeEventListener('keydown', surTouche, true);
  });
  // La discussion ouverte reçoit la demande ; sinon, carte au premier plan. Au premier plan seulement, le navigateur
  // intégré (fenêtre native, toujours devant la page) se cache le temps de répondre, sinon elle passe dessous.
  const premiere = demandes[0]?.id;
  const [fil, setFil] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (premiere === undefined) {
      setFil(null);
      return;
    }
    const el = document.getElementById('accord-discussion');
    setFil(el);
    if (el) {
      requestAnimationFrame(() => el.scrollIntoView({ block: 'end', behavior: 'smooth' }));
      return;
    }
    const html = document.documentElement;
    html.dataset.recouvre = '';
    return () => {
      delete html.dataset.recouvre;
    };
  }, [premiere]);
  if (!demandes.length) return null;
  const cartes = demandes.slice(0, 1).map((d) => (
    <div
      key={d.id}
      className="accord-msg"
      role="alertdialog"
      aria-labelledby={`accord-${d.id}`}
      aria-describedby={`accord-${d.id}-texte`}
    >
      <div className="accord-carte">
        <div className="accord-tete">
          <b id={`accord-${d.id}`}>{d.titre}</b>
          <p id={`accord-${d.id}-texte`}>{d.texte}</p>
        </div>
        <div className="accord-corps">
          {d.element && (
            <div className="accord-element">
              <div className="accord-element-ligne">
                <span className="accord-icone" aria-hidden="true">
                  <Icon name={iconeDe(d.element)} size={18} stroke={1.9} />
                </span>
                <span className="accord-nom">{d.element.nom}</span>
                {d.element.badge && <span className="accord-badge">{d.element.badge}</span>}
              </div>
              {d.element.detail && <code className="accord-detail">{d.element.detail}</code>}
            </div>
          )}
          {d.garanties && (
            <ul className="accord-garanties">
              <li>Jamais de mot de passe ni de paiement.</li>
              <li>Une autorisation demandée pour chaque application.</li>
              <li>
                Arrêt immédiat : <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Échap</kbd>
              </li>
            </ul>
          )}
          <p className="accord-note">
            Valable jusqu&apos;à la fermeture de Six, sauf « Toujours autoriser ».
          </p>
          <div className="accord-boutons">
            <button type="button" className="accord-non" onClick={() => repondre(d, 'non')}>
              Refuser <kbd>Échap</kbd>
            </button>
            <span className="accord-espace" />
            <button type="button" className="accord-non" onClick={() => repondre(d, 'toujours')}>
              Toujours autoriser
            </button>
            <button type="button" className="accord-oui" onClick={() => repondre(d, 'une-fois')}>
              Autoriser pour cette session <kbd>Ctrl</kbd>
              <kbd>⏎</kbd>
            </button>
          </div>
        </div>
      </div>
    </div>
  ));
  if (fil)
    return createPortal(
      <div className="seven-msg assistant accord-dans-discussion">
        <span className="six-msg-logo" aria-hidden="true">
          <Logo label="" small />
        </span>
        {cartes}
      </div>,
      fil,
    );
  return createPortal(<div className="accord-premier-plan">{cartes}</div>, document.body);
}
