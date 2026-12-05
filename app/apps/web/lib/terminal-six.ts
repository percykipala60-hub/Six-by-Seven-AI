/**
 * Commandes lancées par Six (outil « executer_commande », exécutées par l'app de bureau) : gardées ici pour l'onglet
 * « Six » du terminal interne, en lecture seule. Chaque commande arrive en trois temps (début, sortie au fil de l'eau,
 * fin avec son code). La page s'abonne une seule fois ; le terminal peut s'ouvrir après coup, l'historique est là.
 */

export type EvenementSix =
  | {
      id: number;
      type: 'debut';
      commande: string;
      langage: 'powershell' | 'python' | 'six';
      dossier: string;
    }
  | { id: number; type: 'sortie'; texte: string; erreur?: boolean }
  | { id: number; type: 'fin'; code: number | null; duree_ms: number };

export type CommandeSix = {
  id: number;
  commande: string;
  /** « six » : une action de Six dans l'environnement (lire, enregistrer, chercher…), écrite comme une commande. */
  langage: 'powershell' | 'python' | 'six';
  dossier: string;
  sortie: string;
  fin?: { code: number | null; duree_ms: number };
};

type Pont = { surSix?: (rappel: (e: EvenementSix) => void) => () => void };

const MAX_COMMANDES = 60;
const SORTIE_MAX = 60_000;
/** Événement de la page quand Six lance une commande : le volet du terminal s'ouvre. */
export const EVT_COMMANDE_SIX = 'six-terminal-six';

let commandes: CommandeSix[] = [];
const abonnes = new Set<() => void>();
let branche = false;

function pont(): Pont | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { sixBureau?: { terminal?: Pont } }).sixBureau?.terminal ?? null;
}

/** Applique un événement (exporté pour les tests). */
export function appliquer(liste: CommandeSix[], e: EvenementSix): CommandeSix[] {
  if (e.type === 'debut')
    return [
      ...liste,
      { id: e.id, commande: e.commande, langage: e.langage, dossier: e.dossier, sortie: '' },
    ].slice(-MAX_COMMANDES);
  return liste.map((c) => {
    if (c.id !== e.id) return c;
    if (e.type === 'sortie') return { ...c, sortie: (c.sortie + e.texte).slice(-SORTIE_MAX) };
    return { ...c, fin: { code: e.code, duree_ms: e.duree_ms } };
  });
}

/** Abonnement unique aux commandes de Six (app de bureau seulement). */
export function brancherTerminalSix(): void {
  if (branche) return;
  const p = pont();
  if (!p?.surSix) return;
  branche = true;
  p.surSix((e) => {
    commandes = appliquer(commandes, e);
    for (const f of abonnes) f();
    if (e.type === 'debut') window.dispatchEvent(new Event(EVT_COMMANDE_SIX));
  });
}

let numeroAction = 0;
const RESUME_LIGNES = 8;
const RESUME_MAX = 900;

/** Nom de l'outil et ses paramètres, lus dans le code de l'action (« lire_fichier({ … }) »). */
function outilDe(code: string): { nom: string; args: Record<string, unknown> } | null {
  const m = /^([a-z_]+)\(([\s\S]*)\)$/.exec(code.trim());
  if (!m) return null;
  try {
    return { nom: m[1], args: m[2].trim() ? (JSON.parse(m[2]) as Record<string, unknown>) : {} };
  } catch {
    return { nom: m[1], args: {} };
  }
}

const q = (v: unknown) => (typeof v === 'string' && v ? `"${v.slice(0, 160)}"` : '');

