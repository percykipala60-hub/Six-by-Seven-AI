'use client';

import { useEffect, useState } from 'react';
import { entetesCompte } from '@/lib/premium-client';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { Groupe, LigneInfo } from './Liste';
import { useConfirmer } from './Confirmer';
import { relierGoogle, messageRetourGoogle } from '@/lib/google-client';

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
  { service: 'drive', nom: 'Google Drive', aide: 'Voir le nom de vos fichiers Drive' },
  {
    service: 'gmail',
    nom: 'Gmail, Docs et Slides',
    aide: 'Envoyer vos e-mails depuis votre adresse et créer vos documents, toujours après votre clic',
  },
] as const;

type Connecteur = (typeof connecteursExternes)[number];
type Etat = {
  relie?: boolean;
  adresse?: string;
  expire?: boolean;
  ressources?: { id: string; nom: string }[];
  error?: string;
};

async function appeler(
  service: Connecteur['service'],
  method = 'GET',
  jeton?: string,
): Promise<Etat> {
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

export function ConnecteurExterne({ outil }: { outil: Connecteur }) {
  const { service, nom, aide } = outil;
  const [compte, setCompte] = useState(lireCompte);
  const [etat, setEtat] = useState<Etat | null>(null);
  const [jeton, setJeton] = useState('');
  const [erreur, setErreur] = useState('');
  const [attente, setAttente] = useState(false);
  const [demande, confirmer] = useConfirmer();

  useEffect(() => ecouterCompte(() => setCompte(lireCompte())), []);
  useEffect(() => {
    let actif = true;
    const retour = new URLSearchParams(window.location.search).get(service);
    setEtat(null);
    setJeton('');
    setErreur(messageRetourGoogle(retour));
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
            {etat.ressources?.map((r) => (
              <LigneInfo key={r.id} icon="file" label={r.nom} />
            ))}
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
              disabled={attente || !etat || ('jetons' in outil && !jeton.trim())}
            >
              {'jetons' in outil ? 'Relier ' + nom : 'Continuer avec Google'}
            </button>
          </form>
        )}
        {erreur && <p role="alert">{erreur}</p>}
      </Groupe>
    </div>
  );
}
