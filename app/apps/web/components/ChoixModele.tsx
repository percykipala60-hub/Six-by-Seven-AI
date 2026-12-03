'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from './Icon';
import { SKILLS, nomSkill, type ChoixSkill } from '@/lib/skills-cosinus';
import type { FournisseurChat } from '@/lib/api-schemas';
import {
  CONDUITES,
  EFFORTS,
  EVT_REGLAGES_MODELE,
  GAMMES,
  REGLAGES_DEFAUT,
  ecrireReglagesModele,
  lireReglagesModele,
  type ReglagesModele,
} from '@/lib/reglages-modele';

const MODELES = [
  { id: 'auto', nom: 'Automatique' },
  { id: 'claude', nom: 'Claude' },
  { id: 'openrouter', nom: 'OpenRouter' },
] as const;

/** Réglages du modèle (gamme, effort, façon de faire), gardés sur l'appareil et partagés entre les menus. */
function useReglagesModele(): [ReglagesModele, (r: Partial<ReglagesModele>) => void] {
  const [r, setR] = useState<ReglagesModele>(REGLAGES_DEFAUT);
  useEffect(() => {
    const lire = () => setR(lireReglagesModele());
    lire();
    window.addEventListener(EVT_REGLAGES_MODELE, lire);
    return () => window.removeEventListener(EVT_REGLAGES_MODELE, lire);
  }, []);
  return [r, (m) => setR(ecrireReglagesModele({ ...lireReglagesModele(), ...m }))];
}

/** Ferme le menu au clic dehors ou avec Échap. */
function useFermeture(ouvert: boolean, zone: RefObject<HTMLDivElement | null>, fermer: () => void) {
  useEffect(() => {
    if (!ouvert) return;
    const surEvenement = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !zone.current?.contains(e.target as Node)
      )
        fermer();
    };
    document.addEventListener('mousedown', surEvenement);
    document.addEventListener('keydown', surEvenement);
    return () => {
      document.removeEventListener('mousedown', surEvenement);
      document.removeEventListener('keydown', surEvenement);
    };
  }, [ouvert, zone, fermer]);
}

type SousMenu = 'effort' | 'focus' | 'fournisseur' | null;