/** L'action de Six écrite comme une ligne de terminal (« lire "plan.docx" », « enregistrer "resultats/r.md" »). */
export function ligneAction(code: string): string | null {
  const o = outilDe(code);
  if (!o) return null;
  const a = o.args;
  switch (o.nom) {
    case 'lister_espace':
      return 'lister .';
    case 'lister_dossier':
      return `lister ${q(a.chemin)}`;
    case 'lire_fichier':
      return `lire ${q(a.chemin)}`;
    case 'ecrire_resultat':
      return `enregistrer ${q([a.dossier, a.nom].filter(Boolean).join('/'))}`;
    case 'modifier_document':
      return `modifier ${q(a.chemin)}`;
    case 'chercher_mes_documents':
      return `chercher-documents ${q(a.requete)}`;
    case 'chercher_web':
      return `chercher-web ${q(a.requete)}`;
    case 'chercher_sources':
      return `chercher-sources ${q(a.requete)}`;
    case 'lire_page':
      return `lire-page ${typeof a.url === 'string' ? a.url : ''}`;
    case 'modeliser_piece':
      return `solidworks ${q(a.demande)}`;
    case 'naviguer':
      return `navigateur ${[a.action, a.url, a.element, a.texte].filter(Boolean).join(' ')}`;
    case 'ordinateur':
      return `ordinateur ${[a.action, a.app, a.element, a.texte].filter(Boolean).join(' ')}`;
    case 'appliquer_sql':
      return `supabase-sql ${q(a.but)}`;
    case 'executer_commande':
    case 'planifier':
    case 'tache_faite':
      return null; // les commandes arrivent déjà en direct de l'app de bureau ; le plan n'est pas une action
    default:
      return `${o.nom} ${Object.values(a)
        .filter((v) => typeof v === 'string')
        .map((v) => q(v))
        .join(' ')}`.trim();
  }
}

/** Ajoute une action de Six (déjà faite) à l'onglet « Six » : sa ligne, un résumé du résultat, réussite ou échec. */
export function ajouterActionSix(
  ligne: string,
  dossier: string,
  resultat: string,
  echec: boolean,
): void {
  const lignes = resultat.replace(/\r\n/g, '\n').split('\n');
  let resume = lignes.slice(0, RESUME_LIGNES).join('\n');
  if (resume.length > RESUME_MAX) resume = resume.slice(0, RESUME_MAX) + '…';
  if (lignes.length > RESUME_LIGNES)
    resume += `\n… (${lignes.length - RESUME_LIGNES} lignes de plus)`;
  const id = --numeroAction; // négatif : jamais confondu avec les commandes de l'app de bureau
  commandes = appliquer(commandes, { id, type: 'debut', commande: ligne, langage: 'six', dossier });
  commandes = appliquer(commandes, { id, type: 'sortie', texte: resume });
  commandes = appliquer(commandes, { id, type: 'fin', code: echec ? 1 : 0, duree_ms: 0 });
  for (const f of abonnes) f();
}

export function lireCommandesSix(): CommandeSix[] {
  return commandes;
}

export function ecouterCommandesSix(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

export function effacerCommandesSix(): void {
  commandes = [];
  for (const f of abonnes) f();
}

/** Texte de l'onglet « Six » : invite, commande, sortie, puis le code de fin et la durée. */
export function texteCommandesSix(liste: CommandeSix[]): string {
  return liste
    .map((c) => {
      const tete =
        c.langage === 'python'
          ? `Six (Python) ${c.dossier}>`
          : c.langage === 'six'
            ? `Six ${c.dossier}>`
            : `Six PS ${c.dossier}>`;
      const corps = c.langage === 'python' ? `\n${c.commande}` : ` ${c.commande}`;
      const fin = !c.fin
        ? '[en cours…]'
        : c.langage === 'six'
          ? c.fin.code === 0
            ? '[fait]'
            : '[échec]'
          : `[${c.fin.code === 0 ? 'terminé' : c.fin.code === null ? 'interrompu' : `code ${c.fin.code}`} · ${(c.fin.duree_ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s]`;
      return `${tete}${corps}\n${c.sortie.replace(/\r\n/g, '\n').replace(/\n?$/, '\n')}${fin}\n`;
    })
    .join('\n');
}
