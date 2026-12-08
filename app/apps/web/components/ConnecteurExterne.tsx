'use client';

import { useEffect, useRef, useState } from 'react';
import { entetesCompte } from '@/lib/premium-client';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { Groupe, LigneInfo } from './Liste';
import { useConfirmer } from './Confirmer';
import { relierGoogle, messageRetourGoogle } from '@/lib/google-client';
import { appelService, messageRetourService, relierService } from '@/lib/services-client';
import { SERVICES, type ServiceOAuth } from '@/lib/services-liste';

/** Logos montrés à côté de chaque service (Gmail, Docs et Slides : les trois). */
export const LOGOS_CONNECTEURS: Record<string, string[]> = {
  gmail: ['/plugins/gmail-couleur.svg', '/plugins/google-docs.svg', '/plugins/google-slides.svg'],
  drive: ['/plugins/google-drive.svg'],
  netlify: ['/plugins/netlify.svg'],
  vercel: ['/plugins/vercel.svg'],
  canva: ['/plugins/canva.svg'],
  slack: ['/plugins/slack.svg'],
  notion: ['/plugins/notion.svg'],
  github: ['/plugins/github.svg'],
};

export const connecteursExternes = [
  {
    service: 'netlify',
    nom: 'Netlify',
    aide: 'Voir vos sites Netlify',
    jetons: 'https://app.netlify.com/user/applications',
  },
  {
    service: 'vercel',
    nom: 'Vercel',
    aide: 'Voir vos projets Vercel',
    jetons: 'https://vercel.com/account/tokens',
  },
  {
    service: 'drive',
    nom: 'Google Drive',
    aide: 'Voir les fichiers que Six a créés dans votre Drive',
  },
  {
    service: 'gmail',
    nom: 'Gmail, Docs et Slides',
    aide: 'Envoyer vos e-mails depuis votre adresse et créer vos documents, toujours après votre clic',
  },
  ...(['canva', 'slack', 'notion', 'github'] as const).map((service) => ({
    service,
    nom: service === 'github' ? 'GitHub · Créer des dépôts' : SERVICES[service].nom,
    aide: SERVICES[service].aide,
    oauth: true as const,
  })),
] as const;

const estOAuth = (s: string): s is ServiceOAuth => s in SERVICES;

type Connecteur = (typeof connecteursExternes)[number];
export type EtatConnecteur = Etat;
type Etat = {
  configure?: boolean;
  relie?: boolean;
  adresse?: string;
  expire?: boolean;
  ressources?: { id: string; nom: string }[];
  error?: string;
};

export async function etatConnecteur(service: Connecteur['service']) {
  return appeler(service);
}

async function appeler(
  service: Connecteur['service'],
  method = 'GET',
  jeton?: string,
): Promise<Etat> {
  if (estOAuth(service)) {
    const d = await appelService(service, method);
    if (d.error) return { error: d.error };
    const compte = typeof d.compte === 'string' ? d.compte : '';
    return {
      configure: d.configure !== false,
      relie: d.relie === true,
      ressources: compte ? [{ id: 'compte', nom: compte }] : [],
    };
  }
  const url = service === 'gmail' ? '/api/gmail' : '/api/connecteurs/' + service;
  try {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      cache: 'no-store',
      ...(jeton ? { body: JSON.stringify({ jeton }) } : {}),
    });
    const data = (await res.json()) as Etat;
    return res.ok ? data : { error: data.error ?? 'Connexion indisponible.' };
  } catch {
    return { error: 'Le serveur de Six est inaccessible.' };
  }
}

/** Éléments montrés avant « Voir plus ». */
const VISIBLES = 5;

