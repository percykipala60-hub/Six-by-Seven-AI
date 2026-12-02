'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { nettoyer, pont } from './Terminal';

/**
 * Bloc de code d'une réponse de Six. « Copier » partout. Dans l'app de bureau, une commande d'une seule ligne
 * marquée powershell / bash / sh / cmd / shell a aussi « Lancer » : la personne clique, la commande part dans un
 * shell de l'ordinateur (apps/bureau/terminal.cjs) et sa sortie s'affiche sous le bloc, comme dans un terminal.
 * Seule la personne lance : rien ne part sans son clic.
 */

const SHELLS = /^(powershell|pwsh|ps1?|bash|sh|zsh|shell|console|cmd|bat)$/i;
const SORTIE_MAX = 20_000;

/** Invite affichée devant la commande : PowerShell sous Windows, $ ailleurs. */
function invite(cwd: string): string {
  return cwd.startsWith('/') ? `${cwd} $` : `PS ${cwd}>`;
}

/** Vrai pour une commande qu'on peut proposer de lancer (langage shell, une seule ligne). */
export function commandeLancable(langue: string, code: string): boolean {
  return SHELLS.test(langue.trim()) && code.trim() !== '' && !code.trim().includes('\n');
}

type Etat = { cwd: string; sortie: string; enCours: boolean } | null;

export function BlocCode({ langue, code }: { langue: string; code: string }) {
  // Code long : hauteur limitée, défilement, et une flèche pour aller à la fin tant qu'on n'y est pas.
  const zone = useRef<HTMLPreElement | null>(null);
  const [plusBas, setPlusBas] = useState(false);
  const mesurer = () => {
    const z = zone.current;
    if (z) setPlusBas(z.scrollHeight - z.scrollTop - z.clientHeight > 24);
  };
  useEffect(mesurer, [code]);
  const [copie, setCopie] = useState(false);
  const [lancement, setLancement] = useState<Etat>(null);
  const arret = useRef<(() => void) | null>(null);
  const lancable = commandeLancable(langue, code) && pont() !== null;

  useEffect(() => () => arret.current?.(), []);

  async function copier() {
    try {
      await navigator.clipboard.writeText(code);
      setCopie(true);
      setTimeout(() => setCopie(false), 1500);
    } catch {
      /* presse-papiers refusé : rien à faire */
    }
  }

  async function lancer() {
    const p = pont();
    if (!p || lancement?.enCours) return;
    arret.current?.();
    const commande = code.trim();
    let id: number | null = null;
    let prets = 0;
    let fini = false;
    // Le shell signale « prêt » une fois démarré (la commande part alors), puis une fois la commande finie.
    const stop = p.surEvenement((e) => {
      if (e.id !== id || fini) return;
      if (e.type === 'sortie' && prets >= 1) {
        setLancement(
          (l) => l && { ...l, sortie: (l.sortie + nettoyer(e.texte ?? '')).slice(-SORTIE_MAX) },
        );
      } else if (e.type === 'pret') {
        prets++;
        if (prets === 1) void p.piloter({ action: 'ecrire', id, commande });
        else terminer(e.cwd);
      } else if (e.type === 'fin') terminer();
    });
    function terminer(cwd?: string) {
      fini = true;
      setLancement((l) => l && { ...l, enCours: false, cwd: cwd ?? l.cwd });
      fermer();
    }
    function fermer() {
      stop();
      if (id !== null) void p?.piloter({ action: 'fermer', id });
      arret.current = null;
    }
    arret.current = fermer;
    setLancement({ cwd: '', sortie: '', enCours: true });
    const r = await p.piloter<{ id: number; cwd: string }>({ action: 'ouvrir' });
    if (!r.ok) {
      stop();
      setLancement({ cwd: '', sortie: r.erreur, enCours: false });
      return;
    }
    id = r.resultat.id;
    setLancement((l) => l && { ...l, cwd: r.resultat.cwd });
  }

  return (
    <div className="tm-bloc">
      <div className="tm-code-cadre">
        {/* En-tête : le langage à gauche, les actions à droite (comme un éditeur). */}
        <div className="tm-code-tete">
          <span className="tm-code-langue">{nomLangue(langue)}</span>
          <div className="tm-code-actions">
            {lancable && (
              <button
                type="button"
                className="tm-code-bouton"
                onClick={() => void lancer()}
                disabled={lancement?.enCours}
                aria-label="Lancer la commande"
                title="Lancer dans un terminal"
              >
                <Icon name="play" size={15} stroke={2} />
              </button>
            )}
            <button
              type="button"
              className="tm-code-bouton tm-code-arobase"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('six-ajouter-saisie', {
                    detail: `\n\`\`\`${langue}\n${code}\n\`\`\`\n`,
                  }),
                )
              }
              aria-label="Joindre ce code au message"
              title="Joindre ce code au message"
            >
              @
            </button>
            <button
              type="button"
              className="tm-code-bouton"
              onClick={() => void copier()}
              aria-label={copie ? 'Copié' : 'Copier'}
              title={copie ? 'Copié' : 'Copier'}
            >
              <Icon name={copie ? 'check' : 'copy'} size={15} stroke={2} />
            </button>
          </div>
        </div>
        <pre className="tm-code" ref={zone} onScroll={mesurer}>
          <code>{colorer(code)}</code>
        </pre>
        {plusBas && (
          <button
            type="button"
            className="tm-code-bas"
            aria-label="Aller à la fin du code"
            onClick={() =>
              zone.current?.scrollTo({ top: zone.current.scrollHeight, behavior: 'smooth' })
            }
          >
            <Icon name="down" size={15} stroke={2} />
          </button>
        )}
      </div>
      {lancement && (
        <div className="tm-sortie" aria-live="polite">
          <Icon name="terminal" size={15} stroke={2} />
          <pre>
            {lancement.cwd ? `PS ${lancement.cwd}> ${code.trim()}\n` : ''}
            {lancement.sortie}
            {lancement.enCours ? '…' : lancement.cwd ? invite(lancement.cwd) : ''}
          </pre>
        </div>
      )}
    </div>
  );
}

