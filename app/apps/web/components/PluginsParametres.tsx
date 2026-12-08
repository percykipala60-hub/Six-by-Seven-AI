'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { lireGithub, connecterGithub, type EtatGithub } from '@/lib/github';
import { lireEtatSupabase } from '@/lib/supabase-connecteur';
import { navigateurIntegre } from '@/lib/plateforme';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { SKILLS } from '@/lib/skills-cosinus';
import styles from './PluginsParametres.module.css';
import { GithubCloud } from './GithubCloud';
import { SupabaseCloud } from './SupabaseCloud';
import {
  ConnecteurExterne,
  connecteursExternes,
  etatConnecteur,
  LOGOS_CONNECTEURS,
  type EtatConnecteur,
} from './ConnecteurExterne';

/**
 * Réglages → Plug-ins, rangés pour qu'on comprenne d'un coup d'œil (03/12, demandé) :
 * - « Actifs » : tout ce qui est relié (Gmail, Docs et Slides, GitHub, Canva…), avec son logo et le compte ;
 * - « À connecter » : le reste, avec un bouton « Connecter » ; « Bientôt disponible » quand le service n'est pas
 *   encore ouvert ;
 * - « Autres outils » et les skills inclus.
 * « Connecter » ou « Gérer » ouvre le réglage du service juste sous sa ligne (plus au-dessus de la page).
 */

