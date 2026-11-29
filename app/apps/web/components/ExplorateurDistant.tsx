'use client';

import { useMemo, useState } from 'react';
import { Icon } from './Icon';

type Fichier = { chemin: string; taille: number; maj: number };

/**
 * Téléphone (Remote) : l'espace de travail de l'ordinateur, tel que le PC l'a publié. Un dossier se déplie ; un
 * fichier est demandé au PC, qui l'envoie, puis il s'ouvre (PDF, images…) ou se télécharge.
 */
export function ExplorateurDistant({
  nom,
  fichiers,
  ouvrir,
}: {
  nom: string;
  fichiers: Fichier[] | null;
  ouvrir: (chemin: string) => Promise<boolean>;
}) {
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const [enCours, setEnCours] = useState('');
  const [erreur, setErreur] = useState('');

  // Arbre à partir des chemins : dossiers d'abord, puis fichiers, par ordre alphabétique.
  const niveau = useMemo(() => {
    const parDossier = new Map<string, { dossiers: Set<string>; fichiers: Fichier[] }>();
    const noeud = (d: string) => {
      let n = parDossier.get(d);
      if (!n) parDossier.set(d, (n = { dossiers: new Set(), fichiers: [] }));
      return n;
    };
    for (const f of fichiers ?? []) {
      const parties = f.chemin.split('/');
      for (let i = 0; i < parties.length - 1; i++)
        noeud(parties.slice(0, i).join('/')).dossiers.add(parties.slice(0, i + 1).join('/'));
      noeud(parties.slice(0, -1).join('/')).fichiers.push(f);
    }
    return parDossier;
  }, [fichiers]);

  if (!fichiers)
    return (
      <p className="volet-rien">
        L’ordinateur n’a pas encore partagé son espace de travail. Ouvrez cette discussion dans
        l’app Six de l’ordinateur.
      </p>
    );

  const taille = (o: number) =>
    o < 1024 * 1024
      ? `${Math.max(1, Math.round(o / 1024))} Ko`
      : `${(o / 1024 / 1024).toFixed(1)} Mo`;

  const rendre = (dossier: string, profondeur: number): React.ReactNode => {
    const n = niveau.get(dossier);
    if (!n) return null;
    const dossiers = [...n.dossiers].sort((a, b) => a.localeCompare(b, 'fr'));
    const liste = [...n.fichiers].sort((a, b) => a.chemin.localeCompare(b.chemin, 'fr'));
    return (
      <>
        {dossiers.map((d) => (
          <div key={d}>
            <button
              type="button"
              className="volet-ligne"
              style={{ paddingLeft: 10 + profondeur * 14 }}
              aria-expanded={ouverts.has(d)}
              onClick={() =>
                setOuverts((o) => {
                  const s = new Set(o);
                  if (s.has(d)) s.delete(d);
                  else s.add(d);
                  return s;
                })
              }
            >
              <Icon name={ouverts.has(d) ? 'down' : 'chevron'} size={13} stroke={2} />
              <Icon name="dossier" size={15} stroke={1.8} />
              <span>{d.split('/').pop()}</span>
            </button>
            {ouverts.has(d) && rendre(d, profondeur + 1)}
          </div>
        ))}
        {liste.map((f) => (
          <button
            key={f.chemin}
            type="button"
            className="volet-ligne"
            style={{ paddingLeft: 10 + profondeur * 14 }}
            disabled={Boolean(enCours)}
            title={`Ouvrir ${f.chemin}`}
            onClick={() => {
              setErreur('');
              setEnCours(f.chemin);
              void ouvrir(f.chemin)
                .then((ok) => {
                  if (!ok)
                    setErreur(
                      'L’ordinateur n’a pas pu envoyer ce fichier. Est-il allumé, avec Six ouvert ?',
                    );
                })
                .finally(() => setEnCours(''));
            }}
          >
            <Icon name="file" size={15} stroke={1.8} />
            <span>{f.chemin.split('/').pop()}</span>
            <small className="volet-ligne-info">
              {enCours === f.chemin ? 'Envoi depuis l’ordinateur…' : taille(f.taille)}
            </small>
          </button>
        ))}
      </>
    );
  };

  return (
    <div className="volet-defile">
      <h3 className="volet-espace-titre">
        <Icon name="ordinateur" size={15} stroke={1.8} /> {nom}
      </h3>
      {erreur && <p className="seven-erreur">{erreur}</p>}
      {fichiers.length ? rendre('', 0) : <p className="volet-rien">Ce dossier est vide.</p>}
    </div>
  );
}