const LANGUES: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  ps1: 'powershell',
  md: 'markdown',
  yml: 'yaml',
  m: 'matlab',
  cs: 'c#',
  cpp: 'c++',
  '': 'texte',
};
function nomLangue(l: string): string {
  const t = l.trim().toLowerCase();
  return LANGUES[t] ?? t;
}

/** Mots-clés courants (MATLAB, Python, JavaScript, C, PowerShell…) : coloration légère, sans bibliothèque. */
const MOTS =
  /^(if|else|elseif|end|for|while|function|return|break|continue|switch|case|otherwise|try|catch|def|class|import|from|as|in|not|and|or|lambda|const|let|var|new|this|true|false|null|None|True|False|async|await|export|default|public|private|static|void|int|float|double|char|struct|include|using|namespace|echo|then|fi|do|done|param|foreach)$/;

/** Découpe une ligne de code en morceaux colorés : commentaires, chaînes, nombres, mots-clés, appels. */
function colorer(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  const motif =
    /(%[^\n]*|#[^\n]*|\/\/[^\n]*|--[^\n]*)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?(?:e-?\d+)?\b)|([A-Za-z_][\w]*)(?=\s*\()|([A-Za-z_][\w]*)/g;
  let fin = 0;
  let k = 0;
  for (const m of code.matchAll(motif)) {
    if (m.index > fin) out.push(code.slice(fin, m.index));
    const [t, commentaire, chaine, nombre, appel, mot] = m;
    const classe = commentaire
      ? 'c-com'
      : chaine
        ? 'c-chaine'
        : nombre
          ? 'c-nombre'
          : appel
            ? MOTS.test(appel)
              ? 'c-mot'
              : 'c-appel'
            : mot && MOTS.test(mot)
              ? 'c-mot'
              : '';
    out.push(
      classe ? (
        <span key={k++} className={classe}>
          {t}
        </span>
      ) : (
        t
      ),
    );
    fin = m.index + t.length;
  }
  if (fin < code.length) out.push(code.slice(fin));
  return out;
}
