'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Groupe, LigneInfo } from './Liste';
import { EVT_PREMIUM } from './Premium';
import styles from './Facturation.module.css';
import {
  FORFAITS,
  economieAnnuelle,
  prixForfait,
  type ForfaitId,
  type Periode,
} from '@/lib/forfaits';
import {
  dansAppNative,
  dateFin,
  entetesCompte,
  lireEtatPremium,
  type EtatPremium,
  type Facture,
} from '@/lib/premium-client';
import {
  acheterApple,
  achatsAppleSurCetAppareil,
  prixApple,
  synchroniserAchatsApple,
  type ResultatAchat,
} from '@/lib/achat-apple-client';

/**
 * Réglages → Facturation, sur le modèle des grands assistants : le forfait en cours, les trois forfaits côte à
 * côte (l'un sous l'autre sur téléphone) avec mensuel ou annuel, puis les factures avec leur reçu en PDF.
 */

/** « 12 $ », « 144 $ » : le symbole seul, comme sur les pages de prix des grands assistants. */
const dollars = (n: number) =>
  `${n.toLocaleString('fr-FR', { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 })} $`;

const montant = (f: Pick<Facture, 'montant' | 'devise'>) => {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: f.devise }).format(
      f.montant,
    );
  } catch {
    return `${f.montant} ${f.devise}`;
  }
};

async function telechargerRecu(f: Facture): Promise<string | null> {
  try {
    const res = await fetch(`/api/premium/recu?reference=${encodeURIComponent(f.reference)}`, {
      headers: await entetesCompte(),
      cache: 'no-store',
    });
    if (!res.ok) return 'Reçu indisponible pour le moment.';
    const blob = await res.blob();
    const nom = `Recu-${f.numero}.pdf`;
    const fichier = new File([blob], nom, { type: 'application/pdf' });
    // Téléphone : la feuille de partage (Enregistrer dans Fichiers, Mail…). Ordinateur : téléchargement.
    if (
      navigator.maxTouchPoints > 0 &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [fichier] })
    ) {
      await navigator.share({ files: [fichier], title: nom }).catch(() => undefined);
      return null;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nom;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return null;
  } catch {
    return 'Pas de réseau. Réessayez dans un instant.';
  }
}

