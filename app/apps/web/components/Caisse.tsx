'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Marques } from './MoyenPaiement';
import { lireCompte } from '@/lib/compte';
import { entetesCompte } from '@/lib/premium-client';
import type { ForfaitId } from '@/lib/forfaits';
import styles from './Caisse.module.css';

/**
 * Caisse de Six, en deux étapes : « Informations de paiement » puis « Vérification et achat ».
 * Récapitulatif et achat à gauche, encadré d'explication à droite ; sur téléphone, une seule colonne.
 * Le numéro de carte n'est jamais saisi dans Six : les champs du prestataire de paiement prendront la place
 * des cases grisées, et la banque vérifie la carte (3-D Secure). Tant qu'aucun prestataire n'est relié,
 * on peut tout parcourir, mais « Acheter » reste fermé.
 */

export type ArticleCaisse = {
  /** Identifiant de l'offre (plus-mois, credits-10…). */
  id: string;
  titre: string;
  detail: string;
  montant: number;
  /** Forfait dessiné sur la vignette ; absent pour les crédits. */
  forfait?: ForfaitId;
};

type Moyen = 'carte' | 'mobile';

const usd = (n: number) =>
  `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ US`;

function Vignette({ article }: { article: ArticleCaisse }) {
  const n =
    article.forfait === 'ultraplus' || article.forfait === 'ultra'
      ? 3
      : article.forfait === 'plus'
        ? 2
        : 1;
  return (
    <span className={styles.vignette} aria-hidden="true">
      {article.forfait ? (
        <svg viewBox="0 0 24 24" width="34" height="34">
          {[5.2, 8, 10.8].slice(0, n).map((r) => (
            <circle
              key={r}
              cx="12"
              cy="12"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          ))}
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      ) : (
        <b>+{article.montant} $</b>
      )}
    </span>
  );
}

