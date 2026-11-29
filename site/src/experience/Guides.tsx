import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Minus, Square, X } from "lucide-react";
import { experience } from "../content/experience";
import { howScreens, scenes } from "../content/phoneScenes";
import { maskExample } from "../content/site";
import { SixAppIcon } from "../components/brand/Logos";
import { ResponsiveApp } from "../components/phone/ResponsiveApp";
import { AppChat as AppChatScreen, SixScreen as SixScreenBase, StatusBar } from "../components/phone/Screens";
import { PHONE_SCREEN_PX } from "../components/phone/screenSize";
import type { LaptopId } from "./ExperienceScene";
import { phoneOverlayAt, laptopOverlayAt } from "./overlays";
import { T, stepAt, useTimeline, useTimelineEffect } from "./timeline";
import how from "../components/phone/HowScreens.module.css";
import styles from "./Experience.module.css";

// ---------- Outils communs ----------

// Écrans de l'appli mémorisés : pendant une étape, seul l'écran en cours est redessiné.
const SixScreen = memo(SixScreenBase);
const AppChat = memo(AppChatScreen);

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

  const screens: ReactNode[] = [
    <ImportStep key="import" s={i === 0 ? s : 1} />,
    <VerifyStep key="verify" s={i === 1 ? s : i > 1 ? 1 : 0} />,
    <SixScreen key="six" scene={scene} step={i < 2 ? 0 : i > 2 ? 2 : s < 0.15 ? 0 : s < 0.45 ? 1 : 2} />,
    i === 3 && s >= 0.5 ? (
      <AppChat key="sent" scene={scene} showIncoming sent={scene.suggestions?.[scene.pick ?? 0]} />
    ) : (
      <SixScreen key="pick" scene={scene} step={i === 3 && s >= 0.12 ? 3 : 2} />
    ),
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

function SixTop({ back }: { back?: boolean }) {
  return (
    <>
      <StatusBar />
      <div className={how.top}>
        {back ? <ChevronLeft size={24} className={how.back} /> : <SixAppIcon size={28} />}
        <b>Six</b>
      </div>
    </>
  );
}

// Étape 1 : la discussion se colle ligne par ligne, puis Six reconnaît WhatsApp.
const ImportStep = memo(function ImportStep({ s }: { s: number }) {
  const d = howScreens.import;
  const lines = d.transcript.filter((_, k) => s >= 0.1 + k * 0.18).length;
  return (
    <div className={how.screen}>
      <SixTop />
      <div className={how.body}>
        <h4 className={how.title}>{d.title}</h4>
        <div className={how.segmented}>
          {d.sources.map((src, k) => (
            <span key={src} data-on={k === 0 || undefined}>
              {src}
            </span>
          ))}
        </div>
        <div className={how.paste}>
          {d.transcript.slice(0, lines).map((line) => (
            <p key={line} className={styles.typed}>
              {line}
            </p>
          ))}
          <span className={how.caret} />
        </div>
        <p className={how.meta} style={{ opacity: s >= 0.66 ? 1 : 0, transition: "opacity .4s" }}>
          {d.meta}
        </p>
        <span className={how.primary} data-pressed={s >= 0.85 || undefined}>
          {d.action}
        </span>
      </div>
    </div>
  );
});

// Étape 2 : les informations sensibles sont masquées une à une.
const VerifyStep = memo(function VerifyStep({ s }: { s: number }) {
  const d = howScreens.verify;
  let k = 0;
  return (
    <div className={how.screen}>
      <SixTop back />
      <div className={how.body}>
        <h4 className={how.title}>{d.title}</h4>
        <p className={how.sub}>{d.sub}</p>
        <div className={how.paste}>
          <p>
            {maskExample.segments.map((seg, idx) => {
              if (typeof seg === "string") return seg;
              const masked = s >= 0.15 + k++ * 0.17;
              return (
                <span key={idx} className={masked ? `${how.token} ${how.masked}` : how.token}>
                  {masked ? seg.masked : seg.original}
                </span>
              );
            })}
          </p>
        </div>
        <p className={how.count} style={{ opacity: s >= 0.68 ? 1 : 0, transition: "opacity .4s" }}>
          {d.count}
        </p>
        <span className={how.primary} data-pressed={s >= 0.85 || undefined}>
          {d.action}
        </span>
      </div>
    </div>
  );
});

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
  // Responsive d'aujourd'hui : l'accueil, puis la cliente (Telegram) collée, puis le SMS d'arnaque.
  const open = i === 0 ? -1 : i === 1 ? 2 : 4;
  const scene = open >= 0 ? scenes[open] : null;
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
              <ResponsiveApp scene={scene} etape={i === 0 ? "accueil" : scene?.scam ? "arnaque" : "reponses"} s={s} />
            </div>
          </div>
        </Fit>
      </div>
    </div>
  );
}