type Filtre = 'Tous' | 'Connecteurs' | 'Skills';
type Connecteur = (typeof connecteursExternes)[number];
type Entree = {
  nom: string;
  meta: string;
  logos?: string[];
  detail: string;
  href: string;
  connecteur?: Connecteur;
  /** Réglage ouvert sous la ligne pour GitHub (Cosinus) et Supabase. */
  panneau?: 'github-app' | 'supabase';
  action?: 'Connecter' | 'Gérer' | 'Configurer' | 'Ouvrir';
  surAction?: () => void;
};
const skills: Entree[] = SKILLS.map((s) => ({
  nom: s.nom,
  meta: 'Skill · De Six',
  detail: s.description,
  href: '/reglages?v=focus',
}));
const normaliser = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function PluginsParametres() {
  const params = useSearchParams();
  const demande = connecteursExternes.find(
    (outil) => params.get('connecteur') === outil.service || params.has(outil.service),
  );
  const panneauDemande = ['github-app', 'supabase'].find((p) => params.get('connecteur') === p);
  const [filtre, setFiltre] = useState<Filtre>('Tous');
  const [q, setQ] = useState('');
  const [tri, setTri] = useState(false);
  const [detail, setDetail] = useState('');
  const [ouvert, setOuvert] = useState<string>(demande?.service ?? panneauDemande ?? '');
  const [deplie, setDeplie] = useState(false);
  const [github, setGithub] = useState<EtatGithub | null>(null);
  const [supabaseRelie, setSupabaseRelie] = useState(false);
  const [bureau, setBureau] = useState(false);
  const [compte, setCompte] = useState(lireCompte);
  const [etats, setEtats] = useState<Record<string, EtatConnecteur>>({});

  useEffect(() => ecouterCompte(() => setCompte(lireCompte())), []);
  useEffect(() => {
    let actif = true;
    setBureau(navigateurIntegre());
    void lireGithub().then((etat) => {
      if (actif) setGithub(etat);
    });
    void lireEtatSupabase().then((etat) => {
      if (actif) setSupabaseRelie('relie' in etat && etat.relie);
    });
    return () => {
      actif = false;
    };
  }, []);
  // État de chaque service, pour le ranger dans « Actifs » ou « À connecter ».
  useEffect(() => {
    if (compte.statut !== 'connecte') return;
    let actif = true;
    for (const c of connecteursExternes)
      void etatConnecteur(c.service).then((e) => {
        if (actif) setEtats((x) => ({ ...x, [c.service]: e }));
      });
    return () => {
      actif = false;
    };
  }, [compte.statut]);

  const trouve = (e: Entree) => normaliser(e.nom + ' ' + e.meta).includes(normaliser(q.trim()));
  const visibles = (liste: Entree[]) => {
    const l = liste.filter(trouve);
    return tri ? l.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) : l;
  };

  const githubRelie = Boolean(github && 'relie' in github && github.relie);
  const loginGithub = github && 'login' in github ? github.login : '';
  const git: Entree = {
    nom: 'GitHub · Dépôts de travail',
    meta: githubRelie
      ? 'Connecté' + (loginGithub ? ' · ' + loginGithub : '')
      : 'Intégration native',
    logos: ['/plugins/github.svg'],
    detail: githubRelie
      ? 'Cosinus travaille dans les dépôts que vous avez choisis (environnements Cloud).'
      : 'Choisissez les dépôts dans lesquels Cosinus peut travailler (environnements Cloud).',
    href: '/reglages?v=plugins&connecteur=github-app',
    action: githubRelie ? 'Gérer' : 'Connecter',
    panneau: 'github-app',
    surAction:
      !githubRelie && github && 'adresse' in github
        ? () => connecterGithub(github.adresse)
        : undefined,
  };
  const supabase: Entree = {
    nom: 'Supabase',
    meta: supabaseRelie ? 'Connecté' : 'Base de données · Cosinus',
    logos: ['/plugins/supabase.svg'],
    detail: 'Six applique du SQL dans vos projets Supabase, toujours après votre accord.',
    href: '/reglages?v=plugins&connecteur=supabase',
    action: supabaseRelie ? 'Gérer' : 'Connecter',
    panneau: 'supabase',
  };
  const nav: Entree = {
    nom: 'Navigateur de Six',
    meta: 'Inclus · Navigateur local',
    detail: 'Ouvrez le navigateur depuis le volet de Cosinus sur votre ordinateur.',
    href: '/cosinus',
    action: 'Ouvrir',
  };

  // Les plus utilisés d'abord.
  const ORDRE = ['gmail', 'canva', 'slack', 'notion', 'github', 'drive', 'netlify', 'vercel'];
  const tries = [...connecteursExternes].sort(
    (a, b) => ORDRE.indexOf(a.service) - ORDRE.indexOf(b.service),
  );
  const services: Entree[] = tries.map((c) => {
    const e = etats[c.service];
    const compteNom = e?.ressources?.find((r) => r.id === 'compte')?.nom;
    return {
      nom: c.nom,
      meta: e?.relie
        ? 'Connecté' + (compteNom ? ' · ' + compteNom : '')
        : e?.configure === false
          ? 'Bientôt disponible'
          : 'Connecteur',
      logos: LOGOS_CONNECTEURS[c.service],
      detail: c.aide,
      href: '/reglages?v=plugins&connecteur=' + c.service,
      connecteur: c,
      action: e?.relie ? 'Gérer' : 'Connecter',
    };
  });
  const relie = (e: Entree) => Boolean(e.connecteur && etats[e.connecteur.service]?.relie);
  const bientot = (e: Entree) =>
    Boolean(e.connecteur && etats[e.connecteur.service]?.configure === false);

  const actifs = visibles([
    ...(bureau ? [nav] : []),
    ...services.filter(relie),
    ...(githubRelie ? [git] : []),
    ...(supabaseRelie ? [supabase] : []),
  ]);
  const aConnecter = visibles([
    ...services.filter((e) => !relie(e) && !bientot(e)),
    ...(githubRelie ? [] : [git]),
    ...(supabaseRelie ? [] : [supabase]),
    ...services.filter(bientot),
  ]);
  const autres = visibles([
    {
      nom: 'ElevenLabs',
      meta: 'Synthèse vocale',
      detail: 'Choisissez et écoutez les voix disponibles dans Six.',
      logos: ['/plugins/elevenlabs.svg'],
      href: '/reglages?v=voix',
      action: 'Ouvrir',
    },
    {
      nom: 'Remotion',
      meta: 'Composition vidéo',
      detail: 'Préparez les fichiers source à ouvrir dans Remotion Studio.',
      href: '/cosinus?creerArtefact=remotion',
      action: 'Ouvrir',
    },
  ]);
  const inclus = visibles(skills);

  function ligne(e: Entree) {
    const c = e.connecteur;
    const connecte = e.meta.startsWith('Connecté');
    return (
      <div className={styles.ligne} key={e.nom}>
        <span className={e.logos && e.logos.length > 1 ? styles.logos : styles.icone}>
          {e.logos ? (
            e.logos.map((l) => <Image key={l} src={l} width={22} height={22} alt="" unoptimized />)
          ) : (
            <Icon name={e === nav ? 'globe' : 'plugins'} size={17} />
          )}
        </span>
        <div className={styles.corps}>
          <div className={styles.identite}>
            <span>{e.nom}</span>
            <small className={connecte ? styles.connecte : undefined}>
              {connecte && <Icon name="check" size={13} stroke={2.2} />} {e.meta}
            </small>
          </div>
          {c ? (
            !bientot(e) && (
              <button
                className={styles.connecter}
                aria-expanded={ouvert === c.service}
                onClick={() => setOuvert(ouvert === c.service ? '' : c.service)}
              >
                {ouvert === c.service ? 'Fermer' : e.action}
              </button>
            )
          ) : e.panneau && !(e.surAction && e.action === 'Connecter') ? (
            <button
              className={styles.connecter}
              aria-expanded={ouvert === e.panneau}
              onClick={() => setOuvert(ouvert === e.panneau ? '' : (e.panneau ?? ''))}
            >
              {ouvert === e.panneau ? 'Fermer' : e.action}
            </button>
          ) : e.surAction ? (
            <button className={styles.connecter} onClick={e.surAction}>
              {e.action}
            </button>
          ) : (
            e.action && (
              <Link href={e.href} className={styles.connecter}>
                {e.action}
              </Link>
            )
          )}
          <button
            className={styles.points}
            aria-label={'À propos de ' + e.nom}
            aria-expanded={detail === e.nom}
            onClick={() => setDetail(detail === e.nom ? '' : e.nom)}
          >
            •••
          </button>
        </div>
        {detail === e.nom && <div className={styles.precision}>{e.detail}</div>}
        {e.panneau && ouvert === e.panneau && (
          <div className={styles.reglage}>
            {e.panneau === 'github-app' ? <GithubCloud /> : <SupabaseCloud />}
          </div>
        )}
        {c && ouvert === c.service && (
          <div className={styles.reglage}>
            <ConnecteurExterne
              key={c.service}
              outil={c}
              surChangement={(etat) => setEtats((x) => ({ ...x, [c.service]: etat }))}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.barre}>
        <label>
          <Icon name="search" size={17} />
          <input
            aria-label="Filtrez vos plug-ins"
            placeholder="Filtrez vos plug-ins"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className={styles.segment} role="group" aria-label="Type de plug-in">
          {(['Tous', 'Connecteurs', 'Skills'] as const).map((f) => (
            <button
              key={f}
              aria-pressed={filtre === f}
              onClick={() => {
                setFiltre(f);
                setDetail('');
              }}
            >
              {f}
            </button>
          ))}
        </div>
        <button
          className={styles.tri}
          aria-label="Trier par nom"
          title="Trier par nom"
          aria-pressed={tri}
          onClick={() => setTri(!tri)}
        >
          <Icon name="filtre" size={19} />
        </button>
      </div>
      {filtre !== 'Skills' && (
        <section>
          <h3>Actifs</h3>
          {actifs.map((e) => ligne(e))}
          {!actifs.length && (
            <p>
              {compte.statut !== 'connecte'
                ? 'Connectez-vous à Six pour relier vos services.'
                : 'Aucun service relié pour le moment.'}
            </p>
          )}
        </section>
      )}
      {filtre !== 'Skills' && aConnecter.length > 0 && (
        <section>
          <h3>À connecter</h3>
          {aConnecter.map((e) => ligne(e))}
        </section>
      )}
      {filtre === 'Tous' && autres.length > 0 && (
        <section>
          <h3>Autres outils</h3>
          {autres.map((e) => ligne(e))}
        </section>
      )}
      {filtre !== 'Connecteurs' && inclus.length > 0 && (
        <section>
          {filtre === 'Skills' ? (
            <h3>Skills inclus</h3>
          ) : (
            <button
              className={styles.inclus}
              aria-expanded={deplie}
              onClick={() => setDeplie(!deplie)}
            >
              {deplie ? '⌄' : '›'} Skills inclus :{' '}
              {inclus
                .slice(0, 3)
                .map((x) => x.nom)
                .join(', ')}
              {inclus.length > 3 ? ' et ' + (inclus.length - 3) + ' autres' : ''}
            </button>
          )}
          {(filtre === 'Skills' || deplie) && inclus.map((e) => ligne(e))}
        </section>
      )}
      <Link className={styles.parcourir} href="/plugins">
        Parcourir les plug-ins
      </Link>
    </div>
  );
}
