'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from './Icon';
import { entetesCompte } from '@/lib/premium-client';
import styles from './MoyenPaiement.module.css';

/**
 * Fenêtres de Réglages → Facturation, posées au premier plan au-dessus de la page :
 *  - « Ajouter un moyen de paiement » : carte, adresse de facturation (celle déjà enregistrée ou une nouvelle),
 *    moyen par défaut ;
 *  - « Numéro fiscal ».
 * Le numéro de carte n'est jamais saisi dans Six : une fois le prestataire de paiement relié, ses champs sécurisés
 * prennent la place des trois cases de la carte, et la banque vérifie la carte (3-D Secure) à l'ajout.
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

const ADRESSE_VIDE = {
  nom: '',
  ligne1: '',
  ligne2: '',
  ville: '',
  region: '',
  code_postal: '',
  pays: 'CD',
};

/** Tous les pays et territoires (codes ISO), noms en français, par ordre alphabétique. */
const PAS_DES_PAYS = new Set([
  'EU',
  'EZ',
  'UN',
  'QO',
  'XA',
  'XB',
  'ZZ',
  'AC',
  'CP',
  'CQ',
  'DG',
  'EA',
  'IC',
  'TA',
]);
function listePays(): [string, string][] {
  let noms: Intl.DisplayNames;
  try {
    noms = new Intl.DisplayNames(['fr'], { type: 'region', fallback: 'none' });
  } catch {
    return [['CD', 'République démocratique du Congo']];
  }
  const liste: [string, string][] = [];
  const A = 65;
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i, A + j);
      if (PAS_DES_PAYS.has(code)) continue;
      const nom = noms.of(code);
      if (nom && nom !== code) liste.push([code, nom]);
    }
  return liste.sort((a, b) => a[1].localeCompare(b[1], 'fr'));
}

async function lireProfil(): Promise<{ profil: Profil | null; prestataire: string | null } | null> {
  try {
    const r = await fetch('/api/paiement/profil', {
      headers: await entetesCompte(),
      cache: 'no-store',
    });
    return r.ok
      ? ((await r.json()) as { profil: Profil | null; prestataire: string | null })
      : null;
  } catch {
    return null;
  }
}

async function enregistrer(champs: Partial<Profil>): Promise<string | null> {
  try {
    const r = await fetch('/api/paiement/profil', {
      method: 'POST',
      headers: { ...(await entetesCompte()), 'content-type': 'application/json' },
      body: JSON.stringify(champs),
    });
    if (r.ok) return null;
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    return d.error ?? 'Enregistrement impossible. Réessayez.';
  } catch {
    return 'Pas de réseau. Réessayez dans un instant.';
  }
}

/** Fenêtre au premier plan : voile, carte, titre, croix ; Échap ou clic sur le voile pour fermer. */
function Fenetre({
  titre,
  onFermer,
  occupe,
  onSubmit,
  children,
  pied,
}: {
  titre: string;
  onFermer: () => void;
  occupe: boolean;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
  pied: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && !occupe && onFermer();
    window.addEventListener('keydown', touche);
    ref.current?.querySelector<HTMLElement>('input:not(:disabled), select')?.focus();
    return () => window.removeEventListener('keydown', touche);
  }, [occupe, onFermer]);
  return (
    <div
      className={styles.voile}
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && !occupe && onFermer()}
    >
      <form
        ref={ref}
        className={styles.fenetre}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fenetre-titre"
        onSubmit={onSubmit}
      >
        <div className={styles.tete}>
          <h2 id="fenetre-titre">{titre}</h2>
          <button type="button" className={styles.croix} aria-label="Fermer" onClick={onFermer}>
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className={styles.corps}>{children}</div>
        <div className={styles.pied}>{pied}</div>
      </form>
    </div>
  );
}

