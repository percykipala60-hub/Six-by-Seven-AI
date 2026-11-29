'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SKILLS } from '@/lib/skills-cosinus';
import { lireGithub } from '@/lib/github';
import { lireEtatSupabase } from '@/lib/supabase-connecteur';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { estBureau } from '@/lib/plateforme';
import { Icon, type IconName } from './Icon';
import { connecteursExternes } from './ConnecteurExterne';

type Outil = {
  logo?: string;
  nom: string;
  description: string;
  icone: IconName;
  couleur: string;
  vue: string;
  href?: string;
};
const connecteurs: Outil[] = [
  {
    nom: 'GitHub',
    logo: '/plugins/github.svg',
    description: 'Connecter des dépôts et gérer leurs accès',
    icone: 'code',
    couleur: '#45526d',
    vue: 'cloud#github',
  },
  {
    nom: 'Supabase',
    description: 'Associer un projet à un environnement Cosinus',
    icone: 'dossier',
    couleur: '#237858',
    vue: 'cloud#supabase',
  },
  {
    nom: 'ElevenLabs',
    logo: '/plugins/elevenlabs.svg',
    description: 'Choisir une voix pour lire les réponses',
    icone: 'vocal',
    couleur: '#925dba',
    vue: 'voix',
  },
  {
    nom: 'Canva',
    description: 'Créer une présentation PowerPoint à importer dans Canva',
    icone: 'palette',
    couleur: '#237d87',
    vue: 'plugins',
    href: '/chat?creerArtefact=canva',
  },
  {
    nom: 'Remotion',
    description: 'Préparer une composition vidéo et télécharger les fichiers du projet',
    icone: 'ordinateur',
    couleur: '#6551a8',
    vue: 'plugins',
    href: '/cosinus?creerArtefact=remotion',
  },
  {
    nom: 'Applications connectées',
    description: 'Gérer les notifications entre applications',
    icone: 'bell',
    couleur: '#368477',
    vue: 'apps',
  },
  ...connecteursExternes.map((outil): Outil => ({
    nom: outil.nom,
    description: outil.aide,
    icone: 'plugins',
    couleur: '#45526d',
    vue: 'plugins&connecteur=' + outil.service,
  })),
];
const skills: Outil[] = SKILLS.map((s) => ({
  nom: s.nom,
  description: s.description,
  icone: 'plugins',
  couleur: 'var(--muted)',
  vue: 'focus',
}));
export function CataloguePlugins() {
  const [recherche, setRecherche] = useState('');
  const [ajouter, setAjouter] = useState(false);
  const [type, setType] = useState('Tous');
  const [tri, setTri] = useState(false);
  const [tout, setTout] = useState(false);
  const [actifs, setActifs] = useState<Outil[]>([]);
  useEffect(() => {
    let vivant = true;
    const natifs: Outil[] = estBureau()
      ? [
          {
            nom: 'Navigateur de Six',
            description: 'Inclus · Navigateur local',
            icone: 'globe',
            couleur: '#507bb6',
            vue: 'cosinus',
          },
        ]
      : [];
    setActifs(natifs);
    let version = 0;
    const charger = async () => {
      const courante = ++version;
      if (lireCompte().statut !== 'connecte') {
        setActifs(natifs);
        return;
      }
      const [github, supabase, voix] = await Promise.all([
        lireGithub(),
        lireEtatSupabase(),
        fetch('/api/chat/voix', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      if (vivant && courante === version)
        setActifs([
          ...natifs,
          ...('relie' in github && github.relie ? [connecteurs[0]] : []),
          ...('relie' in supabase && supabase.relie ? [connecteurs[1]] : []),
          ...(voix?.elevenlabs === true ? [connecteurs[2]] : []),
        ]);
    };
    void charger();
    const arreter = ecouterCompte(() => void charger());
    return () => {
      vivant = false;
      arreter();
    };
  }, []);
  const actions = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ajouter) return;
    const dehors = (e: PointerEvent) => {
      if (!actions.current?.contains(e.target as Node)) setAjouter(false);
    };
    const fermer = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAjouter(false);
        bouton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dehors);
    document.addEventListener('keydown', fermer);
    return () => {
      document.removeEventListener('pointerdown', dehors);
      document.removeEventListener('keydown', fermer);
    };
  }, [ajouter]);
  const normaliser = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const proposes = [
    ...(type !== 'Skills' ? connecteurs : []),
    ...(type !== 'Connecteurs' ? skills : []),
  ].filter((o) => !actifs.includes(o));
  const groupes = [
    { titre: 'Actifs', outils: type === 'Skills' ? [] : actifs },
    { titre: 'À découvrir', outils: proposes },
  ];
  const visibles = groupes
    .map((g) => ({
      ...g,
      outils: g.outils
        .filter((o) =>
          normaliser(o.nom + ' ' + o.description).includes(normaliser(recherche.trim())),
        )
        .sort((a, b) => (tri ? a.nom.localeCompare(b.nom, 'fr') : 0)),
    }))
    .filter((g) => g.outils.length);
  return (
    <section className="catalogue-six">
      <header>
        <div>
          <h1>Plug-ins</h1>
          <Link
            className="catalogue-options"
            aria-label="Paramètres des plug-ins"
            title="Paramètres des plug-ins"
            href="/reglages?v=plugins"
          >
            •••
          </Link>
        </div>
        <div className="catalogue-actions" ref={actions}>
          <label>
            <Icon name="search" size={16} />
            <input
              aria-label="Rechercher un plug-in"
              placeholder="Rechercher…"
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
            />
          </label>
          <div className="catalogue-types" role="group" aria-label="Type de plug-in">
            {['Tous', 'Connecteurs', 'Skills'].map((t) => (
              <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
          <button
            className="catalogue-tri"
            type="button"
            aria-pressed={tri}
            aria-label="Trier par nom"
            onClick={() => setTri(!tri)}
          >
            <Icon name="filtre" size={16} />
          </button>
          <button
            ref={bouton}
            type="button"
            aria-expanded={ajouter}
            onClick={() => setAjouter(!ajouter)}
          >
            Ajouter <Icon name="chevron" size={12} />
          </button>
          {ajouter && (
            <div className="catalogue-menu">
              <Link href="/reglages?v=cloud#github">Connecter GitHub</Link>
              <Link href="/reglages?v=cloud#supabase">Connecter Supabase</Link>
              <Link href="/reglages?v=voix">Configurer ElevenLabs</Link>
              <Link href="/chat?creerArtefact=canva">Créer pour Canva</Link>
              <Link href="/cosinus?creerArtefact=remotion">Créer avec Remotion</Link>
              {connecteursExternes.map((outil) => (
                <Link key={outil.service} href={'/reglages?v=plugins&connecteur=' + outil.service}>
                  Connecter {outil.nom}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>
      {visibles.map((g) => (
        <section key={g.titre}>
          <div className="catalogue-section">
            <h2>{g.titre}</h2>
            {g.titre === 'À découvrir' && g.outils.length > 6 && (
              <button type="button" aria-expanded={tout} onClick={() => setTout(!tout)}>
                {tout ? 'Réduire' : 'Tout afficher →'}
              </button>
            )}
          </div>
          <div className={'catalogue-grille' + (g.titre === 'Actifs' ? ' catalogue-actifs' : '')}>
            {(g.titre === 'À découvrir' && !tout ? g.outils.slice(0, 6) : g.outils).map((o) => (
              <Link key={o.nom} href={o.href ?? '/reglages?v=' + o.vue}>
                <i style={{ background: o.logo ? 'white' : o.couleur }}>
                  {o.logo ? (
                    <Image src={o.logo} width={20} height={20} alt="" unoptimized />
                  ) : (
                    <Icon name={o.icone} size={18} />
                  )}
                </i>
                <span>
                  <span>{o.nom}</span>
                  <small>{o.description}</small>
                  {g.titre !== 'Actifs' && (
                    <small>
                      {skills.includes(o) ? 'Skill · De Six' : o.href ? 'Création' : 'Connecteur'}
                    </small>
                  )}
                </span>
                <Icon name="chevron" size={16} />
              </Link>
            ))}
          </div>
        </section>
      ))}
      {!visibles.length && <p role="status">Aucun plug-in trouvé.</p>}
    </section>
  );
}
