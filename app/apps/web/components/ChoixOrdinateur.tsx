'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ScannerQr } from './ScannerQr';
import { CodeOtp } from './Connexion';
import {
  appairer,
  demanderQr,
  ecouterOrdinateurs,
  enLigne,
  listerOrdinateurs,
  memoriserAppairage,
  ordinateurAppaire,
  type Ordinateur,
} from '@/lib/ordinateurs';
import { Icon } from './Icon';
import { lireAppareils, nomsDistincts, presence } from '@/lib/appareils';

/**
 * Cosinus sur téléphone et web : il travaille à travers un ordinateur du compte. Sans ordinateur appairé :
 * « Ajouter un ordinateur » (liste des ordinateurs du compte → l'ordinateur choisi affiche un grand QR → on le scanne
 * ou on tape le code). Avec : l'ordinateur et le choix de l'environnement où Six travaillera.
 */
export function ChoixOrdinateur({
  environnement,
  onEnvironnement,
}: {
  environnement: string;
  onEnvironnement: (id: string) => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [ordinateurs, setOrdinateurs] = useState<Ordinateur[]>([]);
  const [appaire, setAppaire] = useState('');
  const [attente, setAttente] = useState<{ demande: string; nom: string } | null>(null);
  const [code, setCode] = useState('');
  const [scanner, setScanner] = useState(false);
  const [info, setInfo] = useState('');
  const [, setHorloge] = useState(0);

  useEffect(() => {
    const lire = () => setAppaire(ordinateurAppaire());
    lire();
    window.addEventListener('six-ordinateur-appaire', lire);
    const t = setInterval(() => setHorloge((n) => n + 1), 30_000);
    return () => {
      window.removeEventListener('six-ordinateur-appaire', lire);
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let fini = false;
    let arreter: (() => void) | undefined;
    void supabase().then(async (sb) => {
      if (!sb) return;
      const lire = async () => {
        const [l, comptes] = await Promise.all([
          listerOrdinateurs(sb).catch(() => []),
          lireAppareils(),
        ]);
        // Un ordinateur déconnecté du compte (déconnexion, session fermée ou expirée) n'est plus proposé ;
        // un ordinateur seulement éteint reste, avec « Vu pour la dernière fois … ».
        if ('erreur' in comptes) {
          if (!fini) setOrdinateurs(l);
          return;
        }
        const connectes = new Map(comptes.appareils.map((a) => [a.appareil, a]));
        // Un ordinateur en ligne (signalé il y a moins de 2 minutes) reste proposé même s'il manque dans la liste
        // des appareils (cas d'un serveur qui n'a pas pu l'y inscrire) : il est bien là, connecté au compte.
        const gardes = l.filter((o) => connectes.has(o.appareil) || enLigne(o));
        const noms = nomsDistincts(
          gardes.map((o) => ({
            appareil: o.appareil,
            nom: o.nom,
            cree_le: connectes.get(o.appareil)?.cree_le,
          })),
        );
        if (!fini)
          setOrdinateurs(gardes.map((o) => ({ ...o, nom: noms.get(o.appareil) ?? o.nom })));
      };
      await lire();
      if (!fini) arreter = ecouterOrdinateurs(sb, () => void lire());
    });
    return () => {
      fini = true;
      arreter?.();
    };
  }, []);

  // Retour du scan : /cosinus?appairer=<demande>&code=<code> (ouvert dans l'app par le lien du QR).
  const demandeScan = params.get('appairer') ?? '';
  const codeScan = params.get('code') ?? '';
  useEffect(() => {
    if (!demandeScan || !codeScan) return;
    void terminer(demandeScan, codeScan);
    router.replace('/cosinus');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement quand l'adresse apporte un code
  }, [demandeScan, codeScan]);

  async function terminer(demande: string, valeur: string) {
    setInfo('');
    const sb = await supabase();
    if (!sb) return;
    const appareil = await appairer(sb, demande, valeur).catch(() => '');
    if (!appareil) {
      setInfo('Code incorrect ou expiré. Recommencez.');
      return;
    }
    memoriserAppairage(appareil);
    setAttente(null);
    setCode('');
  }

  async function choisir(o: Ordinateur) {
    setInfo('');
    if (!enLigne(o)) {
      setInfo(`« ${o.nom} » n’est pas en ligne : ouvrez Six sur cet ordinateur.`);
      return;
    }
    const sb = await supabase();
    if (!sb) return;
    try {
      setAttente({ demande: await demanderQr(sb, o.appareil), nom: o.nom });
    } catch {
      setInfo('Impossible de joindre cet ordinateur. Réessayez.');
    }
  }

  const ordinateur = ordinateurs.find((o) => o.appareil === appaire);

  if (ordinateur)
    return (
      <div className="ordi-choix">
        <div className="ordi-ligne">
          <span className="remote-point" data-actif={enLigne(ordinateur) || undefined} />
          <Icon name="ordinateur" size={16} stroke={1.8} />
          <strong>{ordinateur.nom}</strong>
          <button type="button" className="ordi-lien" onClick={() => memoriserAppairage('')}>
            Changer
          </button>
        </div>
        {ordinateur.environnements.length ? (
          <div className="ordi-envs" role="radiogroup" aria-label="Environnement">
            <span className="ordi-envs-titre">Environnement</span>
            <button
              type="button"
              role="radio"
              aria-checked={!environnement}
              className="ordi-env-choix"
              onClick={() => onEnvironnement('')}
            >
              <span>Sans environnement</span>
              {!environnement && <Icon name="check" size={15} stroke={2.2} />}
            </button>
            {ordinateur.environnements.map((e) => (
              <button
                type="button"
                key={e.id}
                role="radio"
                aria-checked={environnement === e.id}
                className="ordi-env-choix"
                onClick={() => onEnvironnement(e.id)}
              >
                <Icon name="dossier" size={15} stroke={1.8} />
                <span>{e.nom}</span>
                {environnement === e.id && <Icon name="check" size={15} stroke={2.2} />}
              </button>
            ))}
          </div>
        ) : (
          <p className="ordi-info">
            Pour travailler dans un dossier de cet ordinateur, ajoutez-le depuis Cosinus sur cet
            appareil.
          </p>
        )}
        {!enLigne(ordinateur) && (
          <p className="ordi-info">
            {presence(ordinateur.vu)} : ouvrez Six sur cet ordinateur pour qu’il travaille.
          </p>
        )}
      </div>
    );

  return (
    <div className="ordi-choix">
      <h2 className="ordi-titre">Ajouter un ordinateur</h2>
      {attente ? (
        <>
          <p className="ordi-info">
            Un code QR s’affiche sur « {attente.nom} » : scannez-le, ou tapez le code à 6 chiffres.
          </p>
          <button type="button" className="ordi-scanner" onClick={() => setScanner(true)}>
            <Icon name="qr" size={18} stroke={1.8} />
            Scanner le code Six Remote
          </button>
          {scanner && (
            <ScannerQr
              onFermer={() => setScanner(false)}
              onRemote={(demande, valeur) => {
                setScanner(false);
                void terminer(demande, valeur);
              }}
            />
          )}
          <form
            className="ordi-code"
            onSubmit={(e) => {
              e.preventDefault();
              void terminer(attente.demande, code);
            }}
          >
            <CodeOtp value={code} onChange={setCode} />
            <button type="submit" disabled={code.replace(/\D/g, '').length !== 6}>
              Valider
            </button>
          </form>
          <button type="button" className="ordi-lien" onClick={() => setAttente(null)}>
            Annuler
          </button>
        </>
      ) : ordinateurs.length ? (
        <>
          <p className="ordi-info">Sélectionnez l’ordinateur sur lequel Cosinus doit travailler.</p>
          <ul className="ordi-liste">
            {ordinateurs.map((o) => (
              <li key={o.appareil}>
                <button type="button" onClick={() => void choisir(o)}>
                  <span className="ordi-icone" aria-hidden="true">
                    <Icon name="ordinateur" size={18} stroke={1.7} />
                  </span>
                  <span className="ordi-nom">{o.nom}</span>
                  <span className="ordi-etat" data-actif={enLigne(o) || undefined}>
                    {enLigne(o) ? 'En ligne' : presence(o.vu)}
                  </span>
                  <Icon name="chevron" size={14} stroke={2} />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="ordi-info">
            Aucun ordinateur n’est encore associé à ce compte. Installez l’application Six sur votre
            ordinateur et connectez-vous avec ce compte : il apparaîtra ici.
          </p>
          <Link className="ordi-scanner" href="/reglages?v=appareils">
            <Icon name="ordinateur" size={18} stroke={1.8} />
            Associer un ordinateur
          </Link>
        </>
      )}
      {info && <p className="ordi-info ordi-erreur">{info}</p>}
    </div>
  );
}
