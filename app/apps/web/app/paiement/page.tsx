'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import styles from './paiement.module.css';

/**
 * Page de paiement de Six, ouverte dans le navigateur depuis Réglages → Facturation. La même page pour tout le
 * monde, propre à chaque compte grâce à son lien signé (valable 15 minutes). La personne y choisit carte ou
 * Mobile Money, puis donne son adresse de facturation et, si elle en a un, son numéro fiscal.
 * Le numéro de carte n'est jamais saisi dans Six : il s'écrit dans les champs sécurisés du prestataire de paiement,
 * qui le vérifie auprès de la banque (3-D Secure) au moment de l'enregistrement.
 */

type Profil = {
  nom: string;
  ligne1: string;
  ligne2: string;
  ville: string;
  region: string;
  code_postal: string;
  pays: string;
  telephone: string;
  numero_fiscal: string;
};

const VIDE: Profil = {
  nom: '',
  ligne1: '',
  ligne2: '',
  ville: '',
  region: '',
  code_postal: '',
  pays: 'CD',
  telephone: '',
  numero_fiscal: '',
};

const PAYS: [string, string][] = [
  ['CD', 'République démocratique du Congo'],
  ['CG', 'Congo-Brazzaville'],
  ['AO', 'Angola'],
  ['BE', 'Belgique'],
  ['BI', 'Burundi'],
  ['CM', 'Cameroun'],
  ['CA', 'Canada'],
  ['CI', 'Côte d’Ivoire'],
  ['FR', 'France'],
  ['GA', 'Gabon'],
  ['KE', 'Kenya'],
  ['MA', 'Maroc'],
  ['NG', 'Nigeria'],
  ['GB', 'Royaume-Uni'],
  ['RW', 'Rwanda'],
  ['SN', 'Sénégal'],
  ['CH', 'Suisse'],
  ['TZ', 'Tanzanie'],
  ['US', 'États-Unis'],
  ['ZA', 'Afrique du Sud'],
  ['ZM', 'Zambie'],
];

type Moyen = 'carte' | 'mobile';

