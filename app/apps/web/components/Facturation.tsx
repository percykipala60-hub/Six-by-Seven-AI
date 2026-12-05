'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { LigneInterrupteur } from './Liste';
import { AjoutMoyenPaiement, FenetreNumeroFiscal } from './MoyenPaiement';
import { Caisse, type ArticleCaisse } from './Caisse';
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
  CREDITS_MIN,
  montantCreditsValide,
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
    setInfo,
    recharger,
    acheter,
    restaurer,
    achatIci,
    natif,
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
        {action && <div className={styles.sectionAction}>{action}</div>}
      </div>
      {children}
    </section>
  );
}

// ---------- Facturation : forfait, paiement, numéro fiscal, factures, annulation ----------

export function FacturationPage({ onChoisir }: { onChoisir: () => void }) {
  const f = useFacturation();
  const { etat } = f;
  const [fenetre, setFenetre] = useState<'' | 'moyen' | 'fiscal'>('');
  if (!etat) return <Chargement etat={etat} />;
  const infos = infosForfait(f.actuel);
  const payant = f.actuel !== 'gratuit';
  const apple = etat.moyenPaiement === 'apple' || f.achatIci;
  const derniere = etat.factures?.[0];
  const periode = derniere?.libelle.endsWith('annuel') ? 'Annuel' : 'Mensuel';
  const fait = (message: string) => {
    setFenetre('');
    f.setInfo(message);
    void f.recharger();
  };

  return (
    <div className={styles.page}>
      <Messages info={f.info} erreur={f.erreur} />
      {fenetre === 'moyen' && <AjoutMoyenPaiement onFermer={() => setFenetre('')} onFait={fait} />}
      {fenetre === 'fiscal' && (
        <FenetreNumeroFiscal
          actuel={etat.numeroFiscal ?? ''}
          onFermer={() => setFenetre('')}
          onFait={fait}
        />
      )}

      <div className={styles.forfait}>
        <Embleme id={f.actuel} taille={52} />
        <div className={styles.forfaitTxt}>
          <b>{payant ? `Forfait ${infos.nom}` : 'Six Gratuit'}</b>
          <span className={styles.periode}>{payant ? periode : 'Sans abonnement'}</span>
          <span>
            {payant && etat.jusquA
              ? `Votre abonnement se renouvellera automatiquement le ${dateFin(etat.jusquA)}.`
              : 'Limites de session et de semaine. Passez à Plus pour aller plus loin.'}
          </span>
        </div>
        <button type="button" className={styles.btn} onClick={onChoisir}>
          {payant ? 'Modifier le forfait' : 'Changer de forfait'}
        </button>
      </div>

      <Section
        titre="Paiement"
        texte="Vous pouvez ajouter un moyen de secours au cas où celui par défaut serait refusé."
        action={
          <button type="button" className={styles.btn} onClick={() => setFenetre('moyen')}>
            Ajouter un moyen de paiement
          </button>
        }
      >
        {apple ? (
          <div className={styles.moyen}>
            <span className={styles.tuile}>
              <Icon name="magasin" size={18} />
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
              Mettre à jour
            </a>
          </div>
        ) : (
          <p className={styles.rien}>Aucun moyen de paiement enregistré.</p>
        )}
      </Section>

      <Section titre="Numéro fiscal" texte="Votre numéro fiscal apparaît sur vos factures.">
        <div className={styles.moyen}>
          <div className={styles.ligneTxt}>
            <b className={styles.normal}>
              {etat.numeroFiscal ? etat.numeroFiscal : 'Aucun numéro fiscal enregistré'}
            </b>
            <span>
              {etat.numeroFiscal
                ? 'Affiché sur vos factures.'
                : 'Ajoutez-en un pour l’afficher sur vos factures.'}
            </span>
          </div>
          <button type="button" className={styles.btn} onClick={() => setFenetre('fiscal')}>
            {etat.numeroFiscal ? 'Modifier' : 'Ajouter'}
          </button>
        </div>
      </Section>

      <Factures factures={etat.factures ?? []} onErreur={f.setErreur} />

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
        <Section titre="Annulation">
          <div className={styles.moyen}>
            <div className={styles.ligneTxt}>
              <b className={styles.normal}>Résilier le forfait</b>
              <span>
                Pas de remboursement : votre forfait reste actif jusqu’à la fin de la période déjà
                payée, puis repasse en Gratuit.
              </span>
            </div>
            <a
              className={`${styles.btn} ${styles.btnDanger}`}
              href="https://apps.apple.com/account/subscriptions"
              target="_blank"
              rel="noopener noreferrer"
            >
              Résilier
            </a>
          </div>
        </Section>
      )}
    </div>
  );
}

