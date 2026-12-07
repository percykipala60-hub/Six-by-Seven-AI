'use client';

import { espaceSurOrdinateur, urlEspace } from './recuperer';
import { entetesCompte } from './premium-client';
import { lireReglagesModele } from './reglages-modele';

/**
 * Outil « ordinateur » côté page : l'agent de Six (sur le serveur) demande une action ; l'app de bureau l'exécute
 * (elle demande l'accord de la personne pour chaque application et applique ses interdits) ; le résultat repart vers
 * l'agent par POST /api/chat/ordinateur. Hors de l'app de bureau, l'outil n'est jamais proposé.
 */
type PontOrdinateur = {
  piloter: (
    commande: Record<string, unknown>,
  ) => Promise<{ ok: true; resultat: unknown } | { ok: false; erreur: string }>;
};

export function pontOrdinateur(): PontOrdinateur | null {
  if (typeof window === 'undefined') return null;
  const p = (window as unknown as { sixBureau?: { ordinateur?: PontOrdinateur } }).sixBureau
    ?.ordinateur;
  return p?.piloter ? p : null;
}

/** Les captures d'écran ne repartent pas vers l'agent en entier : seulement leur présence (le texte suffit). */
function texteDuResultat(r: unknown): string {
  if (r && typeof r === 'object' && 'image' in r) {
    const { image, ...reste } = r as { image?: string };
    return JSON.stringify({
      ...reste,
      capture: image ? 'prise (image gardée sur l’ordinateur)' : 'absente',
    });
  }
  return JSON.stringify(r);
}

type PontNavigateurAgent = {
  agent?: (
    geste: Record<string, unknown>,
  ) => Promise<{ ok: true; resultat: unknown } | { ok: false; erreur: string }>;
};

/** Navigateur de l'app de bureau piloté par Six en ligne (lib/agent/navigateur-bureau.ts). */
async function agirNavigateur(args: Record<string, unknown>): Promise<string> {
  const nav = (window as unknown as { sixBureau?: { navigateur?: PontNavigateurAgent } }).sixBureau
    ?.navigateur;
  if (!nav?.agent) return 'Action non accomplie : mettez à jour l’app de bureau de Six.';
  // Le volet du navigateur s'ouvre à la réponse (événement « navigateur » du flux, voir SevenChat).
  const r = await nav.agent(args);
  return r.ok ? JSON.stringify(r.resultat) : `Action non accomplie : ${r.erreur}`;
}

export async function executerOrdinateur(id: string, args: unknown): Promise<void> {
  const pont = pontOrdinateur();
  let resultat: string;
  if (
    args &&
    typeof args === 'object' &&
    (args as { action?: unknown }).action === 'navigateur-agent'
  )
    resultat = await agirNavigateur(args as Record<string, unknown>).catch(
      (e: unknown) => `Action non accomplie : ${e instanceof Error ? e.message : 'échec'}`,
    );
  else if (!pont)
    resultat = 'Contrôle de l’ordinateur indisponible ici (seulement dans l’app de bureau).';
  else if (!args || typeof args !== 'object') resultat = 'Demande illisible.';
  else {
    try {
      // Commandes : la façon de faire choisie (Manuel, Sans restrictions…) règle les accords de l'app de bureau.
      const a = args as Record<string, unknown>;
      const r = await pont.piloter({ ...a, conduite: lireReglagesModele().conduite });
      resultat = r.ok ? texteDuResultat(r.resultat) : `Action non accomplie : ${r.erreur}`;
    } catch (e) {
      resultat = `Action non accomplie : ${e instanceof Error ? e.message : 'échec'}`;
    }
  }
  try {
    await fetch('/api/chat/ordinateur', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify({ id, resultat: resultat.slice(0, 60_000) }),
    });
  } catch {
    /* hors ligne : l'agent conclura après son délai d'attente */
  }
}

/**
 * Six en ligne travaille dans un dossier de l'ordinateur : l'app de bureau lit, liste et enregistre les fichiers
 * pour lui (six-espace://, voir lib/agent/pont-espace.ts). Le résultat repart vers l'agent qui attend.
 */
export async function executerEspace(id: string, args: unknown, dossier: string): Promise<void> {
  const a = (args ?? {}) as { action?: string; chemin?: string; base64?: string };
  const base = urlEspace();
  const d = dossier ? `d=${encodeURIComponent(dossier)}` : '';
  let resultat: string;
  try {
    if (!espaceSurOrdinateur()) resultat = 'Espace local indisponible ici.';
    else if (a.action === 'lister') {
      const r = await fetch(`${base}?${d}`, { cache: 'no-store' });
      const j = (await r.json()) as { fichiers?: unknown[] };
      resultat = JSON.stringify(j.fichiers ?? []);
    } else if (a.action === 'lire' && a.chemin) {
      const r = await fetch(`${base}?${d}&f=${encodeURIComponent(a.chemin)}`, {
        cache: 'no-store',
      });
      if (!r.ok) resultat = 'introuvable';
      else {
        const octets = new Uint8Array(await r.arrayBuffer());
        let binaire = '';
        for (let i = 0; i < octets.length; i += 0x8000)
          binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
        resultat = 'base64:' + btoa(binaire);
      }
    } else if (a.action === 'ecrire' && a.chemin && a.base64) {
      const r = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'ecrire-fichier',
          dossier,
          chemin: a.chemin,
          base64: a.base64,
        }),
      });
      resultat = r.ok ? 'ok' : 'échec';
      if (r.ok) window.dispatchEvent(new Event('six-espace-maj'));
    } else resultat = 'Demande illisible.';
  } catch {
    resultat = 'échec';
  }
  try {
    await fetch('/api/chat/ordinateur', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify({ id, resultat }),
    });
  } catch {
    /* hors ligne : l'agent conclura après son délai d'attente */
  }
}