/** Petites marques de carte, dessinées simplement, dans la case du numéro. */
export function Marques({ libres = false }: { libres?: boolean }) {
  return (
    <span className={libres ? styles.marquesLibres : styles.marques} aria-hidden="true">
      <svg viewBox="0 0 34 22" className={styles.marque}>
        <rect width="34" height="22" rx="3" fill="#1a1f71" />
        <text
          x="17"
          y="15"
          textAnchor="middle"
          fill="#fff"
          fontSize="9.5"
          fontWeight="800"
          fontStyle="italic"
          fontFamily="Arial, sans-serif"
        >
          VISA
        </text>
      </svg>
      <svg viewBox="0 0 34 22" className={styles.marque}>
        <rect width="34" height="22" rx="3" fill="#252525" />
        <circle cx="13.5" cy="11" r="6.5" fill="#eb001b" />
        <circle cx="20.5" cy="11" r="6.5" fill="#f79e1b" fillOpacity="0.9" />
      </svg>
      <svg viewBox="0 0 34 22" className={styles.marque}>
        <rect width="34" height="22" rx="3" fill="#2e77bc" />
        <text
          x="17"
          y="14.5"
          textAnchor="middle"
          fill="#fff"
          fontSize="8"
          fontWeight="800"
          fontFamily="Arial, sans-serif"
        >
          AMEX
        </text>
      </svg>
    </span>
  );
}

function IconeCvc() {
  return (
    <svg viewBox="0 0 26 18" className={styles.cvc} aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="24"
        height="16"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <rect x="1" y="4" width="24" height="3" fill="currentColor" opacity="0.5" />
      <text
        x="18"
        y="14.5"
        textAnchor="middle"
        fill="currentColor"
        fontSize="5.5"
        fontFamily="Arial, sans-serif"
      >
        123
      </text>
    </svg>
  );
}