/** Réglages → Utilisation : crédits d'utilisation (solde, achat, interrupteur), comme chez les grands assistants. */
export function CreditsSix() {
  const f = useFacturation();
  const [caisse, setCaisse] = useState<ArticleCaisse | null>(null);
  const [packs, setPacks] = useState(false);
  // « Autre » : la personne choisit son montant (à partir de CREDITS_MIN dollars, sans plafond).
  const [autre, setAutre] = useState<string | null>(null);
  const { etat } = f;
  if (!etat) return null;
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
    <Section
      titre="Crédits d’utilisation"
      texte="Disponibles pour toutes les tâches, une fois la limite de votre forfait atteinte. Ils n’expirent pas."
      action={<b className={styles.gros}>{solde(credits.solde)}</b>}
    >
      <Messages info={f.info} erreur={f.erreur} />
      {caisse && <Caisse article={caisse} onFermer={() => setCaisse(null)} />}
      <div className={styles.liste}>
        <LigneInterrupteur
          id="credits-actifs"
          icon="sparkles"
          label="Continuer avec mes crédits"
          sous="Quand vous atteignez une limite de session ou de semaine"
          checked={credits.actif}
          disabled={!etat.connecte || etat.veille}
          onChange={(on) => void basculer(on)}
        />
      </div>
      <div className={styles.droite}>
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
            const parApple = f.achatIci && Boolean(f.prixA[p.id]);
            const ouvert = parApple || !f.natif;
            return (
              <button
                key={p.id}
                type="button"
                className={styles.pack}
                disabled={!ouvert || Boolean(f.busy)}
                onClick={() =>
                  parApple
                    ? void f.acheter(p.id, 'credits')
                    : setCaisse({
                        id: p.id,
                        titre: 'Crédits d’utilisation Six',
                        detail: 'Ajoutés à votre solde, sans expiration',
                        montant: p.montant,
                      })
                }
              >
                <b>{dollars(p.montant)}</b>
                <span>{f.busy === p.id ? 'Achat…' : ouvert ? 'Ajouter' : 'Bientôt'}</span>
              </button>
            );
          })}
          {/* Montant libre : par carte seulement (Apple n'accepte que des prix fixes). */}
          {!f.natif && (
            <button
              type="button"
              className={styles.pack}
              aria-expanded={autre !== null}
              onClick={() => setAutre(autre === null ? '' : null)}
            >
              <b>Autre</b>
              <span>Votre montant</span>
            </button>
          )}
        </div>
      )}
      {packs && autre !== null && !f.natif && (
        <form
          className={styles.autreMontant}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(autre.replace(',', '.'));
            if (!montantCreditsValide(n)) return;
            setCaisse({
              id: `credits-${n}`,
              titre: 'Crédits d’utilisation Six',
              detail: 'Ajoutés à votre solde, sans expiration',
              montant: n,
            });
          }}
        >
          <label>
            <span>Montant en dollars</span>
            <span className={styles.autreChamp}>
              <b aria-hidden="true">$</b>
              {/* Texte plutôt que « number » : pas de flèches, seulement des chiffres. */}
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder="900"
                value={autre}
                onChange={(e) => setAutre(e.target.value.replace(/[^0-9]/g, '').slice(0, 7))}
              />
            </span>
          </label>
          <button
            type="submit"
            className={styles.btn}
            disabled={!montantCreditsValide(Number(autre.replace(',', '.')))}
          >
            Ajouter
          </button>
          <small>
            {autre && !montantCreditsValide(Number(autre.replace(',', '.')))
              ? `Un nombre entier de dollars, à partir de ${CREDITS_MIN} $.`
              : `À partir de ${CREDITS_MIN} $, sans plafond.`}
          </small>
        </form>
      )}
    </Section>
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
  const [caisse, setCaisse] = useState<ArticleCaisse | null>(null);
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
            <b>Offre de lancement, une semaine seulement</b>
            {etat.lancementFin
              ? ` (jusqu’au ${new Date(etat.lancementFin).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })})`
              : ''}
            : Plus à {dollars(FORFAITS[1].lancement?.mois ?? 0)} par mois, Ultra à{' '}
            {dollars(FORFAITS[2].lancement?.mois ?? 0)} par mois ou{' '}
            {dollars(FORFAITS[2].lancement?.an ?? 0)} en annuel, Ultra+ à{' '}
            {dollars(FORFAITS[3].lancement?.mois ?? 0)} par mois ou{' '}
            {dollars(FORFAITS[3].lancement?.an ?? 0)} en annuel. Ce prix reste le vôtre tant que
            vous restez abonné.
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
              <span className={styles.economie}>
                −{Math.max(...FORFAITS.map((x) => economieAnnuelle(x, lancement)))} %
              </span>
            )}
          </button>
        ))}
      </div>

      <Messages info={f.info} erreur={f.erreur} />
      {caisse && <Caisse article={caisse} onFermer={() => setCaisse(null)} />}

      <div className={styles.cartes}>
        {FORFAITS.map((x) => {
          const prix = prixForfait(x, periode, lancement);
          const barre = lancement && x.lancement?.[periode] ? x.prix[periode] : null;
          const estActuel = x.id === f.actuel;
          const offreId = `${x.id}-${periode}` as OffrePremium['id'];
          const parApple = f.achatIci && Boolean(f.prixA[offreId]);
          // Dans l'app iPhone, Apple impose son propre achat ; partout ailleurs, la caisse de Six.
          const ouvert = x.id !== 'gratuit' && !estActuel && (parApple || !f.natif);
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
                        ? `${dollars(Math.round(prix * 1200) / 100)} payés en une fois, pour 12 mois`
                        : 'facturé chaque mois'}
                    </>
                  )}
                </span>
              </p>
              <button
                type="button"
                className={`${styles.cta}${ouvert ? ` ${styles.ctaFort}` : ''}`}
                disabled={!ouvert || Boolean(f.busy)}
                onClick={() =>
                  parApple
                    ? void f.acheter(offreId, 'forfait')
                    : setCaisse({
                        id: offreId,
                        titre: `Forfait ${x.nom}`,
                        detail:
                          periode === 'an'
                            ? `Abonnement annuel, payé en une fois (soit ${dollars(prix)} par mois)`
                            : 'Abonnement mensuel',
                        montant: periode === 'an' ? Math.round(prix * 1200) / 100 : prix,
                        forfait: x.id,
                      })
                }
              >
                {estActuel
                  ? 'Votre forfait actuel'
                  : x.id === 'gratuit'
                    ? 'Inclus'
                    : f.busy === offreId
                      ? 'Achat en cours…'
                      : ouvert
                        ? `Passer à ${x.nom}`
                        : 'Bientôt disponible'}
              </button>
              {x.id !== 'gratuit' && (
                <p className={styles.engagement}>
                  {periode === 'an'
                    ? 'Payé d’avance pour l’année · non remboursable'
                    : 'Sans engagement · résiliable à tout moment'}
                </p>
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
                  <Valeur v={l.v.ultraplus} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="lg-pied">
          Chaque forfait a une limite par semaine et, sauf Ultra+, une limite par session de 5
          heures, mesurées selon la lourdeur réelle des demandes. Prix en dollars US, taxes
          comprises lorsqu’elles s’appliquent.
          {f.achatIci &&
            ' Abonnement renouvelé automatiquement, résiliable dans les réglages de votre identifiant Apple.'}
        </p>
      </section>
    </div>
  );
}

// ---------- Factures ----------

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

/** Factures des paiements déjà faits, avec leur reçu PDF. */
function Factures({ factures, onErreur }: { factures: Facture[]; onErreur: (m: string) => void }) {
  return (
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
            <span role="columnheader">Actions</span>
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
                  onClick={() => void telechargerRecu(x).then((m) => m && onErreur(m))}
                >
                  Télécharger le PDF
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.vide}>
          <Icon name="recu" size={22} />
          <span>Aucune facture pour le moment. Vos reçus apparaîtront ici.</span>
        </div>
      )}
    </Section>
  );
}
