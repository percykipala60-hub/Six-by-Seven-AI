'use client';

import { useCallback, useEffect, useState } from 'react';
import { Groupe, Ligne, LigneInfo } from './Liste';
import { ScannerQr } from './ScannerQr';
import { RetraitAppareil } from './RetraitAppareil';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { nomPropre } from '@/lib/nom-appareil';
import {
  dateConnexion,
  estTelephone,
  lireAppareils,
  nomsDistincts,
  presence,
  trierAppareils,
  type Appareil,
  type CibleRetrait,
  type Retrait,
} from '@/lib/appareils';

/**
 * Réglages → Appareils connectés. Tous les appareils sont égaux :
 * - la liste ne montre que les appareils encore connectés (déconnecté = retiré de la liste) ; un appareil
 *   simplement éteint reste, avec « Vu pour la dernière fois … » ;
 * - chacun peut retirer un AUTRE appareil, après un code à 6 chiffres envoyé par e-mail (et le mot de passe du
 *   compte s'il en a un) ; un appareil ne se retire pas lui-même : il se déconnecte ;
 * - l'usage de chaque appareil n'est pas ici (12/12) : il est dans Réglages → Utilisation, en jauges.
 * Sur téléphone seulement, « Associer un appareil » ouvre le scanner de code QR.
 */
/** Téléphone ou tablette d'après son nom (« Android · Chrome », « iPhone · Safari »…), ordinateur sinon. */
/** « Windows · Chrome », « 3 appareils : A, B et C », « 11 appareils : A, B, C et 8 autres ». */
export function resumeRetrait(cibles: string[]): string {
  const noms = [...new Set(cibles.map((c) => nomPropre(c.trim() || 'Appareil')))];
  if (cibles.length <= 1) return noms[0] ?? 'Appareil';
  const montres = noms.slice(0, 2);
  const reste = cibles.length - montres.length;
  const liste =
    reste > 0
      ? `${montres.join(', ')} et ${reste} autre${reste > 1 ? 's' : ''}`
      : montres.join(' et ');
  return `${cibles.length} appareils retirés : ${liste}`;
}

function iconeAppareil(nom: string): 'phone' | 'ordinateur' {
  return /iphone|ipad|android|mobile|t[ée]l[ée]phone|tablette/i.test(nom) ? 'phone' : 'ordinateur';
}