export function ConnecteurExterne({
  outil,
  surChangement,
}: {
  outil: Connecteur;
  /** La page des plug-ins range le service dans « Actifs » dès qu'il est relié (ou l'en retire). */
  surChangement?: (e: Etat) => void;
}) {
  const { service, nom, aide } = outil;
  const [compte, setCompte] = useState(lireCompte);
  const [etat, setEtat] = useState<Etat | null>(null);
  const [jeton, setJeton] = useState('');
  const [erreur, setErreur] = useState('');
  const [attente, setAttente] = useState(false);
  const [demande, confirmer] = useConfirmer();
  // Longue liste (fichiers Drive, dépôts…) : 5 éléments, puis « Voir plus » / « Voir moins ».
  const [tout, setTout] = useState(false);

  useEffect(() => ecouterCompte(() => setCompte(lireCompte())), []);
  const surChangementRef = useRef(surChangement);
  surChangementRef.current = surChangement;
  useEffect(() => {
    if (etat && !etat.error) surChangementRef.current?.(etat);
  }, [etat]);
  useEffect(() => {
    let actif = true;
    const retour = new URLSearchParams(window.location.search).get(service);
    setEtat(null);
    setJeton('');
    setErreur(
      estOAuth(service) ? messageRetourService(service, retour) : messageRetourGoogle(retour),
    );
    if (compte.statut === 'connecte')
      void appeler(service).then((r) => {
        if (actif) setEtat(r);
      });
    return () => {
      actif = false;
    };
  }, [service, compte]);

  async function modifier(action: 'POST' | 'DELETE') {
    setAttente(true);
    setErreur('');
    if (estOAuth(service) && action === 'POST') {
      const r = await relierService(service, '/reglages?v=plugins&connecteur=' + service);
      setAttente(false);
      if (r === 'ok') setEtat(await appeler(service));
      else if (r) setErreur(r);
      return;
    }
    if (service === 'gmail' && action === 'POST') {
      const r = await relierGoogle('');
      setAttente(false);
      if (r === 'ok') setEtat(await appeler(service));
      else if (r) setErreur(r);
      return;
    }
    const r = await appeler(service, action, action === 'POST' ? jeton : undefined);
    setAttente(false);
    if (r.error) return setErreur(r.error);
    if (r.adresse?.startsWith('https://accounts.google.com/')) {
      window.location.assign(r.adresse);
      return;
    }
    setEtat(r);
    setJeton('');
  }

  return (
    <div id={service}>
      {demande}
      <Groupe titre={nom} pied={aide}>
        {compte.statut !== 'connecte' ? (
          <LigneInfo icon="lock" label="Connectez-vous à Six pour continuer." />
        ) : etat?.relie ? (
          <>
            <LigneInfo icon="check" label="Connecté" />
            {(tout ? etat.ressources : etat.ressources?.slice(0, VISIBLES))?.map((r) => (
              <LigneInfo key={r.id} icon="file" label={r.nom} />
            ))}
            {(etat.ressources?.length ?? 0) > VISIBLES && (
              <button type="button" className="lien-voir-plus" onClick={() => setTout(!tout)}>
                {tout
                  ? 'Voir moins'
                  : `Voir plus (${(etat.ressources?.length ?? 0) - VISIBLES} de plus)`}
              </button>
            )}
            {etat.ressources?.length === 0 && (
              <LigneInfo icon="file" label="Aucun élément accessible." />
            )}
            <button
              type="button"
              className="btn"
              disabled={attente}
              onClick={() =>
                confirmer({
                  titre: 'Déconnecter ' + nom + ' ?',
                  texte: 'Cette action retire la connexion enregistrée dans Six.',
                  action: 'Déconnecter',
                  danger: true,
                  onConfirmer: () => modifier('DELETE'),
                })
              }
            >
              Déconnecter
            </button>
          </>
        ) : (
          <form
            className="lg-bloc supabase-lien"
            onSubmit={(e) => {
              e.preventDefault();
              void modifier('POST');
            }}
          >
            {!etat && <p role="status">Vérification de la connexion…</p>}
            {etat?.configure === false && (
              <p role="status">
                {nom} arrive bientôt dans Six : la connexion n’est pas encore ouverte.
              </p>
            )}
            {etat?.error && <p role="alert">{etat.error}</p>}
            {etat?.expire && <p role="status">L’autorisation a expiré. Reconnectez ce service.</p>}
            {'jetons' in outil && (
              <>
                <label htmlFor={service + '-jeton'}>Jeton d’accès {nom}</label>
                <input
                  id={service + '-jeton'}
                  type="password"
                  autoComplete="off"
                  value={jeton}
                  onChange={(e) => setJeton(e.target.value)}
                />
                <a href={outil.jetons} target="_blank" rel="noreferrer">
                  Créer un jeton sur {nom}
                </a>
              </>
            )}
            <button
              type="submit"
              className="btn primary"
              disabled={
                attente || !etat || etat.configure === false || ('jetons' in outil && !jeton.trim())
              }
            >
              {'jetons' in outil
                ? 'Relier ' + nom
                : 'oauth' in outil
                  ? 'Connecter ' + SERVICES[outil.service].nom
                  : 'Continuer avec Google'}
            </button>
          </form>
        )}
        {erreur && <p role="alert">{erreur}</p>}
      </Groupe>
    </div>
  );
}
