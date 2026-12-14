'use client';

import { useEffect, useState } from 'react';
import { Groupe, Ligne, LigneInfo, LigneInterrupteur, LigneLien } from './Liste';
import { CreditsSix, FacturationPage, ForfaitsSix } from './Facturation';
import styles from './Facturation.module.css';
import { lireEtatPremium, type EtatPremium } from '@/lib/premium-client';
import { formatJetons, lireAppareils, nomsDistincts, type Appareil } from '@/lib/appareils';
import { FORFAITS, dans, jourEtHeure } from '@/lib/forfaits';
import { etatNotifications } from '@/lib/autorisations';
import {
  autoriserNotifications,
  ecrireInstructions,
  ecrirePrefsNotifications,
  envoyerNotification,
  exporterDonneesLocales,
  lireInstructions,
  lirePrefsNotifications,
  telechargerTexte,
} from '@/lib/preferences';
import { LIEN_CONDITIONS, LIEN_CONFIDENTIALITE, LIEN_MENTIONS } from '@/lib/liens';
import { ecrireInstructionsCompte, lireInstructionsCompte } from '@/lib/instructions-compte';
import {
  FICHIER_INSTRUCTIONS,
  INSTRUCTIONS_COSINUS_MAX,
  INSTRUCTIONS_SIX_MAX,
  type Instructions,
} from '@/lib/travail';

/**
 * Sections des réglages ajoutées sur le modèle des réglages d'un assistant d'IA de bureau (Compte, Facturation,
 * Utilisation, Votre Six, Notifications, Confidentialité, Application de bureau), avec le design de Six.
 * Chaque réglage montré ici agit vraiment : rien de décoratif.
 */

type Ouvrir = (vue: string) => void;

// ---------- Facturation ----------
/** Réglages → Facturation, et la page de choix des forfaits. */
export function FacturationVue({ onOuvrir }: { onOuvrir: Ouvrir }) {
  return <FacturationPage onChoisir={() => onOuvrir('forfaits')} />;
}
export const ForfaitsVue = ForfaitsSix;

// ---------- Utilisation : session de 5 h et semaine, comme chez les grands assistants ----------
function Jauge({ label, part, bas }: { label: string; part: number; bas: string }) {
  return (
    <div className={styles.jauge}>
      <div className={styles.jaugeHaut}>
        <b>{label}</b>
        <span>{part} % utilisés</span>
      </div>
      <span
        className="usage-barre"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={part}
      >
        <span style={{ width: `${part}%` }} data-plein={part >= 100 || undefined} />
      </span>
      <span className={styles.jaugeBas}>{bas}</span>
    </div>
  );
}

/**
 * Part de chaque appareil dans l'usage du mois (forfait unique : Responsive, Chat et Cosinus), en jauges arrondies.
 * 12/12 : déplacé ici depuis la page Appareils, qui ne sert qu'à connecter et retirer des appareils.
 */
function UsageParAppareil({ maj }: { maj: number }) {
  const [liste, setListe] = useState<{ appareils: Appareil[]; ici?: string } | null>(null);
  useEffect(() => {
    let actif = true;
    void lireAppareils().then((r) => {
      if (actif && 'appareils' in r) setListe({ appareils: r.appareils, ici: r.cetAppareil });
    });
    return () => {
      actif = false;
    };
  }, [maj]);
  if (!liste) return null;
  const avecUsage = liste.appareils.filter((a) => (a.jetons ?? 0) > 0);
  const total = avecUsage.reduce((t, a) => t + (a.jetons ?? 0), 0);
  if (!total) return null;
  const noms = nomsDistincts(liste.appareils);
  return (
    <Groupe
      titre="Par appareil · ce mois-ci"
      pied="Part de chaque appareil dans votre usage du mois. Tous partagent les mêmes limites."
    >
      {[...avecUsage]
        .sort((a, b) => (b.jetons ?? 0) - (a.jetons ?? 0))
        .map((a) => {
          const part = Math.round((100 * (a.jetons ?? 0)) / total);
          const nom = noms.get(a.appareil) || a.nom || 'Appareil';
          return (
            <div key={a.appareil} className={styles.jauge}>
              <div className={styles.jaugeHaut}>
                <b>{a.appareil === liste.ici ? `${nom} (cet appareil)` : nom}</b>
                <span>
                  {part} % · {formatJetons(a.jetons ?? 0)}
                </span>
              </div>
              <span
                className="usage-barre"
                role="progressbar"
                aria-label={nom}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={part}
              >
                <span style={{ width: `${Math.max(part, 2)}%` }} />
              </span>
            </div>
          );
        })}
    </Groupe>
  );
}

