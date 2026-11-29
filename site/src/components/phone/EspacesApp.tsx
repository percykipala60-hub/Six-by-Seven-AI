import {
  ArrowUp,
  BriefcaseBusiness,
  Check,
  Download,
  FileText,
  Loader,
  Menu,
  MessageCircle,
  MessagesSquare,
  Monitor,
  Plus,
} from "lucide-react";
import type { ReactNode } from "react";
import { SixAppIcon } from "../brand/Logos";
import styles from "./ResponsiveApp.module.css";

// Le Chat et Cosinus de Six, tels qu'aujourd'hui dans l'appli (thème sombre), pour la visite de l'accueil.
// `s` (0 à 1) fait apparaître les blocs un à un.

const vu = (s: number, seuil: number) => (s >= seuil ? "on" : "off");

/** Chat : une question, puis un rapport PDF prêt à télécharger. */
export function ChatVue({ s = 1 }: { s?: number }) {
  return (
    <div className={styles.fil}>
      <p className={styles.moi} data-show={vu(s, 0.05)}>
        Fais-moi un rapport sur la saison des pluies à Kinshasa, en PDF.
      </p>
      <div className={styles.six} data-show={vu(s, 0.3)}>
        <p>Voici votre rapport : climat, quartiers exposés aux inondations et conseils pratiques, en 4 pages.</p>
      </div>
      <div className={styles.fichier} data-show={vu(s, 0.55)}>
        <span className={styles.fichierIcone}>
          <FileText size={16} />
        </span>
        <span>
          <b>Saison-des-pluies-Kinshasa.pdf</b>
          <small>PDF · 4 pages</small>
        </span>
        <i data-plein={s >= 0.85 || undefined}>
          <Download size={11} /> Télécharger
        </i>
      </div>
    </div>
  );
}

const ETAPES_COSINUS = [
  "Ouvre le dossier Téléchargements",
  "Trouve 12 factures de novembre",
  "Crée le dossier « Factures novembre » et les y range",
  "Écrit le récapitulatif en Word",
];

/** Cosinus : une tâche confiée à l'ordinateur, suivie étape par étape. */
export function CosinusVue({ s = 1, telephone = false }: { s?: number; telephone?: boolean }) {
  const faites = ETAPES_COSINUS.filter((_, k) => s >= 0.3 + k * 0.14).length;
  const fini = faites === ETAPES_COSINUS.length && s >= 0.88;
  return (
    <div className={styles.fil}>
      <div className={styles.ordi} data-show={vu(s, 0)}>
        <Monitor size={13} />
        <span>
          <b>PC du bureau</b> · {telephone ? "travaille pour ce téléphone" : "cet ordinateur"}
        </span>
        <i className={styles.point} />
      </div>
      <p className={styles.moi} data-show={vu(s, 0.08)}>
        Range mes factures de novembre dans un dossier et fais-m’en un récapitulatif.
      </p>
      <div className={styles.etapes} data-show={vu(s, 0.22)}>
        {ETAPES_COSINUS.map((e, k) => (
          <span key={e} data-fait={k < faites || undefined} data-show={vu(s, 0.22 + k * 0.14)}>
            {k < faites ? <Check size={11} strokeWidth={3} /> : <Loader size={11} />}
            {e}
          </span>
        ))}
      </div>
      <div className={styles.six} data-show={fini ? "on" : "off"}>
        <p>C’est fait : 12 factures rangées dans « Factures novembre », récapitulatif enregistré à côté.</p>
      </div>
    </div>
  );
}

const APPAREILS = [
  { nom: "iPhone · App Six", etat: "Cet appareil · En ligne", part: 30 },
  { nom: "PC du bureau", etat: "En ligne", part: 58 },
  { nom: "Mac · App Six", etat: "Vu pour la dernière fois hier, 18:20", part: 12 },
];

/** Réglages → Appareils connectés : un seul forfait, la part de chaque appareil. */
export function AppareilsVue({ s = 1 }: { s?: number }) {
  return (
    <div className={styles.fil}>
      <p className={styles.lbl} data-show={vu(s, 0.02)}>
        Appareils connectés
      </p>
      {APPAREILS.map((a, k) => (
        <div key={a.nom} className={styles.appareil} data-show={vu(s, 0.08 + k * 0.1)}>
          <Monitor size={13} />
          <span>
            <b>{a.nom}</b>
            <small>{a.etat}</small>
          </span>
        </div>
      ))}
      <p className={styles.lbl} data-show={vu(s, 0.45)}>
        Jetons ce mois-ci
      </p>
      {APPAREILS.map((a, k) => (
        <div key={a.nom} className={styles.part} data-show={vu(s, 0.5 + k * 0.1)}>
          <span>{a.nom}</span>
          <i style={{ width: s >= 0.5 + k * 0.1 ? `${a.part}%` : 0 }} />
          <b>{a.part} %</b>
        </div>
      ))}
      <p className={styles.note} data-show={vu(s, 0.85)}>
        Un seul forfait pour Responsive, Chat et Cosinus.
      </p>
    </div>
  );
}

/** Appli Six sur téléphone, thème sombre : barre des espaces en haut, contenu, barre de saisie. */
export function TelephoneSix({
  espace,
  titre,
  saisie,
  children,
}: {
  espace: "responsive" | "chat" | "cosinus" | null;
  titre: string;
  saisie?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.app} ${styles.telephone}`}>
      <div className={styles.statut}>
        <b>9:41</b>
        <span>●●● 4G</span>
      </div>
      <div className={styles.haut}>
        <Menu size={16} />
        <span className={styles.railIcon} data-on={espace === "responsive" || undefined}>
          <MessagesSquare size={14} />
        </span>
        <span className={styles.railIcon} data-on={espace === "chat" || undefined}>
          <MessageCircle size={14} />
        </span>
        <span className={styles.railIcon} data-on={espace === "cosinus" || undefined}>
          <BriefcaseBusiness size={14} />
        </span>
        <span className={styles.avatar} />
      </div>
      <div className={styles.main}>
        <p className={styles.espaceNom}>
          <SixAppIcon size={14} /> {titre}
        </p>
        {children}
        {saisie && (
          <div className={styles.saisie}>
            <Plus size={14} />
            <span>{saisie}</span>
            <ArrowUp size={13} />
          </div>
        )}
      </div>
    </div>
  );
}
