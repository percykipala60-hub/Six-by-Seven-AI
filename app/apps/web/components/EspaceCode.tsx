'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CODE_DEPART,
  EVENEMENT_CODE,
  garderCode,
  lireCode,
  type LangueCode,
  type SourcesCode,
} from '@/lib/espace-code';
import { Icon } from './Icon';

/**
 * Espace Code du volet : on écrit du HTML, du CSS et du JavaScript d'un côté, l'aperçu se met à jour en direct de
 * l'autre. Chaque moitié peut être masquée (l'autre prend toute la place) ; plein écran et agrandissement comme le
 * navigateur. L'aperçu tourne dans un cadre isolé (scripts permis, mais sans accès à Six ni à ses cookies).
 * Le code est gardé sur l'appareil.
 */

type Langue = LangueCode;
type Sources = SourcesCode;

const CLE_PART = 'six-espace-code-part';
const LANGUES: { id: Langue; label: string }[] = [
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'js', label: 'JavaScript' },
];

/** Page complète de l'aperçu ; un HTML qui contient déjà <html> reste tel quel (CSS et JS ajoutés dedans). */
function page({ html, css, js }: Sources): string {
  const style = css.trim() ? `<style>${css}</style>` : '';
  const script = js.trim() ? `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>` : '';
  if (/<html[\s>]/i.test(html)) {
    let p = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${style}</head>`) : style + html;
    p = /<\/body>/i.test(p)
      ? p.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${script}</body>`)
      : p + script;
    return p;
  }
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${style}</head><body>${html}${script}</body></html>`;
}

export function EspaceCode({
  plein,
  onPlein,
  agrandi,
  onAgrandir,
}: {
  plein: boolean;
  onPlein: () => void;
  agrandi: boolean;
  onAgrandir: () => void;
}) {
  const [sources, setSources] = useState<Sources>(CODE_DEPART);
  const [langue, setLangue] = useState<Langue>('html');
  const [vueCode, setVueCode] = useState(true);
  const [vueApercu, setVueApercu] = useState(true);
  const [rendu, setRendu] = useState('');
  const [recharge, setRecharge] = useState(0);
  const [cotes, setCotes] = useState(true);
  const corps = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLTextAreaElement>(null);
  const numeros = useRef<HTMLPreElement>(null);

  // Part du code (le reste va à l'aperçu), réglée en glissant le séparateur et gardée sur l'appareil.
  const [part, setPart] = useState(0.5);
  const [modifieParSix, setModifieParSix] = useState(false);
  useEffect(() => {
    setSources(lireCode());
    const p = Number(localStorage.getItem(CLE_PART));
    if (p >= 0.15 && p <= 0.85) setPart(p);
    // Six a modifié le code depuis la discussion : l'éditeur et l'aperçu suivent aussitôt.
    let t: ReturnType<typeof setTimeout> | undefined;
    const maj = (e: Event) => {
      setSources((e as CustomEvent<Sources>).detail);
      setModifieParSix(true);
      clearTimeout(t);
      t = setTimeout(() => setModifieParSix(false), 2500);
    };
    window.addEventListener(EVENEMENT_CODE, maj);
    return () => {
      window.removeEventListener(EVENEMENT_CODE, maj);
      clearTimeout(t);
    };
  }, []);
  const glisse = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = corps.current;
    if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    // L'aperçu (iframe) avalerait les mouvements de la souris : on le rend « transparent » pendant le glissement.
    el.dataset.glisse = '';
    const bouge = (ev: PointerEvent) => {
      const f = cotes ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      setPart(Math.min(0.85, Math.max(0.15, f)));
    };
    const fin = () => {
      delete el.dataset.glisse;
      window.removeEventListener('pointermove', bouge);
      window.removeEventListener('pointerup', fin);
      setPart((p) => {
        localStorage.setItem(CLE_PART, String(p));
        return p;
      });
    };
    window.addEventListener('pointermove', bouge);
    window.addEventListener('pointerup', fin);
  };
  const clavierSeparateur = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const pas =
      e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -0.05
        : e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 0.05
          : 0;
    if (!pas) return;
    e.preventDefault();
    setPart((p) => {
      const n = Math.min(0.85, Math.max(0.15, p + pas));
      localStorage.setItem(CLE_PART, String(n));
      return n;
    });
  };
  // Aperçu en direct (petit délai pour ne pas recharger à chaque lettre) et code gardé sur l'appareil.
  useEffect(() => {
    const t = setTimeout(() => {
      setRendu(page(sources));
      garderCode(sources);
    }, 250);
    return () => clearTimeout(t);
  }, [sources]);
  // Côte à côte quand il y a la place, sinon l'un au-dessus de l'autre.
  useEffect(() => {
    const el = corps.current;
    if (!el) return;
    const o = new ResizeObserver(() => setCotes(el.clientWidth >= 640));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const texte = sources[langue];
  const lignes = useMemo(
    () => Array.from({ length: texte.split('\n').length }, (_, i) => i + 1).join('\n'),
    [texte],
  );
  const ecrire = (v: string) => setSources((s) => ({ ...s, [langue]: v }));

  const clavier = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const t = e.currentTarget;
    const [a, b] = [t.selectionStart, t.selectionEnd];
    const v = t.value;
    if (e.shiftKey) {
      const debut = v.lastIndexOf('\n', a - 1) + 1;
      if (v.startsWith('  ', debut)) {
        ecrire(v.slice(0, debut) + v.slice(debut + 2));
        requestAnimationFrame(() =>
          t.setSelectionRange(Math.max(debut, a - 2), Math.max(debut, b - 2)),
        );
      }
      return;
    }
    ecrire(`${v.slice(0, a)}  ${v.slice(b)}`);
    requestAnimationFrame(() => t.setSelectionRange(a + 2, a + 2));
  };

  const telecharger = () => {
    const lien = URL.createObjectURL(new Blob([page(sources)], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = lien;
    a.download = 'page.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(lien), 60_000);
  };

  return (
    <div className="code-espace">
      <div className="volet-barre code-barre">
        <div className="code-langues" role="tablist" aria-label="Langage">
          {LANGUES.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              className="volet-onglet"
              aria-selected={langue === l.id}
              onClick={() => {
                setLangue(l.id);
                setVueCode(true);
              }}
            >
              <span className={`code-pastille code-${l.id}`} aria-hidden="true" />
              {l.label}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button
          type="button"
          className="volet-action"
          aria-pressed={vueCode}
          aria-label={vueCode ? 'Masquer le code' : 'Afficher le code'}
          title={vueCode ? 'Masquer le code (l’aperçu prend toute la place)' : 'Afficher le code'}
          disabled={vueCode && !vueApercu}
          onClick={() => setVueCode((v) => !v)}
        >
          <Icon name="code" size={15} stroke={2} />
        </button>
        <button
          type="button"
          className="volet-action"
          aria-pressed={vueApercu}
          aria-label={vueApercu ? 'Masquer l’aperçu' : 'Afficher l’aperçu'}
          title={
            vueApercu ? 'Masquer l’aperçu (le code prend toute la place)' : 'Afficher l’aperçu'
          }
          disabled={vueApercu && !vueCode}
          onClick={() => setVueApercu((v) => !v)}
        >
          <Icon name="eye" size={15} stroke={1.9} />
        </button>
        <button
          type="button"
          className="volet-action"
          aria-label="Relancer l’aperçu"
          title="Relancer l’aperçu"
          onClick={() => setRecharge((n) => n + 1)}
        >
          <Icon name="refresh" size={14} stroke={2} />
        </button>
        <button
          type="button"
          className="volet-action"
          aria-label="Télécharger la page (HTML)"
          title="Télécharger la page (HTML)"
          onClick={telecharger}
        >
          <Icon name="down" size={15} stroke={2} />
        </button>
        <button
          type="button"
          className="volet-action"
          aria-label={plein ? 'Revenir à la discussion' : 'Plein écran'}
          title={plein ? 'Revenir à la discussion (Échap)' : 'Plein écran'}
          onClick={onPlein}
        >
          <Icon name={plein ? 'reduire' : 'agrandir'} size={15} stroke={2} />
        </button>
        <button
          type="button"
          className="volet-action"
          aria-label={agrandi ? 'Réduire le volet' : 'Agrandir le volet'}
          title={agrandi ? 'Réduire' : 'Agrandir'}
          onClick={onAgrandir}
        >
          <Icon name="panneau" size={15} stroke={1.8} />
        </button>
      </div>
      <div
        ref={corps}
        className={`code-corps${cotes ? ' code-cotes' : ''}`}
        style={{ '--code-part': vueCode && vueApercu ? part : 1 } as React.CSSProperties}
      >
        {vueCode && (
          <div className="code-editeur">
            <pre ref={numeros} className="code-numeros" aria-hidden="true">
              {lignes}
            </pre>
            <textarea
              ref={zone}
              className="code-zone"
              aria-label={`Code ${LANGUES.find((l) => l.id === langue)?.label}`}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              value={texte}
              onChange={(e) => ecrire(e.target.value)}
              onKeyDown={clavier}
              onScroll={(e) => {
                if (numeros.current) numeros.current.scrollTop = e.currentTarget.scrollTop;
              }}
            />
            {modifieParSix && (
              <span className="code-badge" role="status">
                <Icon name="sparkles" size={13} stroke={2} /> Modifié par Six
              </span>
            )}
          </div>
        )}
        {/* Séparateur interactif (ARIA) : glisser ou flèches pour donner plus de place au code ou à l'aperçu. */}
        {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
        {vueCode && vueApercu && (
          <div
            className="code-separateur"
            role="separator"
            aria-orientation={cotes ? 'vertical' : 'horizontal'}
            aria-label="Partage entre le code et l’aperçu (glisser, ou flèches)"
            aria-valuenow={Math.round(part * 100)}
            aria-valuemin={15}
            aria-valuemax={85}
            tabIndex={0}
            onPointerDown={glisse}
            onKeyDown={clavierSeparateur}
            onDoubleClick={() => {
              setPart(0.5);
              localStorage.setItem(CLE_PART, '0.5');
            }}
          />
        )}
        {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
        {vueApercu && (
          <div className="code-apercu-cadre">
            <div className="code-apercu-tete">
              <span className="code-direct" aria-hidden="true" />
              Aperçu en direct
            </div>
            <iframe
              key={recharge}
              className="code-apercu"
              title="Aperçu du code"
              sandbox="allow-scripts allow-modals"
              referrerPolicy="no-referrer"
              srcDoc={rendu}
            />
          </div>
        )}
      </div>
    </div>
  );
}