export default function PagePaiement() {
  const [jeton, setJeton] = useState('');
  const [fiscal, setFiscal] = useState(false);
  const [etat, setEtat] = useState<'chargement' | 'pret' | 'expire'>('chargement');
  const [prestataire, setPrestataire] = useState<string | null>(null);
  const [moyen, setMoyen] = useState<Moyen>('carte');
  const [profil, setProfil] = useState<Profil>(VIDE);
  const [defaut, setDefaut] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('t') ?? '';
    setJeton(t);
    setFiscal(q.get('section') === 'fiscal');
    // Le jeton ne reste pas dans l'historique ni dans l'adresse affichée.
    window.history.replaceState(null, '', '/paiement');
    if (!t) {
      setEtat('expire');
      return;
    }
    void fetch(`/api/paiement/profil?t=${encodeURIComponent(t)}`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) return setEtat('expire');
        const d = (await r.json()) as { profil: Profil | null; prestataire: string | null };
        if (d.profil) setProfil({ ...VIDE, ...d.profil, pays: d.profil.pays || 'CD' });
        setPrestataire(d.prestataire);
        setEtat('pret');
      })
      .catch(() => setEtat('expire'));
  }, []);

  useEffect(() => {
    if (etat === 'pret' && fiscal) document.getElementById('numero-fiscal')?.focus();
  }, [etat, fiscal]);

  const maj = (k: keyof Profil) => (v: string) => setProfil((p) => ({ ...p, [k]: v }));

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    setMessage(null);
    try {
      const r = await fetch('/api/paiement/profil', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ t: jeton, profil }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        if (r.status === 401) setEtat('expire');
        setMessage({ ok: false, texte: d.error ?? 'Enregistrement impossible. Réessayez.' });
      } else
        setMessage({
          ok: true,
          texte: prestataire
            ? 'Enregistré. Votre banque vérifie maintenant la carte.'
            : 'Adresse et numéro fiscal enregistrés. L’ajout de la carte et du Mobile Money ouvrira dès que le prestataire de paiement sera relié à Six.',
        });
    } catch {
      setMessage({ ok: false, texte: 'Pas de réseau. Réessayez dans un instant.' });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className={styles.fond}>
      <header className={styles.barre}>
        <span className={styles.logo}>Six</span>
        <span className={styles.securise}>
          <Icon name="lock" size={14} />
          Paiement sécurisé
        </span>
      </header>

      <main className={styles.colonne}>
        {etat === 'chargement' && <p className={styles.attente}>Chargement…</p>}

        {etat === 'expire' && (
          <div className={styles.carte}>
            <h1>Ce lien a expiré</h1>
            <p className={styles.sous}>
              Pour votre sécurité, chaque lien de paiement ne vaut que 15 minutes. Rouvrez-le depuis
              Six : Réglages → Facturation → Ajouter un moyen de paiement.
            </p>
            <a className={styles.principal} href="/reglages?v=facturation">
              Retour à Six
            </a>
          </div>
        )}

        {etat === 'pret' && (
          <form className={styles.carte} onSubmit={(e) => void enregistrer(e)}>
            <h1>Ajouter un moyen de paiement</h1>
            <p className={styles.sous}>
              Utilisé pour votre forfait et vos crédits d’utilisation. Vous pouvez en ajouter un
              second, de secours, si le premier est refusé.
            </p>

            <div className={styles.choix} role="radiogroup" aria-label="Moyen de paiement">
              {(
                [
                  ['carte', 'carte', 'Carte bancaire', 'Visa, Mastercard, Amex'],
                  ['mobile', 'phone', 'Mobile Money', 'M-Pesa, Orange, Airtel'],
                ] as const
              ).map(([id, icone, nom, detail]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={moyen === id}
                  className={moyen === id ? styles.choisi : undefined}
                  onClick={() => setMoyen(id)}
                >
                  <Icon name={icone} size={20} />
                  <b>{nom}</b>
                  <span>{detail}</span>
                </button>
              ))}
            </div>

            <fieldset className={styles.bloc} disabled={!prestataire}>
              <legend>{moyen === 'carte' ? 'Carte' : 'Compte Mobile Money'}</legend>
              {moyen === 'carte' ? (
                <div className={styles.champsSecurises}>
                  <label className={styles.champ}>
                    <span>Numéro de carte</span>
                    <input inputMode="numeric" placeholder="1234 1234 1234 1234" readOnly />
                  </label>
                  <div className={styles.deux}>
                    <label className={styles.champ}>
                      <span>Expiration</span>
                      <input placeholder="MM / AA" readOnly />
                    </label>
                    <label className={styles.champ}>
                      <span>Code de sécurité</span>
                      <input placeholder="CVC" readOnly />
                    </label>
                  </div>
                </div>
              ) : (
                <div className={styles.champsSecurises}>
                  <label className={styles.champ}>
                    <span>Opérateur</span>
                    <select defaultValue="mpesa">
                      <option value="mpesa">M-Pesa (Vodacom)</option>
                      <option value="orange">Orange Money</option>
                      <option value="airtel">Airtel Money</option>
                    </select>
                  </label>
                  <label className={styles.champ}>
                    <span>Numéro Mobile Money</span>
                    <input inputMode="tel" placeholder="+243 81 234 5678" readOnly />
                  </label>
                </div>
              )}
              <p className={styles.note}>
                <Icon name="shield" size={15} />
                {prestataire
                  ? moyen === 'carte'
                    ? 'Saisie chez le prestataire de paiement. Votre banque vérifie la carte (3-D Secure) ; aucun montant n’est prélevé.'
                    : 'Vous confirmerez sur votre téléphone avec votre code Mobile Money.'
                  : 'Bientôt disponible : la saisie s’ouvrira chez le prestataire de paiement, qui vérifiera la carte auprès de votre banque. Six ne voit jamais votre numéro.'}
              </p>
            </fieldset>

            <fieldset className={styles.bloc}>
              <legend>Adresse de facturation</legend>
              <label className={styles.champ}>
                <span>Nom complet</span>
                <input
                  autoComplete="name"
                  value={profil.nom}
                  onChange={(e) => maj('nom')(e.target.value)}
                  required
                />
              </label>
              <label className={styles.champ}>
                <span>Pays</span>
                <select
                  autoComplete="country"
                  value={profil.pays}
                  onChange={(e) => maj('pays')(e.target.value)}
                >
                  {PAYS.map(([code, nom]) => (
                    <option key={code} value={code}>
                      {nom}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.champ}>
                <span>Adresse</span>
                <input
                  autoComplete="address-line1"
                  placeholder="Numéro, avenue, quartier"
                  value={profil.ligne1}
                  onChange={(e) => maj('ligne1')(e.target.value)}
                  required
                />
              </label>
              <label className={styles.champ}>
                <span>Complément (facultatif)</span>
                <input
                  autoComplete="address-line2"
                  placeholder="Appartement, immeuble…"
                  value={profil.ligne2}
                  onChange={(e) => maj('ligne2')(e.target.value)}
                />
              </label>
              <div className={styles.deux}>
                <label className={styles.champ}>
                  <span>Ville</span>
                  <input
                    autoComplete="address-level2"
                    value={profil.ville}
                    onChange={(e) => maj('ville')(e.target.value)}
                    required
                  />
                </label>
                <label className={styles.champ}>
                  <span>Code postal</span>
                  <input
                    autoComplete="postal-code"
                    value={profil.code_postal}
                    onChange={(e) => maj('code_postal')(e.target.value)}
                  />
                </label>
              </div>
              <label className={styles.champ}>
                <span>Province ou région</span>
                <input
                  autoComplete="address-level1"
                  value={profil.region}
                  onChange={(e) => maj('region')(e.target.value)}
                />
              </label>
              <label className={styles.champ}>
                <span>Téléphone (facultatif)</span>
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  value={profil.telephone}
                  onChange={(e) => maj('telephone')(e.target.value)}
                />
              </label>
            </fieldset>

            <fieldset className={styles.bloc}>
              <legend>Numéro fiscal (facultatif)</legend>
              <label className={styles.champ}>
                <span>NIF, numéro de TVA ou d’entreprise</span>
                <input
                  id="numero-fiscal"
                  value={profil.numero_fiscal}
                  onChange={(e) => maj('numero_fiscal')(e.target.value)}
                />
              </label>
              <p className={styles.aide}>Il apparaîtra sur vos factures.</p>
            </fieldset>

            <label className={styles.case}>
              <input
                type="checkbox"
                checked={defaut}
                onChange={(e) => setDefaut(e.target.checked)}
              />
              <span>Définir comme moyen de paiement par défaut</span>
            </label>

            {message && (
              <p className={message.ok ? styles.ok : styles.err} role="status">
                {message.texte}
              </p>
            )}

            <button className={styles.principal} type="submit" disabled={envoi}>
              {envoi ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <a className={styles.secondaire} href="/reglages?v=facturation">
              Retour à Six
            </a>
          </form>
        )}

        <p className={styles.pied}>
          Six ne voit ni ne conserve votre numéro de carte : il reste chez le prestataire de
          paiement. Vous pouvez retirer un moyen de paiement à tout moment.
        </p>
      </main>
    </div>
  );
}
