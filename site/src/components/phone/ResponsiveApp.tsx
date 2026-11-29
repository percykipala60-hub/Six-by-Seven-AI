import {
  ArrowUp,
  BriefcaseBusiness,
  Copy,
  FileText,
  Lock,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Plus,
  SquarePen,
  TriangleAlert,
} from "lucide-react";
import type { Scene } from "../../content/phoneScenes";
import { SixAppIcon } from "../brand/Logos";
import { ChatVue, CosinusVue } from "./EspacesApp";
import styles from "./ResponsiveApp.module.css";

// L'appli de bureau Six telle qu'elle est aujourd'hui (thème sombre) : la barre des espaces à gauche
// (Responsive, Chat, Cosinus), puis l'espace ouvert. `s` (0 à 1) fait apparaître les blocs un à un.

export type EtapeBureau = "accueil" | "reponses" | "arnaque" | "chat" | "cosinus";

const SAISIE: Record<EtapeBureau, string> = {
  accueil: "Collez une conversation…",
  reponses: "Demandez un autre ton, un objectif…",
  arnaque: "Demandez un autre ton, un objectif…",
  chat: "Demander à Six",
  cosinus: "Confiez une tâche à votre ordinateur…",
};

export function ResponsiveApp({ scene, etape, s = 1 }: { scene?: Scene | null; etape: EtapeBureau; s?: number }) {
  const espace = etape === "chat" ? "chat" : etape === "cosinus" ? "cosinus" : "responsive";
  return (
    <div className={styles.app}>
      <nav className={styles.rail} aria-hidden="true">
        <SixAppIcon size={22} />
        <span className={styles.railIcon}>
          <SquarePen size={14} />
        </span>
        <span className={styles.railIcon} data-on={espace === "responsive" || undefined}>
          <MessagesSquare size={14} />
        </span>
        <span className={styles.railIcon} data-on={espace === "chat" || undefined}>
          <MessageCircle size={14} />
        </span>
        <span className={styles.railIcon} data-on={espace === "cosinus" || undefined}>
          <BriefcaseBusiness size={14} />
        </span>
        <span className={styles.railIcon}>
          <FileText size={14} />
        </span>
        <span className={styles.avatar} />
      </nav>

      <div className={styles.main}>
        {etape === "chat" ? (
          <ChatVue s={s} />
        ) : etape === "cosinus" ? (
          <CosinusVue s={s} />
        ) : etape === "accueil" || !scene ? (
          <div className={styles.accueil}>
            <span className={styles.logo}>
              <SixAppIcon size={34} />
            </span>
            <h3>Bonjour</h3>
            <p>Rien ne presse : préparez votre réponse maintenant, envoyez-la quand vous voulez.</p>
          </div>
        ) : (
          <ResponsiveFil scene={scene} arnaque={etape === "arnaque"} s={s} />
        )}

        <div className={styles.saisie}>
          <Plus size={14} />
          <span>{SAISIE[etape]}</span>
          <ArrowUp size={13} />
        </div>
        {espace === "responsive" && (
          <p className={styles.note}>
            <Lock size={9} /> Masqué sur votre appareil, gardé ici seulement
          </p>
        )}
      </div>
    </div>
  );
}

/** Responsive : la conversation collée (masquée), ce que Six a compris, puis les propositions ou l'alerte. */
export function ResponsiveFil({ scene, arnaque, s = 1 }: { scene: Scene; arnaque: boolean; s?: number }) {
  const vu = (seuil: number) => (s >= seuil ? "on" : "off");
  const choisi = s >= 0.82;
  return (
    <div className={styles.fil} key={scene.app}>
      <div className={styles.envoi} data-show={vu(0.05)}>
        <Lock size={13} />
        <span>
          <b>Texte envoyé, masqué</b>
          <small>
            {scene.scam ? "1 numéro" : "1 prénom"} · conversation {scene.appName}
          </small>
        </span>
        <em>Voir</em>
      </div>

      <div className={styles.six} data-show={vu(0.16)}>
        <p className={styles.lbl}>Ce que Six a compris</p>
        <p>{scene.scam ? "Message inconnu qui promet un gain contre des frais." : scene.understood}</p>
        <dl className={styles.faits}>
          {scene.setting && (
            <div>
              <dt>{scene.setting.label}</dt>
              <dd>{scene.setting.value}</dd>
            </div>
          )}
          <div>
            <dt>Arnaque</dt>
            <dd data-risque={scene.scam ? "" : undefined}>{scene.scam ? "Risque élevé (94 %)" : "Aucun signe (3 %)"}</dd>
          </div>
        </dl>
      </div>

      {arnaque && scene.scam ? (
        <div className={styles.alerte} data-show={vu(0.4)}>
          <TriangleAlert size={16} />
          <div>
            <b>Ce message ressemble à une arnaque</b>
            <p>{scene.scam.text}</p>
            <span className={styles.liens}>
              {scene.scam.actions.map((a) => (
                <i key={a}>{a}</i>
              ))}
              <i>Comment bloquer ce contact</i>
            </span>
          </div>
        </div>
      ) : (
        <div className={styles.six} data-show={vu(0.4)}>
          <p className={styles.lbl}>Réponses proposées</p>
          {scene.suggestions?.map((t, k) => (
            <div key={t} className={styles.pick} data-show={vu(0.48 + k * 0.1)}>
              <div className={styles.reply} data-on={(choisi && k === scene.pick) || undefined}>
                <b>Proposition {"ABC"[k]}</b>
                <span>{t}</span>
              </div>
              {choisi && k === scene.pick && (
                <span className={styles.acts}>
                  <i data-plein>
                    <Copy size={11} /> {s >= 0.92 ? "Copié" : "Copier"}
                  </i>
                  <i>
                    <Pencil size={11} /> Ajuster
                  </i>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
