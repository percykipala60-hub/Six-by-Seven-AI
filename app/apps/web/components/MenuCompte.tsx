'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChoixCompte } from './ChoixCompte';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon, type IconName } from './Icon';
import { useConfirmer } from './Confirmer';
import { deconnecter, type Compte } from '@/lib/compte';
import { lireEtatPremium } from '@/lib/premium-client';
import { forfait as infosForfait } from '@/lib/forfaits';
import { LIEN_CONDITIONS, LIEN_CONFIDENTIALITE, LIEN_MENTIONS, SITE } from '@/lib/liens';

const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const CTRL = MAC ? '⌘' : 'Ctrl';

/** Raccourcis clavier réellement pris en charge par l'app. */
const RACCOURCIS: { touches: string; action: string }[] = [
  { touches: `${CTRL} ,`, action: 'Ouvrir les réglages' },
  { touches: 'Entrée', action: 'Envoyer le message' },
  { touches: 'Maj Entrée', action: 'Aller à la ligne' },
  { touches: 'Échap', action: 'Fermer un menu ou une fenêtre' },
];

/** Dernières nouveautés de Six (panneau « Aide »), de la plus récente à la plus ancienne. */
const NOUVEAUTES: { titre: string; date: string }[] = [
  { titre: 'Nouveau choix d’environnement', date: '1 déc.' },
  { titre: 'Réponses mieux mises en forme', date: '1 déc.' },
  { titre: 'Appareils égaux, retrait par code', date: '29 nov.' },
];

/** Initiales pour l'avatar du menu (« Daniel K » → « DK », « dan@x.com » → « D »). */
function initiales(nom: string): string {
  const mots = nom
    .replace(/@.*/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  return ((mots[0]?.[0] ?? '?') + (mots[1]?.[0] ?? '')).toUpperCase();
}

/** Ctrl+, (⌘, sur Mac) ouvre les réglages, partout dans l'app. */
export function useRaccourciReglages() {
  const router = useRouter();
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === ',' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        router.push('/reglages');
      }
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [router]);
}

function Element({
  icon,
  children,
  apres,
  href,
  externe,
  onClick,
}: {
  icon: IconName;
  children: ReactNode;
  apres?: ReactNode;
  href?: string;
  externe?: boolean;
  onClick?: () => void;
}) {
  const contenu = (
    <>
      <Icon name={icon} size={18} stroke={1.75} />
      <span className="menu-compte-libelle">{children}</span>
      {apres}
    </>
  );
  if (href && externe)
    return (
      <a
        role="menuitem"
        className="menu-compte-el"
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={onClick}
      >
        {contenu}
        <Icon name="externe" size={15} stroke={1.75} />
      </a>
    );
  if (href)
    return (
      <Link role="menuitem" className="menu-compte-el" href={href} onClick={onClick}>
        {contenu}
      </Link>
    );
  return (
    <button type="button" role="menuitem" className="menu-compte-el" onClick={onClick}>
      {contenu}
    </button>
  );
}

/**
 * Menu du compte, ouvert depuis l'avatar : adresse, réglages, raccourcis
 * clavier, aide, informations, forfait, applications et déconnexion.
 */