function Etapes({ etape, onEtape }: { etape: 1 | 2; onEtape: (e: 1 | 2) => void }) {
  const etapes = [
    { n: 1 as const, long: 'Informations de paiement', court: 'Paiement' },
    { n: 2 as const, long: 'Vérification et achat', court: 'Vérification' },
  ];
  return (
    <ol className={styles.etapes} aria-label="Étapes du paiement">
      {etapes.map((e, i) => {
        const fait = e.n < etape;
        const actif = e.n === etape;
        return (
          <li
            key={e.n}
            className={`${styles.etape}${actif ? ` ${styles.actif}` : ''}${fait ? ` ${styles.fait}` : ''}`}
            aria-current={actif ? 'step' : undefined}
          >
            {i > 0 && <span className={styles.trait} aria-hidden="true" />}
            <button type="button" disabled={e.n > etape} onClick={() => onEtape(e.n)}>
              <span className={styles.pastille}>
                {fait ? <Icon name="check" size={13} /> : e.n}
              </span>
              <span className={styles.long}>{e.long}</span>
              <span className={styles.court}>{e.court}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function Caisse({ article, onFermer }: { article: ArticleCaisse; onFermer: () => void }) {
  const [etape, setEtape] = useState<1 | 2>(1);
  const [moyen, setMoyen] = useState<Moyen>('carte');
  const [prestataire, setPrestataire] = useState<string | null>(null);
  const [accepte, setAccepte] = useState(false);
  const [compte, setCompte] = useState('');

  useEffect(() => {
    const c = lireCompte();
    setCompte(c.statut === 'connecte' ? c.identifiant : '');
    void entetesCompte()
      .then((h) => fetch('/api/paiement/profil', { headers: h, cache: 'no-store' }))
      .then((r) => (r.ok ? (r.json() as Promise<{ prestataire: string | null }>) : null))
      .then((d) => setPrestataire(d?.prestataire ?? null))
      .catch(() => setPrestataire(null));
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && onFermer();
    window.addEventListener('keydown', touche);
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', touche);
      document.body.style.overflow = avant;
    };
  }, [onFermer]);

  const nomMoyen = moyen === 'carte' ? 'Carte bancaire' : 'Mobile Money';

  return (
    <div className={styles.caisse} role="dialog" aria-modal="true" aria-label="Paiement">
      <header className={styles.bandeau}>
        <div className={styles.bandeauIn}>
          <button type="button" className={styles.fermer} onClick={onFermer} aria-label="Fermer">
            <Icon name="x" size={20} />
          </button>
          <Etapes etape={etape} onEtape={setEtape} />
          <span className={styles.marque}>
            <Icon name="lock" size={13} />
            Paiement sécurisé
          </span>
        </div>
      </header>

      <main className={styles.contenu}>
        {etape === 1 ? (
          <>
            <h1 className={styles.titre}>Moyens de paiement</h1>
            <div className={styles.grille}>
              <section className={styles.panneau}>
                <label className={styles.champ}>
                  <span>Choisissez un moyen de paiement</span>
                  <select value={moyen} onChange={(e) => setMoyen(e.target.value as Moyen)}>
                    <option value="carte">Carte bancaire</option>
                    <option value="mobile">Mobile Money</option>
                  </select>
                </label>

                <fieldset className={styles.champs} disabled={!prestataire}>
                  {moyen === 'carte' ? (
                    <>
                      <label className={styles.champ}>
                        <span>Numéro de carte</span>
                        <input placeholder="1234 1234 1234 1234" readOnly />
                      </label>
                      <div className={styles.deux}>
                        <label className={styles.champ}>
                          <span>Date d’expiration</span>
                          <input placeholder="MM / AA" readOnly />
                        </label>
                        <label className={styles.champ}>
                          <span>Code de sécurité</span>
                          <input placeholder="CVC" readOnly />
                        </label>
                      </div>
                    </>
                  ) : (
                    <div className={styles.deux}>
                      <label className={styles.champ}>
                        <span>Opérateur</span>
                        <select defaultValue="mpesa">
                          <option value="mpesa">M-Pesa</option>
                          <option value="orange">Orange Money</option>
                          <option value="airtel">Airtel Money</option>
                        </select>
                      </label>
                      <label className={styles.champ}>
                        <span>Numéro</span>
                        <input placeholder="+243 …" readOnly />
                      </label>
                    </div>
                  )}
                </fieldset>
                {!prestataire && (
                  <p className={styles.attention}>
                    Le paiement par {moyen === 'carte' ? 'carte' : 'Mobile Money'} ouvre bientôt.
                    Vous pouvez déjà parcourir la commande.
                  </p>
                )}
                <p className={styles.texte}>
                  Vous pourrez vérifier votre commande avant de la finaliser.
                </p>
                <div className={styles.actions}>
                  <button type="button" className={styles.vert} onClick={() => setEtape(2)}>
                    Continuer
                  </button>
                </div>
              </section>

              <aside className={styles.cote}>
                <h2>Moyens de paiement</h2>
                <p>Nous acceptons les moyens de paiement sécurisés suivants :</p>
                <Marques libres />
                <p>Et Mobile Money : M-Pesa, Orange Money, Airtel Money.</p>
                <p className={styles.petit}>
                  <Icon name="lock" size={13} /> Nous ne voyons jamais votre numéro de carte.
                </p>
              </aside>
            </div>
          </>
        ) : (
          <>
            <h1 className={styles.titre}>Vérification et achat</h1>
            <div className={styles.grille}>
              <div className={styles.pile}>
                <section className={`${styles.panneau} ${styles.article}`}>
                  <Vignette article={article} />
                  <div className={styles.articleTxt}>
                    <b>{article.titre}</b>
                    <span>{article.detail}</span>
                  </div>
                  <span className={styles.prix}>{usd(article.montant)}</span>
                </section>

                <section className={styles.panneau}>
                  <div className={styles.totaux}>
                    <span>Sous-total :</span>
                    <span>{usd(article.montant)}</span>
                    <hr />
                    <span>Total :</span>
                    <b>{usd(article.montant)}</b>
                  </div>
                </section>

                <section className={styles.panneau}>
                  <dl className={styles.details}>
                    <div>
                      <dt>Moyen de paiement :</dt>
                      <dd>
                        <span className={styles.vertTexte}>{nomMoyen}</span>
                        <button
                          type="button"
                          className={styles.modifier}
                          onClick={() => setEtape(1)}
                        >
                          (modifier)
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt>Compte Six :</dt>
                      <dd>{compte || 'Votre compte'}</dd>
                    </div>
                    <div>
                      <dt>{article.forfait ? 'Renouvellement :' : 'Utilisation :'}</dt>
                      <dd>
                        {article.forfait
                          ? 'Automatique. Résiliable à tout moment dans Réglages → Facturation : pas de remboursement, votre forfait reste actif jusqu’à la fin de la période payée.'
                          : 'Les crédits servent une fois la limite atteinte. Ils n’expirent pas.'}
                      </dd>
                    </div>
                  </dl>
                  <label className={styles.accord}>
                    <input
                      type="checkbox"
                      checked={accepte}
                      onChange={(e) => setAccepte(e.target.checked)}
                    />
                    <span>
                      J’accepte les{' '}
                      <a href="/conditions" target="_blank" rel="noopener noreferrer">
                        Conditions d’utilisation de Six
                      </a>
                      .
                    </span>
                  </label>
                  {!prestataire && (
                    <p className={styles.attention}>
                      L’achat ouvre dès que notre prestataire de paiement est relié.
                    </p>
                  )}
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.vert}
                      disabled={!accepte || !prestataire}
                    >
                      Acheter
                    </button>
                  </div>
                </section>
                {compte && (
                  <p className={styles.mention}>
                    Un reçu vous sera envoyé par e-mail à l’adresse {compte}.
                  </p>
                )}
              </div>

              <aside className={styles.cote}>
                <h2>Acheter sur Six</h2>
                <p>
                  Une fois l’achat finalisé, votre moyen de paiement sera débité et vous recevrez un
                  reçu par e-mail confirmant votre commande.
                </p>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
