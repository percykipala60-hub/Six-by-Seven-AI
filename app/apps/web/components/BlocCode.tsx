'use client';

import { useEffect, useRef, useState } from 'react';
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
        <pre className="tm-code">
          <code>{code}</code>
        </pre>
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
            className="tm-code-bouton"
            onClick={() => void copier()}
            aria-label={copie ? 'Copié' : 'Copier'}
            title={copie ? 'Copié' : 'Copier'}
          >
            <Icon name={copie ? 'check' : 'copy'} size={15} stroke={2} />
          </button>
        </div>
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
