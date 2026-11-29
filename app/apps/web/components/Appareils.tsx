'use client';

import { useCallback, useEffect, useState } from 'react';
import { Groupe, Ligne, LigneInfo } from './Liste';
import { useConfirmer } from './Confirmer';
import { ScannerQr } from './ScannerQr';
import { RetraitAppareil } from './RetraitAppareil';
import { deconnecter, ecouterCompte, lireCompte } from '@/lib/compte';
import {
  dateConnexion,
  estTelephone,
  formatJetons,
  lireAppareils,
  nomsDistincts,
  presence,
  trierAppareils,
  type Appareil,
  type CibleRetrait,
  type Retrait,
} from '@/lib/appareils';

/**
 * Réglages → Appareils connectés (comme dans Claude et WhatsApp). Tous les appareils sont égaux :
 * - la liste ne montre que les appareils encore connectés (déconnecté = retiré de la liste) ; un appareil
 *   simplement éteint reste, avec « Vu pour la dernière fois … » ;
 * - chacun peut retirer un AUTRE appareil, après un code à 6 chiffres envoyé par e-mail (et le mot de passe du
 *   compte s'il en a un) ; un appareil ne se retire pas lui-même : il se déconnecte ;
 * - jetons utilisés par chaque appareil ce mois-ci, sur le forfait unique du compte (Responsive, Chat et Cosinus).
 * Sur téléphone seulement, « Associer un appareil » ouvre le scanner de code QR.
 */
/** Téléphone ou tablette d'après son nom (« Android · Chrome », « iPhone · Safari »…), ordinateur sinon. */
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
  const [demande, demander] = useConfirmer();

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
    if (!connecte) return;
    void recharger();
    // Un appareil qui vient de se connecter, ou d'être retiré depuis un autre, se voit sans recharger la page.
    const t = window.setInterval(() => void recharger(), 20_000);
    return () => window.clearInterval(t);
  }, [connecte, recharger]);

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
  const totalJetons = tous.reduce((t, a) => t + (a.jetons ?? 0), 0);
  const detail = (a: Appareil) =>
    [
      a.appareil === cetAppareil ? 'En ligne' : presence(a.vu ?? a.derniere_connexion),
      a.jetons ? formatJetons(a.jetons) : '',
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      {demande}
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
        <Groupe
          titre="Cet appareil"
          pied="Un appareil ne se retire pas lui-même de la liste : il se déconnecte du compte."
        >
          <LigneInfo icon={iconeAppareil(ceLui.nom)} label={nom(ceLui)} sous={detail(ceLui)} />
          <Ligne
            icon="logout"
            label="Se déconnecter de ce compte"
            onClick={() =>
              demander({
                titre: 'Se déconnecter ?',
                texte:
                  'Cet appareil quittera votre compte et disparaîtra de la liste des autres appareils.',
                action: 'Se déconnecter',
                danger: true,
                onConfirmer: () => deconnecter(),
              })
            }
          />
        </Groupe>
      )}

      <Groupe
        titre="Autres appareils"
        pied={
          retirables.length
            ? 'Tous les appareils sont égaux : chacun peut en retirer un autre, après un code envoyé par e-mail (et le mot de passe du compte s’il en a un). Le compte reçoit un e-mail d’avis.'
            : undefined
        }
      >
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

      {totalJetons > 0 && (
        <Groupe
          titre="Jetons ce mois-ci"
          pied="Un seul forfait pour tout le compte (Responsive, Chat et Cosinus) : voici la part de chaque appareil."
        >
          {[...tous]
            .filter((a) => (a.jetons ?? 0) > 0)
            .sort((a, b) => (b.jetons ?? 0) - (a.jetons ?? 0))
            .map((a) => (
              <LigneInfo
                key={a.appareil}
                icon={iconeAppareil(a.nom)}
                label={nom(a)}
                sous={a.appareil === cetAppareil ? 'Cet appareil' : undefined}
                valeur={`${Math.round((100 * (a.jetons ?? 0)) / totalJetons)} % · ${formatJetons(a.jetons ?? 0)}`}
              />
            ))}
        </Groupe>
      )}

      {retraits.length > 0 && (
        <Groupe titre="Derniers retraits">
          {retraits.slice(0, 5).map((r) => (
            <LigneInfo
              key={r.quand}
              icon="shield"
              label={r.cibles.join(', ')}
              sous={`Retiré depuis ${r.depuis} · ${dateConnexion(r.quand)}`}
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
