'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { LigneInterrupteur } from './Liste';
import { EVT_PREMIUM } from './Premium';
import styles from './Facturation.module.css';
import {
  COMPARAISON,
  FORFAITS,
  economieAnnuelle,
  forfait as infosForfait,
  prixForfait,
  type ForfaitId,
  type Periode,
  type ValeurComparee,
} from '@/lib/forfaits';
import {
  dansAppNative,
  dateFin,
  entetesCompte,
  lireEtatPremium,
  reglerCredits,
  type EtatPremium,
  type Facture,
  type OffrePremium,
} from '@/lib/premium-client';
import {
  acheterApple,
  achatsAppleSurCetAppareil,
  prixApple,
  synchroniserAchatsApple,
  type ResultatAchat,
} from '@/lib/achat-apple-client';

/**
 * Trois pages des Réglages, chacune à sa place :
 *  - Forfait : le forfait en cours, « Changer de forfait », les crédits d'utilisation, la résiliation ;
 *  - Forfaits : la page de choix (mensuel ou annuel, trois cartes, tableau comparatif par morceaux) ;
 *  - Moyens de paiement : carte, Mobile Money, App Store, et les factures avec leur reçu PDF.
 * Sur téléphone, tout passe en une colonne.
 */

/** « 12 $ », « 144 $ » : le symbole seul. */
const dollars = (n: number) =>
  `${n.toLocaleString('fr-FR', { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 })} $`;