export function MenuCompte({
  compte,
  ancre,
  onFermer,
}: {
  compte: Compte;
  /**
   * Où s'ouvre le menu : à droite de l'avatar de la barre verticale (« haut »), sous l'avatar de la barre du haut
   * (« bas »), ou au-dessus du compte en bas du panneau de gauche.
   */
  ancre: 'haut' | 'bas' | 'panneau';
  onFermer: () => void;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const [aide, setAideBrut] = useState(false);
  // Panneau « Aide » posé au premier plan (hors de la barre latérale, qui le couperait), à côté du menu.
  const [posAide, setPosAide] = useState<CSSProperties>({});
  // Pas de place à côté du menu (téléphone, menu en pleine largeur) : le panneau s'ouvre dans le menu, sous « Aide ».
  const [aideDedans, setAideDedans] = useState(false);
  const ligneAide = useRef<HTMLDivElement>(null);
  const minuterie = useRef(0);
  const setAide = (v: boolean | ((a: boolean) => boolean)) => {
    window.clearTimeout(minuterie.current);
    setAideBrut((a) => {
      const ouvert = typeof v === 'function' ? v(a) : v;
      const r = ligneAide.current?.getBoundingClientRect();
      const m = boite.current?.getBoundingClientRect();
      if (ouvert && r && m) {
        const place = 320;
        const dedans = m.right + place > window.innerWidth && m.left < place;
        setAideDedans(dedans);
        const aGauche = m.right + place > window.innerWidth;
        setPosAide({
          position: 'fixed',
          zIndex: 450,
          ...(aGauche ? { right: window.innerWidth - m.left + 10 } : { left: m.right + 10 }),
          bottom: Math.max(8, window.innerHeight - r.bottom - 6),
        });
      }
      return ouvert;
    });
  };
  // La souris quitte le menu : on attend un instant (elle va peut-être vers le panneau).
  const fermerAideBientot = () => {
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(() => setAideBrut(false), 220);
  };
  const [raccourcis, setRaccourcis] = useState(false);
  // Raccourcis clavier : seulement avec un clavier et une souris (ordinateur), jamais sur téléphone ou tablette.
  const [clavier, setClavier] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(hover: hover) and (pointer: fine)');
    const suivre = () => setClavier(m.matches);
    suivre();
    m.addEventListener('change', suivre);
    return () => m.removeEventListener('change', suivre);
  }, []);
  const [mettreANiveau, setMettreANiveau] = useState(false);
  const [forfait, setForfait] = useState('');
  const [demande, demander] = useConfirmer();

  useEffect(() => {
    // Le forfait n'apparaît que lorsque le paiement est ouvert et que le compte n'est pas déjà Premium.
    void lireEtatPremium().then((e) => {
      setMettreANiveau(Boolean(e && !e.veille && !e.premium));
      // Le forfait de l'abonné (Plus, Ultra, Ultra+), pas un « Premium » générique.
      setForfait(e?.premium ? infosForfait(e.forfait ?? 'plus').nom : 'Gratuit');
    });
  }, []);
  useEffect(() => {
    boite.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const dehors = (e: PointerEvent) => {
      if (raccourcis || demande) return;
      // Un panneau flottant ouvert depuis ce menu (Changer de compte) en fait partie.
      if ((e.target as Element | null)?.closest?.('[data-flottant]')) return;
      if (!boite.current?.parentElement?.contains(e.target as Node)) onFermer();
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (raccourcis) setRaccourcis(false);
      else if (aide) setAide(false);
      else onFermer();
    };
    document.addEventListener('pointerdown', dehors, true);
    document.addEventListener('keydown', touche);
    return () => {
      document.removeEventListener('pointerdown', dehors, true);
      document.removeEventListener('keydown', touche);
    };
  }, [onFermer, raccourcis, demande, aide]);
  const nom = compte.statut === 'connecte' ? compte.prenom || compte.identifiant : 'Invité';

  return (
    <>
      <div
        ref={boite}
        className={`menu-compte menu-compte-${ancre}`}
        role="menu"
        aria-label="Menu du compte"
      >
        <div className="menu-compte-tete">
          <span className="menu-compte-avatar" aria-hidden="true">
            {compte.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- photo du compte (adresse quelconque)
              <img src={compte.photo} alt="" />
            ) : (
              initiales(nom)
            )}
          </span>
          <span className="menu-compte-qui-textes">
            <b>{nom}</b>
            <small>
              {compte.statut === 'connecte'
                ? [forfait, compte.prenom ? compte.identifiant : ''].filter(Boolean).join(' · ')
                : 'Non connecté'}
            </small>
          </span>
        </div>
        <ChoixCompte />
        <Element
          icon="sliders"
          href="/reglages"
          onClick={onFermer}
          apres={clavier ? <kbd>{CTRL} ,</kbd> : undefined}
        >
          Réglages
        </Element>
        <Element icon="horloge" href="/reglages?v=utilisation" onClick={onFermer}>
          Utilisation
        </Element>
        {clavier && (
          <Element icon="clavier" onClick={() => setRaccourcis(true)}>
            Raccourcis clavier
          </Element>
        )}
        <Element icon="shield" href="/reglages?v=capacites" onClick={onFermer}>
          Capacités
        </Element>
        <hr />
        <div
          ref={ligneAide}
          className="menu-compte-aide-boite"
          onPointerEnter={(e) => e.pointerType === 'mouse' && setAide(true)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && fermerAideBientot()}
        >
          <Element
            icon="aide"
            onClick={() => setAide((a) => !a)}
            apres={<Icon name="suivant" size={15} stroke={2} />}
          >
            Aide
          </Element>
          {aide &&
            (aideDedans ? (x: ReactNode) => x : (x: ReactNode) => createPortal(x, document.body))(
              <div
                className={`menu-compte-aide${aideDedans ? ' dedans' : ''}`}
                role="menu"
                aria-label="Aide"
                data-flottant=""
                style={aideDedans ? undefined : posAide}
                onPointerEnter={() => window.clearTimeout(minuterie.current)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && fermerAideBientot()}
              >
                <p className="menu-compte-aide-titre">Nouveautés</p>
                <ol className="menu-compte-nouveautes">
                  {NOUVEAUTES.map((n) => (
                    <li key={n.titre}>
                      <span>{n.titre}</span>
                      <small>{n.date}</small>
                    </li>
                  ))}
                </ol>
                <hr />
                <Element icon="aide" href={`${SITE}/#questions`} externe>
                  Obtenir de l’aide
                </Element>
                <Element icon="lock" href={LIEN_CONFIDENTIALITE} externe onClick={onFermer}>
                  Confidentialité
                </Element>
                <Element icon="info" href={LIEN_CONDITIONS} externe>
                  Conditions d’utilisation
                </Element>
                <Element icon="info" href={LIEN_MENTIONS} externe>
                  Mentions légales
                </Element>
              </div>,
            )}
        </div>
        <hr />
        {mettreANiveau && (
          <Element icon="haut" href="/reglages?v=forfaits" onClick={onFermer}>
            Mettre le forfait à niveau
          </Element>
        )}
        <Element icon="appareils" href={`${SITE}/telecharger`} externe>
          Obtenir les applications
        </Element>
        {compte.statut === 'connecte' && (
          <>
            <hr />
            <Element
              icon="logout"
              onClick={() =>
                demander({
                  titre: 'Se déconnecter ?',
                  texte:
                    'Votre mémoire reste sur cet appareil. Vous pourrez vous reconnecter à tout moment avec votre adresse e-mail.',
                  action: 'Se déconnecter',
                  onConfirmer: async () => {
                    await deconnecter();
                    onFermer();
                  },
                })
              }
            >
              Se déconnecter
            </Element>
          </>
        )}
      </div>
      {raccourcis && (
        <div className="menu-compte-voile" onPointerDown={() => setRaccourcis(false)}>
          <div
            className="menu-compte-fenetre"
            role="dialog"
            aria-modal="true"
            aria-labelledby="raccourcis-titre"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="menu-compte-fenetre-tete">
              <h2 id="raccourcis-titre">Raccourcis clavier</h2>
              <button
                type="button"
                className="appbar-btn"
                aria-label="Fermer"
                onClick={() => setRaccourcis(false)}
              >
                <Icon name="x" size={18} />
              </button>
            </div>
            <dl>
              {RACCOURCIS.map((r) => (
                <div key={r.action}>
                  <dt>{r.action}</dt>
                  <dd>
                    {r.touches.split(' ').map((t) => (
                      <kbd key={t}>{t}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {demande}
    </>
  );
}