export function ChoixModele({
  skill,
  onSkill,
  avecSkills,
  desactive,
  fournisseur,
  fournisseurs,
  onFournisseur,
}: {
  skill: ChoixSkill;
  onSkill: (s: ChoixSkill) => void;
  avecSkills: boolean;
  desactive?: boolean;
  fournisseur: FournisseurChat | 'auto';
  fournisseurs: string[];
  onFournisseur: (fournisseur: FournisseurChat | 'auto') => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [sousMenu, setSousMenu] = useState<SousMenu>(null);
  const [reglages, changer] = useReglagesModele();
  const zone = useRef<HTMLDivElement>(null);
  const fournisseurChoisi = MODELES.find((m) => m.id === fournisseur) ?? MODELES[0];
  const gamme = GAMMES.find((g) => g.id === reglages.gamme) ?? GAMMES[1];
  const effort = EFFORTS.find((e) => e.id === reglages.effort) ?? EFFORTS[1];
  const fermer = () => {
    setOuvert(false);
    setSousMenu(null);
  };
  useFermeture(ouvert, zone, fermer);
  const basculer = (s: SousMenu) => setSousMenu((v) => (v === s ? null : s));

  return (
    <div className="modele-choix" ref={zone}>
      <button
        type="button"
        className="modele-bouton"
        aria-haspopup="menu"
        aria-expanded={ouvert}
        disabled={desactive}
        onClick={() => {
          setOuvert((o) => !o);
          setSousMenu(null);
        }}
      >
        <span className="modele-actif">{gamme.nom}</span>
        <span className="modele-skill">{effort.nom}</span>
        {avecSkills && skill !== 'auto' && (
          <span className="modele-skill">· {nomSkill(skill)}</span>
        )}
        <Icon name="chevron" size={14} stroke={2} />
      </button>
      {ouvert && (
        <div className="modele-menu" role="menu" aria-label="Modèle">
          {GAMMES.map((g) => (
            <button
              key={g.id}
              type="button"
              role="menuitemradio"
              aria-checked={g.id === gamme.id}
              onClick={() => {
                changer({ gamme: g.id });
                fermer();
              }}
            >
              <span className="modele-ligne">
                <span>{g.nom}</span>
                <small>{g.description}</small>
                {g.avertissement && (
                  <small className="modele-alerte">
                    <Icon name="alert" size={12} stroke={2} /> {g.avertissement}
                  </small>
                )}
              </span>
              {g.id === gamme.id && <Icon name="check" size={16} stroke={2} />}
            </button>
          ))}
          <hr />
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={sousMenu === 'effort'}
            onClick={() => basculer('effort')}
          >
            <span>Effort</span>
            <span className="modele-valeur">
              {effort.nom}
              <Icon name="suivant" size={14} stroke={2} />
            </span>
          </button>
          {sousMenu === 'effort' && (
            <div className="modele-sous-menu" role="menu" aria-label="Effort">
              <p className="modele-note">
                Plus d’effort : des réponses plus fouillées, mais plus lentes, qui utilisent plus
                vite votre forfait.
              </p>
              {EFFORTS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={e.id === effort.id}
                  onClick={() => {
                    changer({ effort: e.id });
                    fermer();
                  }}
                >
                  <span className="modele-ligne-effort">
                    {e.nom}
                    {e.note && (
                      <span
                        className={e.id === 'max' ? 'modele-pastille alerte' : 'modele-pastille'}
                      >
                        {e.note}
                      </span>
                    )}
                  </span>
                  {e.id === effort.id && <Icon name="check" size={16} stroke={2} />}
                </button>
              ))}
            </div>
          )}
          {avecSkills && (
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sousMenu === 'focus'}
              onClick={() => basculer('focus')}
            >
              <span>Focus</span>
              <span className="modele-valeur">
                {nomSkill(skill)}
                <Icon name="suivant" size={14} stroke={2} />
              </span>
            </button>
          )}
          {avecSkills && sousMenu === 'focus' && (
            <div className="modele-sous-menu" role="menu" aria-label="Focus">
              <p className="modele-note">La méthode de travail de Cosinus pour cette discussion.</p>
              {(['auto', ...SKILLS.map((s) => s.id)] as ChoixSkill[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={skill === id}
                  onClick={() => {
                    onSkill(id);
                    fermer();
                  }}
                >
                  <span className="modele-ligne">
                    <span>{nomSkill(id)}</span>
                    <small>
                      {id === 'auto'
                        ? 'Cosinus choisit selon la demande'
                        : SKILLS.find((s) => s.id === id)?.description}
                    </small>
                  </span>
                  {skill === id && <Icon name="check" size={16} stroke={2} />}
                </button>
              ))}
            </div>
          )}
          {!avecSkills && fournisseurs.length > 0 && (
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sousMenu === 'fournisseur'}
              onClick={() => basculer('fournisseur')}
            >
              <span>Fournisseur</span>
              <span className="modele-valeur">
                {fournisseurChoisi.nom}
                <Icon name="suivant" size={14} stroke={2} />
              </span>
            </button>
          )}
          {!avecSkills && sousMenu === 'fournisseur' && (
            <div className="modele-sous-menu" role="menu" aria-label="Fournisseur">
              {MODELES.map((m) => {
                const disponible = m.id === 'auto' || fournisseurs.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={m.id === fournisseurChoisi.id}
                    disabled={!disponible}
                    onClick={() => {
                      onFournisseur(m.id);
                      fermer();
                    }}
                  >
                    <span className="modele-ligne">
                      <span>{m.nom}</span>
                      {m.id === 'auto' && <small>Six choisit le fournisseur</small>}
                      {!disponible && <small>Indisponible sur ce serveur</small>}
                    </span>
                    {m.id === fournisseurChoisi.id && <Icon name="check" size={16} stroke={2} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Façon de faire de Cosinus : quand Six demande votre accord. « Sans restrictions » est à part et se confirme : Six
 * lance alors ses commandes sans demander (les commandes dangereuses restent toujours refusées).
 */
export function ChoixConduite({ desactive }: { desactive?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [reglages, changer] = useReglagesModele();
  const zone = useRef<HTMLDivElement>(null);
  const actuelle = CONDUITES.find((c) => c.id === reglages.conduite) ?? CONDUITES[0];
  const libre = actuelle.id === 'sans-restrictions';
  const fermer = () => {
    setOuvert(false);
    setConfirmer(false);
  };
  useFermeture(ouvert, zone, fermer);
  // Menu ouvert : 1 à 4 choisissent la façon de faire, comme indiqué à droite de chaque ligne.
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      const c = CONDUITES[Number(e.key) - 1];
      if (!c || c.id === 'sans-restrictions' || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      changer({ conduite: c.id });
      setOuvert(false);
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  });

  return (
    <div className="modele-choix conduite-choix" ref={zone}>
      <button
        type="button"
        className={libre ? 'modele-bouton conduite-libre' : 'modele-bouton'}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        disabled={desactive}
        title={actuelle.description}
        onClick={() => {
          setOuvert((o) => !o);
          setConfirmer(false);
        }}
      >
        <span className="modele-actif">{actuelle.nom}</span>
        <Icon name="chevron" size={14} stroke={2} />
      </button>
      {ouvert && (
        <div className="modele-menu" role="menu" aria-label="Façon de faire">
          <p className="modele-titre">Façon de faire</p>
          {CONDUITES.filter((c) => c.id !== 'sans-restrictions').map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="menuitemradio"
              aria-checked={c.id === actuelle.id}
              onClick={() => {
                changer({ conduite: c.id });
                fermer();
              }}
            >
              <span className="modele-ligne">
                <span>{c.nom}</span>
                <small>{c.description}</small>
              </span>
              <span className="modele-valeur">
                {c.id === actuelle.id ? (
                  <Icon name="check" size={16} stroke={2} />
                ) : (
                  <kbd>{i + 1}</kbd>
                )}
              </span>
            </button>
          ))}
          <hr />
          {libre ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                changer({ conduite: 'auto' });
                fermer();
              }}
            >
              <span className="modele-ligne">
                <span>Sans restrictions</span>
                <small>Activé : Six lance ses commandes sans demander</small>
              </span>
              <span className="modele-valeur">Désactiver</span>
            </button>
          ) : confirmer ? (
            <button
              type="button"
              role="menuitem"
              className="conduite-confirmer"
              onClick={() => {
                changer({ conduite: 'sans-restrictions' });
                fermer();
              }}
            >
              <span className="modele-ligne">
                <span>Confirmer : sans restrictions</span>
                <small>Six lancera ses commandes sans vous demander (sauf les dangereuses)</small>
              </span>
            </button>
          ) : (
            <button type="button" role="menuitem" onClick={() => setConfirmer(true)}>
              <span>Sans restrictions</span>
              <span className="modele-valeur">Activer</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