export function UtilisationVue({ onOuvrir }: { onOuvrir: Ouvrir }) {
  const [etat, setEtat] = useState<EtatPremium | null | undefined>(undefined);
  const [maj, setMaj] = useState(0);
  const lire = () => void lireEtatPremium().then((e) => (setEtat(e), setMaj(Date.now())));
  useEffect(lire, []);
  if (etat === undefined) return <p className="lg-pied">Chargement…</p>;
  if (etat === null || !etat.usage)
    return <p className="lg-pied">Pas de réseau. Réessayez dans un instant.</p>;
  const u = etat.usage;
  const nom = FORFAITS.find((f) => f.id === u.forfait)?.nom ?? 'Gratuit';
  return (
    <>
      <Groupe
        titre={`Limites d’utilisation · ${nom}`}
        pied={
          'Chaque demande compte selon sa lourdeur réelle : une question courte compte très peu, une longue tâche avec Pluton beaucoup plus. Le Chat, Responsive et Cosinus partagent les mêmes limites.'
        }
      >
        {u.forfait !== 'ultraplus' && (
          <Jauge
            label="Session en cours"
            part={u.session.part}
            bas={
              u.session.fin
                ? `Se renouvelle ${dans(u.session.fin)}`
                : 'Commence à votre prochain message, pour 5 heures'
            }
          />
        )}
        <Jauge
          label="Cette semaine"
          part={u.semaine.part}
          bas={`Se renouvelle ${jourEtHeure(u.semaine.fin)}`}
        />
      </Groupe>
      {u.forfait !== 'ultraplus' && !u.sansLimite && (
        <Groupe>
          <Ligne
            icon="haut"
            label={
              u.forfait === 'gratuit'
                ? 'Passer à Plus'
                : u.forfait === 'plus'
                  ? 'Passer à Ultra'
                  : 'Passer à Ultra+'
            }
            sous={
              u.forfait === 'gratuit'
                ? '8 fois plus d’usage, Vénus, Pluton et Cosinus'
                : u.forfait === 'plus'
                  ? '3 fois l’usage de Plus, toutes les 5 heures et chaque semaine'
                  : 'Aucune limite de 5 heures, 2 fois l’usage d’Ultra'
            }
            onClick={() => onOuvrir('forfaits')}
          />
        </Groupe>
      )}
      <UsageParAppareil maj={maj} />
      <CreditsSix />
      <Groupe>
        <Ligne
          icon="refresh"
          label="Actualiser"
          sous={
            maj
              ? `Dernière mise à jour : ${new Date(maj).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
              : undefined
          }
          onClick={lire}
        />
      </Groupe>
    </>
  );
}

// ---------- Votre Six : instructions de Six et de Cosinus ----------
/**
 * Trois niveaux d'instructions : Six (ici), Cosinus pour tous les projets (ici), et chaque projet (son contexte
 * dans Projets, et le fichier SIX.md de son dossier de travail dans Cosinus).
 * Connecté : gardées sur le compte, mêmes sur tous les appareils (les instructions déjà écrites sur cet appareil y
 * sont reprises la première fois). Sans compte : instructions de Six sur cet appareil seulement.
 */
export function InstructionsSix() {
  const [six, setSix] = useState('');
  const [cosinus, setCosinus] = useState('');
  const [garde, setGarde] = useState<Instructions>({ six: '', cosinus: '' });
  const [compte, setCompte] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    let actif = true;
    const local = lireInstructions();
    setSix(local);
    setGarde({ six: local, cosinus: '' });
    void (async () => {
      const distant = await lireInstructionsCompte();
      if (!actif || !distant) return;
      // Première fois sur le compte : ce qui était écrit sur cet appareil y est repris.
      if (!distant.six && local) {
        try {
          await ecrireInstructionsCompte({ ...distant, six: local });
          distant.six = local;
        } catch {
          /* reprise au prochain enregistrement */
        }
      }
      if (!actif) return;
      setCompte(true);
      setSix(distant.six);
      setCosinus(distant.cosinus);
      setGarde(distant);
      ecrireInstructions(distant.six);
    })();
    return () => {
      actif = false;
    };
  }, []);
  const change = six.trim() !== garde.six.trim() || cosinus.trim() !== garde.cosinus.trim();
  async function enregistrer() {
    const i = { six: six.trim(), cosinus: cosinus.trim() };
    setOccupe(true);
    setErreur('');
    try {
      if (compte) await ecrireInstructionsCompte(i);
      ecrireInstructions(i.six);
      setSix(i.six);
      setCosinus(i.cosinus);
      setGarde(i);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Enregistrement impossible. Réessayez.');
    } finally {
      setOccupe(false);
    }
  }
  const pied = (
    <div className="lg-zone-pied">
      <span className="muted small" role={erreur ? 'alert' : undefined}>
        {erreur || (compte ? 'Enregistré sur votre compte' : 'Gardé sur cet appareil')}
      </span>
      <button type="button" className="lg-ajout" disabled={!change || occupe} onClick={enregistrer}>
        {occupe ? 'Enregistrement…' : change ? 'Enregistrer' : 'Enregistré'}
      </button>
    </div>
  );
  return (
    <>
      <Groupe
        titre="Ce que Six doit savoir de vous"
        pied={
          compte
            ? 'Six en tient compte dans le Chat et dans Cosinus, sur tous vos appareils.'
            : 'Six en tient compte dans le Chat et dans Cosinus. Connectez-vous pour les retrouver sur tous vos appareils.'
        }
      >
        <div className="lg-bloc">
          <label htmlFor="instructions" className="lg-label">
            Instructions pour Six
          </label>
          <textarea
            id="instructions"
            className="lg-zone"
            rows={4}
            maxLength={INSTRUCTIONS_SIX_MAX}
            value={six}
            onChange={(e) => setSix(e.target.value)}
            placeholder="ex. : réponses courtes et directes ; je suis étudiant en génie électrique à Kinshasa"
          />
          <span className="muted small">
            {six.length} / {INSTRUCTIONS_SIX_MAX}
          </span>
          {!compte && pied}
        </div>
      </Groupe>
      {compte && (
        <Groupe
          titre="Instructions de Cosinus"
          pied={`Pour tous les projets de Cosinus. Chaque projet ajoute les siennes : son contexte (Projets) et le fichier ${FICHIER_INSTRUCTIONS} de son dossier de travail.`}
        >
          <div className="lg-bloc">
            <label htmlFor="instructions-cosinus" className="lg-label">
              Pour tous les projets
            </label>
            <textarea
              id="instructions-cosinus"
              className="lg-zone"
              rows={5}
              maxLength={INSTRUCTIONS_COSINUS_MAX}
              value={cosinus}
              onChange={(e) => setCosinus(e.target.value)}
              placeholder="ex. : vérifie toujours ton travail avant de dire que c'est fini ; commente le code en français"
            />
            <span className="muted small">
              {cosinus.length} / {INSTRUCTIONS_COSINUS_MAX}
            </span>
            {pied}
          </div>
        </Groupe>
      )}
    </>
  );
}

/** Export de tout ce que Six garde sur l'appareil (mémoire, style, préférences), en Markdown. */
export function ExporterDonnees({ titre = 'Vos données' }: { titre?: string }) {
  return (
    <Groupe titre={titre} pied="Un fichier Markdown lisible. Aucune conversation n’y figure.">
      <Ligne
        icon="down"
        label="Exporter mes données"
        sous="Préférences, style d’écriture, contacts, suivis"
        onClick={() => {
          const { nom, contenu } = exporterDonneesLocales();
          telechargerTexte(nom, contenu);
        }}
      />
    </Groupe>
  );
}

// ---------- Notifications ----------
export function NotificationsSixVue({ android, onOuvrir }: { android: boolean; onOuvrir: Ouvrir }) {
  const [fin, setFin] = useState(false);
  const [refus, setRefus] = useState(false);
  const [indisponible, setIndisponible] = useState(false);
  const [testNotification, setTestNotification] = useState('');
  // Téléphone (app native), ordinateur ou navigateur : lib/autorisations sait lire l'état de chacun.
  const lireEtat = async () => {
    const etat = await etatNotifications();
    setRefus(etat === 'non');
    setIndisponible(etat === 'absent');
    return etat;
  };
  useEffect(() => {
    const actualiser = () =>
      void lireEtat().then((etat) => setFin(etat === 'oui' && lirePrefsNotifications().finReponse));
    actualiser();
    window.addEventListener('focus', actualiser);
    return () => window.removeEventListener('focus', actualiser);
  }, []);
  return (
    <>
      <Groupe
        titre="Dans l’application"
        pied={
          refus
            ? 'Les notifications sont bloquées pour Six dans les réglages de votre appareil ou de votre navigateur.'
            : indisponible
              ? 'Cet appareil ne permet pas les notifications de Six.'
              : 'Utile pour les tâches longues de Cosinus : Six vous prévient quand il a fini, même si vous êtes ailleurs.'
        }
      >
        <LigneInterrupteur
          id="notif-fin"
          icon="bell"
          label="Fin de réponse"
          sous="Une notification quand Six a répondu et que l’app est en arrière-plan"
          checked={fin}
          disabled={indisponible || refus}
          onChange={async (on) => {
            const ok = on ? await autoriserNotifications() : true;
            await lireEtat();
            const valeur = on && ok;
            setFin(valeur);
            ecrirePrefsNotifications({ finReponse: valeur });
          }}
        />
        <Ligne
          icon="bell"
          label="Tester une notification"
          sous="Vérifiez si votre appareil affiche les notifications de Six"
          onClick={async () => {
            const accord = await autoriserNotifications();
            await lireEtat();
            if (!accord) {
              setTestNotification(
                'Autorisez les notifications de Six sur cet appareil, puis réessayez.',
              );
              return;
            }
            const envoyee = await envoyerNotification(
              'Six',
              'Ceci est une notification de test.',
              'six-test',
            );
            setTestNotification(
              envoyee
                ? 'Test envoyé. Si rien ne s’affiche, vérifiez le mode Ne pas déranger et les réglages de notification.'
                : 'Cet appareil a refusé d’afficher la notification de test.',
            );
          }}
        />
        {testNotification && (
          <p role="status" className="muted small">
            {testNotification}
          </p>
        )}
      </Groupe>
      <Groupe titre="Par e-mail" pied="Toujours activé : c’est une protection de votre compte.">
        <LigneInfo
          icon="mail"
          label="Alerte de nouvelle connexion"
          sous="Un e-mail quand votre compte s’ouvre sur un nouvel appareil, avec « Ce n’était pas moi »"
        />
      </Groupe>
      {android && (
        <Groupe titre="Android">
          <Ligne
            icon="phone"
            label="Notifications des apps"
            sous="Préparer une réponse depuis une notification WhatsApp, SMS…"
            onClick={() => onOuvrir('apps')}
          />
        </Groupe>
      )}
    </>
  );
}

// ---------- Confidentialité ----------
export function ConfidentialiteVue({ onOuvrir }: { onOuvrir: Ouvrir }) {
  return (
    <>
      <p className="lg-intro">
        Six est conçu pour que vos conversations restent les vôtres. Pour le détail, consultez la
        politique de confidentialité.
      </p>
      <section className="lg">
        <details className="lg-accordeon" open>
          <summary>Comment Six protège vos données</summary>
          <ul>
            <li>
              Dans Responsive, les noms, numéros, adresses et liens sont masqués sur votre appareil
              avant tout envoi.
            </li>
            <li>Nos serveurs n’enregistrent pas le contenu de vos messages.</li>
            <li>
              Vos discussions et la mémoire de Six restent sur cet appareil ; elles ne vont sur
              votre compte que si vous l’autorisez.
            </li>
            <li>Nous ne vendons pas vos données.</li>
          </ul>
        </details>
        <details className="lg-accordeon">
          <summary>Comment vos données sont utilisées</summary>
          <ul>
            <li>
              Pour vous répondre, le texte passe par le serveur de Six puis par un prestataire
              d’intelligence artificielle : masqué dans Responsive, tel quel dans le Chat et dans
              Cosinus.
            </li>
            <li>Vos conversations ne servent pas à entraîner des modèles d’IA.</li>
            <li>
              Les projets, tâches planifiées et liens de partage sont enregistrés sur votre compte
              (hébergement à Paris, Union européenne).
            </li>
          </ul>
        </details>
      </section>
      <ExporterDonnees />
      <Groupe titre="Gérer">
        <Ligne
          icon="memoire"
          label="Mémoire de Six"
          sous="Voir, couper ou effacer ce que Six retient"
          onClick={() => onOuvrir('votre-six')}
        />
        <Ligne
          icon="partager"
          label="Partages et Cloud"
          sous="Liens de discussion partagés, synchronisation"
          onClick={() => onOuvrir('cloud')}
        />
        <Ligne
          icon="appareils"
          label="Appareils connectés"
          sous="Où votre compte est ouvert"
          onClick={() => onOuvrir('appareils')}
        />
      </Groupe>
      <Groupe titre="Documents">
        <LigneLien
          icon="lock"
          href={LIEN_CONFIDENTIALITE}
          externe
          label="Politique de confidentialité"
        />
        <LigneLien icon="balance" href={LIEN_CONDITIONS} externe label="Conditions d’utilisation" />
        <LigneLien icon="info" href={LIEN_MENTIONS} externe label="Mentions légales" />
      </Groupe>
    </>
  );
}

// ---------- Application de bureau ----------
/** Réglages → Application de bureau : garder ou non les scripts de Six, et où (choix de l'installateur). */
export function GroupeScripts({
  scripts,
  changer,
}: {
  scripts: { garder: boolean; dossier: string };
  changer: (c: Record<string, unknown>) => void | Promise<void>;
}) {
  return (
    <Groupe
      titre="Scripts de Six"
      pied="Pour créer un document, une image ou une pièce, Six écrit parfois un petit programme. Vous recevez toujours seulement le résultat ; ses scripts ne vont jamais dans votre dossier."
    >
      <LigneInterrupteur
        id="bureau-scripts"
        label="Garder les scripts de Six"
        sous={
          scripts.garder
            ? 'Gardés dans le dossier ci-dessous, un sous-dossier par tâche'
            : 'Effacés à la fin de chaque tâche'
        }
        checked={scripts.garder}
        onChange={(on) => void changer({ action: 'scripts', valeur: on })}
      />
      {scripts.garder && (
        <>
          <Ligne
            icon="dossier"
            label="Dossier des scripts"
            sous={scripts.dossier}
            onClick={() => void changer({ action: 'scripts-dossier' })}
          />
          <Ligne
            icon="dossier"
            label="Ouvrir le dossier des scripts"
            onClick={() => void changer({ action: 'scripts-ouvrir' })}
          />
        </>
      )}
    </Groupe>
  );
}

type InfosBureau = {
  version: string;
  demarrage: boolean;
  eveil: boolean;
  autorisations?: { global: boolean; apps: string[]; active?: boolean };
  /** Scripts de Six (choix de l'installateur, modifiable ici) ; absent dans les anciennes versions de l'app. */
  scripts?: { garder: boolean; dossier: string };
};
type PontBureau = {
  reglages?: (c: Record<string, unknown>) => Promise<InfosBureau>;
};

function pontBureau(): PontBureau | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { sixBureau?: PontBureau }).sixBureau ?? null;
}

export function BureauVue() {
  const [infos, setInfos] = useState<InfosBureau>();
  const [erreur, setErreur] = useState('');
  const pont = pontBureau();
  useEffect(() => {
    void pontBureau()
      ?.reglages?.({ action: 'lire' })
      .then(setInfos)
      .catch(() => setErreur('Mettez l’application de bureau à jour pour ces réglages.'));
  }, []);
  const changer = async (c: Record<string, unknown>) => {
    try {
      const r = await pont?.reglages?.(c);
      if (r) setInfos(r);
    } catch {
      setErreur('Le réglage n’a pas pu être changé.');
    }
  };
  if (!pont?.reglages)
    return (
      <p className="lg-pied">
        Ces réglages apparaissent dans l’application Six pour ordinateur. Mettez-la à jour si vous
        l’utilisez déjà.
      </p>
    );
  return (
    <>
      <Groupe>
        <LigneInfo
          icon="ordinateur"
          label="Version de l’application"
          valeur={infos?.version ?? '…'}
        />
      </Groupe>
      <Groupe titre="Démarrage et veille" pied={erreur || undefined}>
        <LigneInterrupteur
          id="bureau-demarrage"
          label="Lancer au démarrage"
          sous="Six s’ouvre quand vous allumez l’ordinateur"
          checked={Boolean(infos?.demarrage)}
          disabled={!infos}
          onChange={(on) => void changer({ action: 'demarrage', valeur: on })}
        />
        <LigneInterrupteur
          id="bureau-eveil"
          label="Garder l’ordinateur éveillé"
          sous="Pendant que Six est ouvert, pour que Cosinus et les tâches continuent ; l’écran peut s’éteindre"
          checked={Boolean(infos?.eveil)}
          disabled={!infos}
          onChange={(on) => void changer({ action: 'eveil', valeur: on })}
        />
      </Groupe>
      {infos?.scripts && <GroupeScripts scripts={infos.scripts} changer={changer} />}
      {/* Seulement quand l'app pilote l'ordinateur (app Electron) ; Six pour Windows n'en donne pas encore. */}
      {infos?.autorisations && (
        <Groupe
          titre="Autorisations permanentes"
          pied="« Toujours autoriser » reste valable d’un lancement à l’autre. L’arrêt d’urgence (Ctrl+Alt+Échap) ou « arrête » les retire aussi."
        >
          <LigneInterrupteur
            id="bureau-controle"
            label="Contrôle de l’ordinateur"
            sous="Six peut utiliser la souris, le clavier et vos applications ; il demande votre accord dans la discussion. Ctrl+Alt+Échap l’arrête"
            checked={infos?.autorisations?.active !== false}
            onChange={(on) => void changer({ action: 'controle', valeur: on })}
          />
          <LigneInfo
            icon="shield"
            label="Accord pour l’ordinateur"
            valeur={
              infos?.autorisations?.global ? 'Toujours autorisé' : 'Demandé à chaque lancement'
            }
          />
          <LigneInfo
            icon="appareils"
            label="Applications toujours autorisées"
            sous={
              infos?.autorisations?.apps.length ? infos.autorisations.apps.join(', ') : 'Aucune'
            }
          />
          {(infos?.autorisations?.global || Boolean(infos?.autorisations?.apps.length)) && (
            <Ligne
              icon="x"
              danger
              label="Retirer toutes les autorisations"
              onClick={() => void changer({ action: 'retirer-autorisations' })}
            />
          )}
        </Groupe>
      )}
      <Groupe titre="Raccourcis">
        <LigneInfo label="Ouvrir les réglages" valeur={<kbd>Ctrl ,</kbd>} />
        <LigneInfo label="Envoyer le message" valeur={<kbd>Entrée</kbd>} />
        <LigneInfo label="Aller à la ligne" valeur={<kbd>Maj Entrée</kbd>} />
      </Groupe>
    </>
  );
}
