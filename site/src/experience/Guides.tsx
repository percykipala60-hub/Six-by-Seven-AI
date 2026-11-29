import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Square, X } from "lucide-react";
import { experience } from "../content/experience";
import { scenes } from "../content/phoneScenes";
import { SixAppIcon } from "../components/brand/Logos";
import { ResponsiveApp, ResponsiveFil } from "../components/phone/ResponsiveApp";
import { AppareilsVue, ChatVue, CosinusVue, TelephoneSix } from "../components/phone/EspacesApp";
import { PHONE_SCREEN_PX } from "../components/phone/screenSize";
import type { LaptopId } from "./ExperienceScene";
import { phoneOverlayAt, laptopOverlayAt } from "./overlays";
import { T, stepAt, useTimeline, useTimelineEffect } from "./timeline";
import styles from "./Experience.module.css";

// ---------- Outils communs ----------

// Avancement dans le guide, arrondi au vingtième d'étape : le guide ne se redessine qu'à chaque palier.
function useGuideStep(range: readonly [number, number], count: number) {
  const q = useTimeline((p) => {
    const { i, s } = stepAt(p, range, count);
    return i * 100 + Math.floor(s * 20);
  });
  return { i: Math.floor(q / 100), s: (q % 100) / 20 };
}

// Fondu du guide entier, lu à chaque image : il apparaît au bout de la plongée dans l'écran.
function useOverlay(ref: React.RefObject<HTMLDivElement | null>, opacity: (p: number) => number) {
  const [shown, setShown] = useState(false);
  useTimelineEffect((p) => {
    const el = ref.current;
    if (!el) return;
    const o = opacity(p);
    el.style.opacity = String(o);
    el.style.visibility = o > 0.001 ? "visible" : "hidden";
    // Léger recul à l'entrée : on a l'impression de traverser la vitre.
    el.style.setProperty("--enter", String(o));
    if (o > 0.5 !== shown) setShown(o > 0.5);
  });
  return shown;
}

// Met à l'échelle un contenu dessiné à taille fixe pour qu'il tienne dans son cadre.
function Fit({ w, h, children, className }: { w: number; h: number; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setK(Math.min(width / w, height / h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return (
    <div ref={box} className={[styles.fit, className].filter(Boolean).join(" ")}>
      <div style={{ width: w, height: h, transform: `scale(${k})`, flex: "none" }}>{children}</div>
    </div>
  );
}

// Toutes les étapes du guide, téléphone puis ordinateur, numérotées à la suite.
const ALL_STEPS = [...experience.phoneGuide, ...experience.desktopGuide];

// Colonne de texte : l'étape en cours apparaît en sortant du flou, la précédente s'efface.
// `i` est le numéro de l'étape dans le guide entier (0 à 6) ; seule une fine barre d'avancement l'indique.
const StepText = memo(function StepText({ i }: { i: number }) {
  const steps = ALL_STEPS;
  return (
    <div className={styles.stepText}>
      <div className={styles.stepCount} aria-hidden="true">
        {steps.map((_, k) => (
          <span key={k} data-on={k <= i || undefined} />
        ))}
      </div>
      <div className={styles.stepStack}>
        {steps.map((s, k) => (
          <div
            key={s.title}
            className={styles.stepItem}
            data-state={k === i ? "on" : k < i ? "past" : "next"}
            aria-hidden={k !== i}
          >
            <h2>
              {s.title}
            </h2>
            <p>
              {s.text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
});

// ---------- Guide sur téléphone ----------

export function PhoneGuide() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useOverlay(ref, phoneOverlayAt);
  const { i, s } = useGuideStep(T.phoneGuide, experience.phoneGuide.length);
  const scene = scenes[0];
  const etat = (k: number) => (i === k ? s : i > k ? 1 : 0);

  // Un écran par espace : Chat, Responsive, Cosinus (depuis le téléphone), puis le forfait unique.
  const screens: ReactNode[] = [
    <TelephoneSix key="chat" espace="chat" titre="Chat" saisie="Demander à Six">
      <ChatVue s={etat(0)} />
    </TelephoneSix>,
    <TelephoneSix key="responsive" espace="responsive" titre="Responsive" saisie="Collez une conversation…">
      <ResponsiveFil scene={scene} arnaque={false} s={etat(1)} />
    </TelephoneSix>,
    <TelephoneSix key="cosinus" espace="cosinus" titre="Cosinus" saisie="Confiez une tâche à votre ordinateur…">
      <CosinusVue telephone s={etat(2)} />
    </TelephoneSix>,
    <TelephoneSix key="appareils" espace={null} titre="Réglages">
      <AppareilsVue s={etat(3)} />
    </TelephoneSix>,
  ];

  return (
    <div ref={ref} className={styles.guide} data-kind="phone" aria-hidden={!shown} inert={!shown}>
      <div className={styles.guideInner}>
        <StepText i={i} />
        <Fit w={PHONE_SCREEN_PX.w} h={PHONE_SCREEN_PX.h} className={styles.phoneFit}>
          <div className={styles.phonePanel}>
            {screens.map((node, k) => (
              <div key={k} className={styles.screenLayer} data-state={k === i ? "on" : k < i ? "past" : "next"}>
                {node}
              </div>
            ))}
          </div>
        </Fit>
      </div>
    </div>
  );
}

// ---------- Guide sur ordinateur ----------

function usePortrait() {
  const q = "(max-aspect-ratio: 9/10)";
  const [portrait, setPortrait] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPortrait(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return portrait;
}

export function DesktopGuide({ os }: { os: LaptopId }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useOverlay(ref, laptopOverlayAt);
  const portrait = usePortrait();
  const { i, s } = useGuideStep(T.laptopGuide, experience.desktopGuide.length);
  // Sur ordinateur : Cosinus au travail, le Chat avec plus de place, puis une arnaque repérée par Responsive.
  const scene = scenes[4];
  // Sur téléphone, une fenêtre étroite et haute : elle remplit l'écran sous le texte.
  const W = portrait ? 360 : 860;
  const H = portrait ? 600 : 560;

  return (
    <div ref={ref} className={styles.guide} data-kind="desktop" aria-hidden={!shown} inert={!shown}>
      <div className={styles.guideInner}>
        <StepText i={experience.phoneGuide.length + i} />
        <Fit w={W} h={H} className={styles.deskFit}>
          <div className={styles.window} data-os={os} style={{ width: W, height: H }}>
            <div className={styles.titleBar}>
              {os === "mac" ? (
                <span className={styles.lights}>
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <span className={styles.winTitle}>
                  <SixAppIcon size={16} />
                  Six
                </span>
              )}
              {os === "mac" && <b className={styles.macTitle}>Six</b>}
              {os === "windows" && (
                <span className={styles.winControls}>
                  <Minus size={14} />
                  <Square size={11} />
                  <X size={15} />
                </span>
              )}
            </div>
            <div className={styles.deskResp}>
              <ResponsiveApp scene={scene} etape={i === 0 ? "cosinus" : i === 1 ? "chat" : "arnaque"} s={s} />
            </div>
          </div>
        </Fit>
      </div>
    </div>
  );
}