const solde = (n: number) =>
  `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const montant = (f: Pick<Facture, 'montant' | 'devise'>) =>
  f.devise === 'USD' ? solde(f.montant) : `${f.montant} ${f.devise}`;
const dateCourte = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Emblème de chaque forfait, dessiné pour Six : des orbites (Mercure, Vénus, Pluton), une de plus par forfait. */
export function Embleme({ id, taille = 40 }: { id: ForfaitId; taille?: number }) {
  const n = id === 'gratuit' ? 1 : id === 'plus' ? 2 : 3;
  const orbites = [5.2, 8, 10.8].slice(0, n);
  return (
    <svg
      className={styles.embleme}
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
      {orbites.map((r, k) => {
        const a = (-35 + k * 95) * (Math.PI / 180);
        return (
          <g key={r}>
            <circle cx="12" cy="12" r={r} opacity={0.55} />
            <circle
              cx={12 + r * Math.cos(a)}
              cy={12 + r * Math.sin(a)}
              r={1.25}
              fill="currentColor"
              stroke="none"
            />
          </g>
        );
      })}
    </svg>
  );
}

/** État partagé des trois pages : forfait, achats Apple, messages. */
function useFacturation() {
  const [etat, setEtat] = useState<EtatPremium | null | undefined>(undefined);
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

  function issue(r: ResultatAchat | null, quoi: 'forfait' | 'credits' | 'restaurer') {
    if (!r) {
      if (quoi === 'restaurer') setInfo('Aucun achat à restaurer sur cet identifiant Apple.');
      return;
    }
    if (r.etat === 'actif') {
      setInfo(
        quoi === 'credits'
          ? 'Merci ! Vos crédits sont ajoutés à votre solde. Le reçu arrive par e-mail.'
          : 'Merci ! Votre forfait est actif. Le reçu arrive par e-mail.',
      );
      window.dispatchEvent(new Event(EVT_PREMIUM));
      void recharger();
    } else if (r.etat === 'attente')
      setInfo('Achat en attente d’approbation. Il s’activera dès qu’il sera validé.');
    else if (r.etat === 'erreur') setErreur(r.message);
  }

  async function acheter(id: OffrePremium['id'], quoi: 'forfait' | 'credits') {
    setErreur('');
    setInfo('');
    setBusy(id);
    issue(await acheterApple(id), quoi);
    setBusy('');
  }

  async function restaurer() {
    setErreur('');
    setInfo('');
    setBusy('restaurer');
    issue(await synchroniserAchatsApple(true), 'restaurer');
    setBusy('');
  }

  const achatIci = natif && appleIci && Boolean(etat?.apple) && Boolean(etat?.connecte);
  const actuel: ForfaitId = etat?.forfait ?? (etat?.premium ? 'plus' : 'gratuit');
  return {
    etat,
    setEtat,
    prixA,
    busy,
    erreur,
    setErreur,
    info,
    acheter,
    restaurer,
    achatIci,
    actuel,
  };
}

function Messages({ info, erreur }: { info: string; erreur: string }) {
  return (
    <>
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
    </>
  );
}

function Chargement({ etat }: { etat: EtatPremium | null | undefined }) {
  if (etat === undefined) return <p className="lg-pied">Chargement…</p>;
  return <p className="lg-pied">Pas de réseau. Réessayez dans un instant.</p>;
}

/** Une section à la manière des réglages : titre, texte, et l'action à droite. */
function Section({
  titre,
  texte,
  action,
  children,
}: {
  titre: string;
  texte?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHaut}>
        <div>
          <h2>{titre}</h2>
          {texte && <p>{texte}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------- Forfait ----------

export function ForfaitSix({
  onChoisir,
  onPaiement,
}: {
  onChoisir: () => void;
  onPaiement: () => void;
}) {
  const f = useFacturation();
  const [packs, setPacks] = useState(false);
  const { etat } = f;
  if (!etat) return <Chargement etat={etat} />;
  const infos = infosForfait(f.actuel);
  const payant = f.actuel !== 'gratuit';
  const credits = etat.credits ?? { solde: 0, actif: true, packs: [] };

  async function basculer(actif: boolean) {
    if (!etat?.credits) return;
    f.setErreur('');
    const avant = etat;
    f.setEtat({ ...etat, credits: { ...etat.credits, actif } });
    if (!(await reglerCredits(actif))) {
      f.setEtat(avant);
      f.setErreur('Réglage impossible pour le moment. Réessayez.');
    }
  }

  return (
    <div className={styles.page}>
      <Messages info={f.info} erreur={f.erreur} />

      <div className={styles.entete}>
        <Embleme id={f.actuel} taille={44} />
        <div className={styles.enteteTxt}>
          <b>Six {infos.nom}</b>
          <span>
            {payant && etat.jusquA
              ? `Se renouvelle le ${dateFin(etat.jusquA)}`
              : 'Limites de session et de semaine'}
          </span>
        </div>
        <button
          type="button"
          className={`${styles.btn} ${payant ? '' : styles.btnFort}`}
          onClick={onChoisir}
        >
          {payant ? 'Changer de forfait' : 'Voir les forfaits'}
        </button>
      </div>

      <Section
        titre="Crédits d’utilisation"
        texte="Quand la limite de votre forfait est atteinte, Six continue en déduisant chaque demande de votre solde, selon sa lourdeur réelle. Sans crédits, rien n’est prélevé."
      >
        <div className={styles.ligne}>
          <div className={styles.ligneTxt}>
            <b className={styles.gros}>{solde(credits.solde)}</b>
            <span>Solde actuel · n’expire pas</span>
          </div>
          <button
            type="button"
            className={styles.btn}
            aria-expanded={packs}
            onClick={() => setPacks(!packs)}
          >
            Acheter des crédits
          </button>
        </div>
        {packs && (
          <div className={styles.packs}>
            {credits.packs.map((p) => {
              const achetable = f.achatIci && Boolean(f.prixA[p.id]);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={styles.pack}
                  disabled={!achetable || Boolean(f.busy)}
                  onClick={() => void f.acheter(p.id, 'credits')}
                >
                  <b>{dollars(p.montant)}</b>
                  <span>
                    {f.busy === p.id
                      ? 'Achat…'
                      : achetable
                        ? 'Ajouter'
                        : etat.veille
                          ? 'Bientôt'
                          : 'Sur iPhone'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className={styles.liste}>
          <LigneInterrupteur
            id="credits-actifs"
            icon="sparkles"
            label="Continuer avec mes crédits"
            sous="Une fois la limite de session ou de semaine atteinte"
            checked={credits.actif}
            disabled={!etat.connecte || etat.veille}
            onChange={(on) => void basculer(on)}
          />
        </div>
      </Section>

      <Section
        titre="Moyen de paiement"
        texte="Carte, Mobile Money, App Store et vos factures."
        action={
          <button type="button" className={styles.btn} onClick={onPaiement}>
            Gérer
          </button>
        }
      />

      {f.achatIci && (
        <Section
          titre="Achats sur iPhone"
          texte="Retrouvez un forfait ou des crédits déjà achetés avec votre identifiant Apple."
          action={
            <button
              type="button"
              className={styles.btn}
              disabled={Boolean(f.busy)}
              onClick={() => void f.restaurer()}
            >
              Restaurer
            </button>
          }
        />
      )}

      {payant && (
        <Section
          titre="Résiliation"
          texte="Votre forfait reste actif jusqu’à la fin de la période payée."
          action={
            <a
              className={`${styles.btn} ${styles.btnDanger}`}
              href="https://apps.apple.com/account/subscriptions"
              target="_blank"
              rel="noopener noreferrer"
            >
              Résilier
            </a>
          }
        />
      )}
    </div>
  );
}

// ---------- Forfaits : la page de choix ----------

function Valeur({ v }: { v: ValeurComparee }) {
  if (v === true)
    return (
      <span className={styles.oui} aria-label="Inclus">
        <Icon name="check" size={16} />
      </span>
    );
  if (v === false)
    return (
      <span className={styles.non} aria-label="Non inclus">
        —
      </span>
    );
  return <span className={styles.txtVal}>{v}</span>;
}

export function ForfaitsSix() {
  const f = useFacturation();
  const [periode, setPeriode] = useState<Periode>('an');
  const { etat } = f;
  if (!etat) return <Chargement etat={etat} />;
  const lancement = Boolean(etat.lancement);

  return (
    <div className={styles.page}>
      <header className={styles.titrePage}>
        <h1>Un forfait pour chaque façon de travailler</h1>
        <p>Rien n’est illimité, tout est clair : vous voyez toujours ce qu’il vous reste.</p>
      </header>

      {lancement && (
        <div className={styles.offre} role="note">
          <Icon name="sparkles" size={18} />
          <span>
            <b>Offre de lancement</b> : Plus à {dollars(12)} par mois, ou {dollars(10)} en annuel.
            Ce prix reste le vôtre tant que vous restez abonné.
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

      <Messages info={f.info} erreur={f.erreur} />

      <div className={styles.cartes}>
        {FORFAITS.map((x) => {
          const prix = prixForfait(x, periode, lancement);
          const barre = lancement && x.lancement ? x.prix[periode] : null;
          const estActuel = x.id === f.actuel;
          const offreId = `${x.id}-${periode}` as OffrePremium['id'];
          const achetable = x.id !== 'gratuit' && f.achatIci && Boolean(f.prixA[offreId]);
          return (
            <article
              key={x.id}
              className={`${styles.carte}${x.id === 'plus' ? ` ${styles.vedette}` : ''}`}
            >
              {x.id === 'plus' && <span className={styles.ruban}>Le plus choisi</span>}
              <Embleme id={x.id} />
              <h3>{x.nom}</h3>
              <p className={styles.accroche}>{x.accroche}</p>
              <p className={styles.prix}>
                {barre !== null && <s>{dollars(barre)}</s>}
                <b>{dollars(prix)}</b>
                <span className={styles.unite}>
                  {x.id === 'gratuit' ? (
                    'pour toujours'
                  ) : (
                    <>
                      USD / mois
                      <br />
                      {periode === 'an'
                        ? `${dollars(prix * 12)} facturés par an`
                        : 'facturé chaque mois'}
                    </>
                  )}
                </span>
              </p>
              <button
                type="button"
                className={`${styles.cta}${achetable ? ` ${styles.ctaFort}` : ''}`}
                disabled={estActuel || !achetable || Boolean(f.busy)}
                onClick={() => void f.acheter(offreId, 'forfait')}
              >
                {estActuel
                  ? 'Votre forfait actuel'
                  : x.id === 'gratuit'
                    ? 'Inclus'
                    : f.busy === offreId
                      ? 'Achat en cours…'
                      : achetable
                        ? `Passer à ${x.nom}`
                        : etat.veille
                          ? 'Bientôt disponible'
                          : 'Dans l’app iPhone'}
              </button>
              {x.id !== 'gratuit' && (
                <p className={styles.engagement}>Sans engagement · résiliable à tout moment</p>
              )}
              <div className={styles.inclus}>
                <p>{x.inclusTitre}</p>
                <ul>
                  {x.avantages.map((a) => (
                    <li key={a}>
                      <Icon name="check" size={15} />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      <section className={styles.comparer} aria-label="Comparer les forfaits">
        <h2>Comparer les forfaits</h2>
        <div className={styles.tableau}>
          <div className={`${styles.rang} ${styles.rangTete}`}>
            <span />
            {FORFAITS.map((x) => (
              <span key={x.id} className={x.id === 'plus' ? styles.colVedette : undefined}>
                {x.nom}
              </span>
            ))}
          </div>
          {COMPARAISON.map((bloc) => (
            <div key={bloc.titre} className={styles.bloc}>
              <h3>{bloc.titre}</h3>
              {bloc.lignes.map((l) => (
                <div key={l.libelle} className={styles.rang}>
                  <span className={styles.libelle}>
                    {l.libelle}
                    {l.detail && <small>{l.detail}</small>}
                  </span>
                  <Valeur v={l.v.gratuit} />
                  <Valeur v={l.v.plus} />
                  <Valeur v={l.v.ultra} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="lg-pied">
          Chaque forfait a une limite par session de 5 heures et une limite par semaine, mesurées
          selon la lourdeur réelle des demandes. Prix en dollars US, taxes comprises lorsqu’elles
          s’appliquent.
          {f.achatIci &&
            ' Abonnement renouvelé automatiquement, résiliable dans les réglages de votre identifiant Apple.'}
        </p>
      </section>
    </div>
  );
}

// ---------- Moyens de paiement ----------

/** Marques des moyens de paiement, en pastilles. */
function Marque({ nom }: { nom: 'visa' | 'mastercard' | 'amex' | 'mpesa' | 'orange' | 'airtel' }) {
  if (nom === 'mastercard')
    return (
      <span className={`${styles.marque} ${styles.mc}`} aria-label="Mastercard">
        <i />
        <i />
      </span>
    );
  const texte = {
    visa: 'VISA',
    amex: 'AMEX',
    mpesa: 'M-PESA',
    orange: 'Orange',
    airtel: 'airtel',
  }[nom];
  return <span className={`${styles.marque} ${styles[nom]}`}>{texte}</span>;
}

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

export function MoyensPaiementSix() {
  const f = useFacturation();
  const [ajout, setAjout] = useState(false);
  const { etat } = f;
  if (!etat) return <Chargement etat={etat} />;
  const apple = etat.moyenPaiement === 'apple' || f.achatIci;
  const factures = etat.factures ?? [];

  return (
    <div className={styles.page}>
      <Messages info={f.info} erreur={f.erreur} />

      <Section
        titre="Vos moyens de paiement"
        texte="Six n’enregistre jamais votre numéro de carte : il reste chez le prestataire de paiement."
        action={
          <button
            type="button"
            className={styles.btn}
            aria-expanded={ajout}
            onClick={() => setAjout(!ajout)}
          >
            Ajouter
          </button>
        }
      >
        {apple ? (
          <div className={styles.moyen}>
            <span className={`${styles.marque} ${styles.apple}`}>
              <Icon name="phone" size={14} />
            </span>
            <div className={styles.ligneTxt}>
              <b>
                App Store <span className={styles.defaut}>Par défaut</span>
              </b>
              <span>Carte de votre identifiant Apple</span>
            </div>
            <a
              className={styles.btn}
              href="https://apps.apple.com/account/subscriptions"
              target="_blank"
              rel="noopener noreferrer"
            >
              Gérer
            </a>
          </div>
        ) : (
          <div className={styles.vide}>
            <Icon name="carte" size={22} />
            <span>Aucun moyen de paiement enregistré.</span>
          </div>
        )}
      </Section>

      {ajout && (
        <div className={styles.feuille} role="dialog" aria-label="Ajouter un moyen de paiement">
          <div className={styles.feuilleHaut}>
            <b>Ajouter un moyen de paiement</b>
            <button type="button" aria-label="Fermer" onClick={() => setAjout(false)}>
              <Icon name="x" size={18} />
            </button>
          </div>
          <div className={styles.option}>
            <div className={styles.marques}>
              <Marque nom="visa" />
              <Marque nom="mastercard" />
              <Marque nom="amex" />
            </div>
            <div className={styles.ligneTxt}>
              <b>Carte bancaire</b>
              <span>Visa, Mastercard, American Express</span>
            </div>
            <span className={styles.bientot}>Bientôt</span>
          </div>
          <div className={styles.option}>
            <div className={styles.marques}>
              <Marque nom="mpesa" />
              <Marque nom="orange" />
              <Marque nom="airtel" />
            </div>
            <div className={styles.ligneTxt}>
              <b>Mobile Money</b>
              <span>M-Pesa, Orange Money, Airtel Money</span>
            </div>
            <span className={styles.bientot}>Bientôt</span>
          </div>
          <div className={styles.option}>
            <div className={styles.marques}>
              <span className={`${styles.marque} ${styles.apple}`}>
                <Icon name="phone" size={14} />
              </span>
            </div>
            <div className={styles.ligneTxt}>
              <b>App Store</b>
              <span>Dans l’app Six pour iPhone</span>
            </div>
            <span className={styles.bientot}>{f.achatIci ? 'Actif' : 'Sur iPhone'}</span>
          </div>
        </div>
      )}

      <Section
        titre="Factures"
        texte={factures.length ? 'Chaque reçu est aussi envoyé par e-mail.' : undefined}
      >
        {factures.length ? (
          <div className={styles.factures} role="table" aria-label="Factures">
            <div className={`${styles.facture} ${styles.factureTete}`} role="row">
              <span role="columnheader">Date</span>
              <span role="columnheader">Total</span>
              <span role="columnheader">Statut</span>
              <span role="columnheader">Reçu</span>
            </div>
            {factures.map((x) => (
              <div key={x.reference} className={styles.facture} role="row">
                <span role="cell" title={x.libelle}>
                  {dateCourte(x.date)}
                </span>
                <span role="cell">{montant(x)}</span>
                <span role="cell" className={styles.payee}>
                  Payée
                </span>
                <span role="cell">
                  <button
                    type="button"
                    className={styles.lien}
                    onClick={() => void telechargerRecu(x).then((m) => m && f.setErreur(m))}
                  >
                    PDF
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.vide}>
            <Icon name="billet" size={22} />
            <span>Aucune facture pour le moment. Vos reçus apparaîtront ici.</span>
          </div>
        )}
      </Section>
    </div>
  );
}

/** Ancien nom, gardé pour les écrans qui l'importent encore. */
export function FacturationSix() {
  return <ForfaitsSix />;
}
