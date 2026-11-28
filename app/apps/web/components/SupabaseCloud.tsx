'use client';

import { useCallback, useEffect, useState } from 'react';
import { Groupe, Ligne } from './Liste';
import { useConfirmer } from './Confirmer';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { entetesCompte } from '@/lib/premium-client';

type Etat = {
  relie: boolean;
  projets: { ref: string; nom: string }[];
  environnements: { id: string; nom: string; projet: string }[];
};

async function appeler(methode: string, corps?: unknown): Promise<Etat | { erreur: string }> {
  const res = await fetch('/api/supabase-lien', {
    method: methode,
    headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  }).catch(() => null);
  if (!res) return { erreur: 'Pas de connexion.' };
  const d = (await res.json().catch(() => ({}))) as Etat & { error?: string };
  return res.ok ? d : { erreur: d.error ?? 'Supabase indisponible.' };
}

/**
 * Réglages → Cloud → Supabase : relier ses projets Supabase (jeton d'accès, gardé chiffré sur le serveur), puis
 * choisir, pour chaque environnement Cloud, le projet où Six applique le SQL. Chaque script est montré et accepté
 * avant d'être exécuté.
 */
export function SupabaseCloud() {
  const [connecte, setConnecte] = useState(() => lireCompte().statut === 'connecte');
  const [etat, setEtat] = useState<Etat | null>(null);
  const [jeton, setJeton] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [demande, demander] = useConfirmer();

  useEffect(() => ecouterCompte(() => setConnecte(lireCompte().statut === 'connecte')), []);
  const recharger = useCallback(async () => {
    const r = await appeler('GET');
    if ('erreur' in r) setErreur(r.erreur);
    else {
      setEtat(r);
      setErreur('');
    }
  }, []);
  useEffect(() => {
    if (connecte) void recharger();
  }, [connecte, recharger]);

  if (!connecte || (!etat && !erreur)) return null;

  async function relier() {
    setOccupe(true);
    const r = await appeler('POST', { jeton });
    setOccupe(false);
    if ('erreur' in r) setErreur(r.erreur);
    else {
      setJeton('');
      await recharger();
    }
  }

  async function associer(environnement: string, projet: string) {
    const r = await appeler('PATCH', { environnement, projet });
    if ('erreur' in r) setErreur(r.erreur);
    else await recharger();
  }

  if (!etat?.relie)
    return (
      <Groupe
        titre="Supabase"
        pied="Six peut appliquer du SQL dans vos projets Supabase. Chaque script vous est montré et ne part qu’avec votre accord."
      >
        <form
          className="lg-bloc supabase-lien"
          onSubmit={(e) => {
            e.preventDefault();
            void relier();
          }}
        >
          <label htmlFor="jeton-supabase" className="set-label">
            Jeton d’accès Supabase
          </label>
          <input
            id="jeton-supabase"
            type="password"
            autoComplete="off"
            placeholder="sbp_…"
            value={jeton}
            onChange={(e) => setJeton(e.target.value)}
          />
          <p className="supabase-aide">
            À créer sur supabase.com → Account → Access Tokens. Il est gardé chiffré et n’est jamais
            affiché.
          </p>
          <button type="submit" className="btn primary" disabled={occupe || !jeton.trim()}>
            {occupe ? 'Vérification…' : 'Relier Supabase'}
          </button>
          {erreur && (
            <p role="alert" className="supabase-erreur">
              {erreur}
            </p>
          )}
        </form>
      </Groupe>
    );

  return (
    <>
      <Groupe
        titre="Supabase"
        pied="Choisissez, pour chaque environnement Cloud, le projet où Six peut appliquer du SQL."
      >
        {etat.environnements.length ? (
          etat.environnements.map((e) => (
            <div className="lg-ligne lg-statique supabase-env" key={e.id}>
              <span className="lg-label">{e.nom}</span>
              <select
                aria-label={`Projet Supabase de ${e.nom}`}
                value={e.projet}
                onChange={(ev) => void associer(e.id, ev.target.value)}
              >
                <option value="">Aucun projet</option>
                {etat.projets.map((p) => (
                  <option key={p.ref} value={p.ref}>
                    {p.nom || p.ref}
                  </option>
                ))}
              </select>
            </div>
          ))
        ) : (
          <p className="supabase-aide">Créez d’abord un environnement Cloud dans Cosinus.</p>
        )}
        <Ligne
          icon="logout"
          label="Délier Supabase"
          danger
          onClick={() =>
            demander({
              titre: 'Délier Supabase ?',
              texte: 'Six ne pourra plus appliquer de SQL dans vos projets.',
              action: 'Délier',
              danger: true,
              onConfirmer: async () => {
                await appeler('DELETE');
                await recharger();
              },
            })
          }
        />
        {erreur && (
          <p role="alert" className="supabase-erreur">
            {erreur}
          </p>
        )}
      </Groupe>
      {demande}
    </>
  );
}