function Case({
  coche,
  onChange,
  children,
}: {
  coche: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className={styles.case}>
      <input type="checkbox" checked={coche} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** « Ajouter un moyen de paiement », au premier plan dans Six. */
export function AjoutMoyenPaiement({
  onFermer,
  onFait,
}: {
  onFermer: () => void;
  onFait: (message: string) => void;
}) {
  const pays = useMemo(() => listePays(), []);
  const [charge, setCharge] = useState(false);
  const [prestataire, setPrestataire] = useState<string | null>(null);
  const [existante, setExistante] = useState<Profil | null>(null);
  const [memeAdresse, setMemeAdresse] = useState(true);
  const [adresse, setAdresse] = useState(ADRESSE_VIDE);
  const [defaut, setDefaut] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    void lireProfil().then((d) => {
      const p = d?.profil?.ligne1 ? d.profil : null;
      setExistante(p);
      setMemeAdresse(Boolean(p));
      setPrestataire(d?.prestataire ?? null);
      setCharge(true);
    });
  }, []);

  const maj = (k: keyof typeof ADRESSE_VIDE) => (v: string) =>
    setAdresse((a) => ({ ...a, [k]: v }));
  const nouvelle = !memeAdresse || !existante;

  async function ajouter(e: FormEvent) {
    e.preventDefault();
    if (!prestataire) return;
    setOccupe(true);
    setErreur('');
    const m = nouvelle ? await enregistrer(adresse) : null;
    setOccupe(false);
    if (m) return setErreur(m);
    onFait('Moyen de paiement ajouté. Votre banque peut vous demander de confirmer.');
  }

  const resume = existante
    ? [
        existante.nom,
        existante.ligne1,
        [existante.code_postal, existante.ville].filter(Boolean).join(' '),
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <Fenetre
      titre="Ajouter un moyen de paiement"
      onFermer={onFermer}
      occupe={occupe}
      onSubmit={(e) => void ajouter(e)}
      pied={
        <>
          <button type="button" className={styles.annuler} onClick={onFermer} disabled={occupe}>
            Annuler
          </button>
          <button type="submit" className={styles.ajouter} disabled={!prestataire || occupe}>
            {occupe ? 'Ajout…' : 'Ajouter'}
          </button>
        </>
      }
    >
      <fieldset className={styles.carte} disabled={!prestataire}>
        <label className={styles.champ}>
          <span>Numéro de carte</span>
          <span className={styles.avecIcone}>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="1234 1234 1234 1234"
              readOnly
            />
            <Marques />
          </span>
        </label>
        <div className={styles.deux}>
          <label className={styles.champ}>
            <span>Date d’expiration</span>
            <input autoComplete="off" placeholder="MM / AA" readOnly />
          </label>
          <label className={styles.champ}>
            <span>Code de sécurité</span>
            <span className={styles.avecIcone}>
              <input autoComplete="off" placeholder="CVC" readOnly />
              <IconeCvc />
            </span>
          </label>
        </div>
      </fieldset>
      {charge && !prestataire && (
        <p className={styles.bientot}>
          <Icon name="lock" size={14} />
          L’ajout de carte ouvre bientôt. La carte se saisira dans les champs sécurisés du
          prestataire de paiement : nous ne verrons jamais son numéro.
        </p>
      )}

      {existante && (
        <Case coche={memeAdresse} onChange={setMemeAdresse}>
          Utiliser l’adresse de facturation existante
          {memeAdresse && <small className={styles.resume}>{resume}</small>}
        </Case>
      )}

      {nouvelle && (
        <fieldset className={styles.adresse}>
          <legend>Adresse de facturation</legend>
          <label className={styles.champ}>
            <span>Nom complet</span>
            <input
              autoComplete="name"
              value={adresse.nom}
              onChange={(e) => maj('nom')(e.target.value)}
              required
            />
          </label>
          <label className={styles.champ}>
            <span>Pays</span>
            <select
              autoComplete="country"
              value={adresse.pays}
              onChange={(e) => maj('pays')(e.target.value)}
            >
              {pays.map(([code, nom]) => (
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
              value={adresse.ligne1}
              onChange={(e) => maj('ligne1')(e.target.value)}
              required
            />
          </label>
          <label className={styles.champ}>
            <span>Complément (facultatif)</span>
            <input
              autoComplete="address-line2"
              value={adresse.ligne2}
              onChange={(e) => maj('ligne2')(e.target.value)}
            />
          </label>
          <div className={styles.deux}>
            <label className={styles.champ}>
              <span>Ville</span>
              <input
                autoComplete="address-level2"
                value={adresse.ville}
                onChange={(e) => maj('ville')(e.target.value)}
                required
              />
            </label>
            <label className={styles.champ}>
              <span>Code postal</span>
              <input
                autoComplete="postal-code"
                value={adresse.code_postal}
                onChange={(e) => maj('code_postal')(e.target.value)}
              />
            </label>
          </div>
          <label className={styles.champ}>
            <span>Province ou région (facultatif)</span>
            <input
              autoComplete="address-level1"
              value={adresse.region}
              onChange={(e) => maj('region')(e.target.value)}
            />
          </label>
        </fieldset>
      )}

      <Case coche={defaut} onChange={setDefaut}>
        Définir comme moyen de paiement par défaut
      </Case>
      <p className={styles.note}>
        Votre moyen de paiement par défaut sert au renouvellement du forfait et à la recharge
        automatique des crédits si vous l’avez activée. Si l’un de ces paiements est refusé, un
        autre de vos moyens enregistrés peut être utilisé à la place.
      </p>
      {erreur && (
        <p className={styles.erreur} role="alert">
          {erreur}
        </p>
      )}
    </Fenetre>
  );
}

/** « Numéro fiscal », au premier plan dans Six. */
export function FenetreNumeroFiscal({
  actuel,
  onFermer,
  onFait,
}: {
  actuel: string;
  onFermer: () => void;
  onFait: (message: string) => void;
}) {
  const [numero, setNumero] = useState(actuel);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  async function valider(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setErreur('');
    const m = await enregistrer({ numero_fiscal: numero.trim() });
    setOccupe(false);
    if (m) return setErreur(m);
    onFait(numero.trim() ? 'Numéro fiscal enregistré.' : 'Numéro fiscal retiré.');
  }

  return (
    <Fenetre
      titre={actuel ? 'Modifier le numéro fiscal' : 'Ajouter un numéro fiscal'}
      onFermer={onFermer}
      occupe={occupe}
      onSubmit={(e) => void valider(e)}
      pied={
        <>
          <button type="button" className={styles.annuler} onClick={onFermer} disabled={occupe}>
            Annuler
          </button>
          <button
            type="submit"
            className={styles.ajouter}
            disabled={occupe || numero.trim() === actuel}
          >
            {occupe ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <label className={styles.champ}>
        <span>NIF, numéro de TVA ou d’entreprise</span>
        <input value={numero} maxLength={40} onChange={(e) => setNumero(e.target.value)} />
      </label>
      <p className={styles.note}>Il apparaîtra sur vos prochaines factures.</p>
      {erreur && (
        <p className={styles.erreur} role="alert">
          {erreur}
        </p>
      )}
    </Fenetre>
  );
}