export function AppareilsVue() {
  const [connecte, setConnecte] = useState(() => lireCompte().statut === 'connecte');
  const [telephone, setTelephone] = useState(false);
  const [scanner, setScanner] = useState(false);
  const [liste, setListe] = useState<Appareil[] | null>(null);
  const [cetAppareil, setCetAppareil] = useState('');
  const [retraits, setRetraits] = useState<Retrait[]>([]);
  const [erreur, setErreur] = useState('');
  const [info, setInfo] = useState('');
  const [retrait, setRetrait] = useState<{ cible: CibleRetrait; nom: string } | null>(null);

  useEffect(() => ecouterCompte(() => setConnecte(lireCompte().statut === 'connecte')), []);
  useEffect(() => {
    void estTelephone().then(setTelephone);
  }, []);

  const recharger = useCallback(async () => {
    const r = await lireAppareils();
    if ('erreur' in r) {
      setErreur(r.erreur);
      setListe(null);
      return;
    }
    setErreur('');
    setCetAppareil(r.cetAppareil);
    setRetraits(r.retraits);
    setListe(trierAppareils(r.appareils, r.cetAppareil));
  }, []);
  useEffect(() => {
    // Pas de rafraîchissement pendant un retrait : la fenêtre du code reste immobile (coller le code).
    if (!connecte || retrait) return;
    void recharger();
    // Un appareil qui vient de se connecter, ou d'être retiré depuis un autre, se voit sans recharger la page.
    const t = window.setInterval(() => void recharger(), 20_000);
    return () => window.clearInterval(t);
  }, [connecte, recharger, retrait]);

  if (!connecte)
    return (
      <Groupe titre="Appareils connectés" pied="Connectez-vous pour voir et gérer vos appareils.">
        <LigneInfo icon="lock" label="Mode invité" sous="Tout reste sur cet appareil" />
      </Groupe>
    );

  const tous = liste ?? [];
  const noms = nomsDistincts(tous);
  const nom = (a: Appareil) => noms.get(a.appareil) || a.nom || 'Appareil';
  const autres = tous.filter((a) => a.appareil !== cetAppareil);
  const ceLui = tous.find((a) => a.appareil === cetAppareil);
  const retirables = autres.filter((a) => a.retirable);
  const detail = (a: Appareil) =>
    a.appareil === cetAppareil ? 'En ligne' : presence(a.vu ?? a.derniere_connexion);

  return (
    <>
      {retrait && (
        <RetraitAppareil
          cible={retrait.cible}
          nom={retrait.nom}
          onFermer={(retire) => {
            setRetrait(null);
            if (retire) {
              setInfo(
                'cible' in retrait.cible
                  ? `${retrait.nom} a été retiré du compte.`
                  : 'Les autres appareils ont été retirés du compte.',
              );
              void recharger();
            }
          }}
        />
      )}
      {scanner && (
        <ScannerQr
          onFermer={() => {
            setScanner(false);
            void recharger();
          }}
        />
      )}

      {telephone && (
        <Groupe
          titre="Associer un appareil"
          pied="Sur l’autre appareil, choisissez « Se connecter avec un code QR », puis scannez le code affiché."
        >
          <Ligne
            icon="qr"
            label="Associer un appareil"
            sous="Scanner un code QR"
            onClick={() => setScanner(true)}
          />
        </Groupe>
      )}

      {ceLui && (
        // Pas de « Se déconnecter » ici (12/12 : touché par erreur en regardant les appareils) : il reste dans le
        // menu du compte et les réglages.
        <Groupe titre="Cet appareil">
          <LigneInfo icon={iconeAppareil(ceLui.nom)} label={nom(ceLui)} sous={detail(ceLui)} />
        </Groupe>
      )}

      <Groupe titre="Autres appareils">
        {liste === null && !erreur && <LigneInfo icon="refresh" label="Chargement…" />}
        {autres.map((a) =>
          a.retirable ? (
            <Ligne
              key={a.appareil}
              icon={iconeAppareil(a.nom)}
              label={nom(a)}
              sous={detail(a)}
              disabled={Boolean(retrait)}
              onClick={() => setRetrait({ cible: { cible: a.appareil }, nom: `« ${nom(a)} »` })}
            />
          ) : (
            <LigneInfo
              key={a.appareil}
              icon={iconeAppareil(a.nom)}
              label={nom(a)}
              sous={detail(a)}
            />
          ),
        )}
        {liste && autres.length === 0 && (
          <LigneInfo icon="shield" label="Aucun autre appareil connecté" />
        )}
        {retirables.length > 1 && (
          <Ligne
            icon="logout"
            danger
            label="Retirer tous les autres appareils"
            disabled={Boolean(retrait)}
            onClick={() => setRetrait({ cible: { tous: true }, nom: 'tous les autres appareils' })}
          />
        )}
      </Groupe>

      {retraits.length > 0 && (
        <Groupe titre="Derniers retraits">
          {retraits.slice(0, 5).map((r) => (
            // 12/12 : 11 appareils retirés d'un coup donnaient une ligne illisible ; on résume.
            <LigneInfo
              key={r.quand}
              icon="shield"
              label={resumeRetrait(r.cibles)}
              sous={`${dateConnexion(r.quand)} · depuis ${nomPropre(r.depuis)}`}
            />
          ))}
        </Groupe>
      )}

      {info && !erreur && (
        <p className="lg-pied" role="status">
          {info}
        </p>
      )}
      {erreur && (
        <p className="lg-pied" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