export function FacturationSix() {
  const [etat, setEtat] = useState<EtatPremium | null | undefined>(undefined);
  const [periode, setPeriode] = useState<Periode>('an');
  const [natif, setNatif] = useState(false);
  const [appleIci, setAppleIci] = useState(false);
  const [prixA, setPrixA] = useState<Partial<Record<string, string>>>({});
  const [busy, setBusy] = useState('');
  const [erreur, setErreur] = useState('');
  const [info, setInfo] = useState('');

  const recharger = useCallback(async () => {
    const e = await lireEtatPremium();
    setEtat(e);
    return e;
  }, []);

  useEffect(() => {
    void recharger();
    void dansAppNative().then(setNatif);
    void achatsAppleSurCetAppareil().then((ok) => {
      setAppleIci(ok);
      if (!ok) return;
      void prixApple().then(setPrixA);
      void synchroniserAchatsApple().then((r) => {
        if (r?.etat === 'actif') {
          window.dispatchEvent(new Event(EVT_PREMIUM));
          void recharger();
        }
      });
    });
  }, [recharger]);

  function issue(r: ResultatAchat | null, restauration = false) {
    if (!r) {
      if (restauration) setInfo('Aucun achat à restaurer sur cet identifiant Apple.');
      return;
    }
    if (r.etat === 'actif') {
      setInfo('Merci ! Votre forfait est actif. Le reçu arrive par e-mail.');
      window.dispatchEvent(new Event(EVT_PREMIUM));
      void recharger();
    } else if (r.etat === 'attente')
      setInfo('Achat en attente d’approbation. Votre forfait s’activera dès qu’il sera validé.');
    else if (r.etat === 'erreur') setErreur(r.message);
  }

  async function choisir(id: Exclude<ForfaitId, 'gratuit'>) {
    setErreur('');
    setInfo('');
    setBusy(id);
    issue(await acheterApple(`${id}-${periode}`));
    setBusy('');
  }

  if (etat === undefined) return <p className="lg-pied">Chargement…</p>;
  if (etat === null) return <p className="lg-pied">Pas de réseau. Réessayez dans un instant.</p>;

  const actuel: ForfaitId = etat.forfait ?? (etat.premium ? 'plus' : 'gratuit');
  const lancement = Boolean(etat.lancement);
  const achatIci = natif && appleIci && Boolean(etat.apple) && etat.connecte;
  const factures = etat.factures ?? [];

  return (
    <>
      <Groupe titre="Votre forfait">
        <LigneInfo
          icon="sparkles"
          label={`Six ${FORFAITS.find((f) => f.id === actuel)?.nom ?? 'Gratuit'}`}
          sous={
            actuel !== 'gratuit' && etat.jusquA
              ? `Actif jusqu’au ${dateFin(etat.jusquA)}`
              : etat.veille
                ? 'Pendant le lancement, Six est gratuit et sans limite.'
                : 'Limites de session et de semaine (Réglages → Utilisation)'
          }
        />
      </Groupe>

      {lancement && (
        <div className={styles.offre} role="note">
          <Icon name="sparkles" size={18} />
          <span>
            <b>Offre de lancement</b> : Plus à {dollars(12)} par mois, ou {dollars(10)} par mois en
            annuel. Votre prix reste le même tant que vous restez abonné.
          </span>
        </div>
      )}

      <div className={styles.bascule} role="radiogroup" aria-label="Période de paiement">
        {(['mois', 'an'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={periode === p}
            className={periode === p ? styles.choisi : undefined}
            onClick={() => setPeriode(p)}
          >
            {p === 'mois' ? 'Mensuel' : 'Annuel'}
            {p === 'an' && (
              <span className={styles.economie}>−{economieAnnuelle(FORFAITS[1], lancement)} %</span>
            )}
          </button>
        ))}
      </div>

      {info && (
        <div className="auth-alert-succes" role="status">
          <Icon name="check" size={18} />
          <span>{info}</span>
        </div>
      )}
      {erreur && (
        <div className="auth-alert-err" role="alert">
          <Icon name="alert" size={18} />
          <span>{erreur}</span>
        </div>
      )}

      <div className={styles.cartes}>
        {FORFAITS.map((f) => {
          const prix = prixForfait(f, periode, lancement);
          const barre = lancement && f.lancement ? f.prix[periode] : null;
          const estActuel = f.id === actuel;
          const offreId = `${f.id}-${periode}`;
          return (
            <article
              key={f.id}
              className={`${styles.carte}${f.id === 'plus' ? ` ${styles.vedette}` : ''}`}
            >
              <header>
                <h3>{f.nom}</h3>
                {f.id === 'plus' && <span className={styles.badge}>Le plus choisi</span>}
              </header>
              <p className={styles.accroche}>{f.accroche}</p>
              <p className={styles.prix}>
                {barre !== null && <s>{dollars(barre)}</s>}
                <b>{dollars(prix)}</b>
                {f.id !== 'gratuit' && (
                  <span>
                    {' '}
                    / mois
                    {periode === 'an' ? ` · ${dollars(prix * 12)} facturés par an` : ''}
                  </span>
                )}
              </p>
              {estActuel ? (
                <button type="button" className={styles.bouton} disabled>
                  Votre forfait actuel
                </button>
              ) : f.id === 'gratuit' ? (
                <button type="button" className={styles.bouton} disabled>
                  Inclus
                </button>
              ) : achatIci && prixA[offreId] ? (
                <button
                  type="button"
                  className={`${styles.bouton} ${styles.principal}`}
                  disabled={Boolean(busy)}
                  onClick={() => void choisir(f.id as 'plus' | 'ultra')}
                >
                  {busy === f.id ? 'Achat en cours…' : `Passer à ${f.nom}`}
                </button>
              ) : (
                <button type="button" className={styles.bouton} disabled>
                  {etat.veille ? 'Bientôt disponible' : 'Dans l’app iPhone'}
                </button>
              )}
              <ul>
                {f.avantages.map((a) => (
                  <li key={a}>
                    <Icon name="check" size={16} />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
      <p className="lg-pied">
        Rien n’est illimité : chaque forfait a une limite par session de 5 heures et une limite par
        semaine, mesurées selon la lourdeur réelle des demandes. Prix en dollars US, taxes comprises
        lorsqu’elles s’appliquent.
        {achatIci &&
          ' Abonnement renouvelé automatiquement, résiliable à tout moment dans les réglages de votre identifiant Apple.'}
      </p>

      <Groupe
        titre="Factures"
        pied={factures.length ? 'Chaque reçu est aussi envoyé par e-mail.' : undefined}
      >
        {factures.length ? (
          <div className={styles.factures}>
            {factures.map((f) => (
              <div key={f.reference} className={styles.facture}>
                <span className={styles.factureTxt}>
                  <b>{f.libelle}</b>
                  <span>
                    {dateFin(f.date)} · {montant(f)} · <span className={styles.payee}>Payée</span>
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.recu}
                  onClick={() => void telechargerRecu(f).then((m) => m && setErreur(m))}
                >
                  <Icon name="down" size={16} />
                  Reçu PDF
                </button>
              </div>
            ))}
          </div>
        ) : (
          <LigneInfo icon="billet" label="Aucune facture" sous="Vos reçus apparaîtront ici." />
        )}
      </Groupe>

      {achatIci && (
        <div className="lg-bloc">
          <button
            className="btn"
            type="button"
            disabled={Boolean(busy)}
            onClick={async () => {
              setErreur('');
              setInfo('');
              setBusy('restaurer');
              issue(await synchroniserAchatsApple(true), true);
              setBusy('');
            }}
          >
            Restaurer mes achats
          </button>
        </div>
      )}
    </>
  );
}
