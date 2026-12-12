/**
 * Actions de Six, dans un format commun : l'agent les émet pendant le travail, Six les affiche en lignes
 * compactes et repliables (« 3 fichiers lus », « Modifié rapport.docx +12 −3 », « 2 recherches (1 échec) »),
 * et le remote les enverra telles quelles au téléphone.
 */
export type GenreAction =
  'lecture' | 'modification' | 'recherche' | 'ordinateur' | 'commande' | 'autre' | 'note';

export type ActionAgent = {
  genre: GenreAction;
  /** Phrase lisible (« Six lit « plan.docx » »). */
  texte: string;
  /** Fichier touché, pour une modification. */
  fichier?: string;
  ajout?: number;
  retrait?: number;
  /** Fichier créé (et non modifié). */
  cree?: boolean;
  echec?: boolean;
  /** Le code réellement lancé : l'appel d'outil et ses paramètres (comme une commande dans un terminal). */
  code?: string;
  /** Ce que l'outil a renvoyé (début seulement). */
  sortie?: string;
  /** Vignette (data URL JPEG) de l'écran que Six a regardé après ce geste (outil « ordinateur »). */
  apercu?: string;
};

const CODE_MAX = 2000;
const SORTIE_MAX = 1500;

/** L'appel tel qu'il est exécuté : « outil(paramètres) », paramètres en JSON lisible, longues valeurs coupées. */
export function codeDe(nom: string, args: Record<string, unknown>): string {
  const court = Object.fromEntries(
    Object.entries(args).map(([k, v]) => [
      k,
      typeof v === 'string' && v.length > 600 ? v.slice(0, 600) + `… (${v.length} caractères)` : v,
    ]),
  );
  const texte = `${nom}(${JSON.stringify(court, null, 2)})`;
  return texte.length > CODE_MAX ? texte.slice(0, CODE_MAX) + '…' : texte;
}

const GENRES: Record<string, GenreAction> = {
  lire_fichier: 'lecture',
  lister_espace: 'lecture',
  lister_dossier: 'lecture',
  chercher_mes_documents: 'lecture',
  ecrire_resultat: 'modification',
  modifier_document: 'modification',
  chercher_sources: 'recherche',
  chercher_web: 'recherche',
  lire_page: 'recherche',
  naviguer: 'recherche',
  chercher_lieu_rdc: 'recherche',
  lieux_proches_rdc: 'recherche',
  ordinateur: 'ordinateur',
  executer_commande: 'commande',
  modeliser_piece: 'commande',
  appliquer_sql: 'commande',
};

const ECHEC =
  /^(erreur|échec|impossible|refus|introuvable|fichier introuvable|outil indisponible|délai|pas de réponse)/i;

const lignes = (v: unknown) =>
  typeof v === 'string' && v.trim() ? v.replace(/\r\n/g, '\n').trimEnd().split('\n').length : 0;

export function actionDe(
  nom: string,
  args: Record<string, unknown>,
  texte: string,
  resultat: string,
): ActionAgent {
  const genre = GENRES[nom] ?? 'autre';
  // Une commande se montre telle qu'elle a été lancée, comme dans un terminal.
  const code =
    nom === 'executer_commande' && typeof args.commande === 'string'
      ? args.commande.slice(0, CODE_MAX)
      : nom === 'appliquer_sql' && typeof args.sql === 'string'
        ? args.sql.slice(0, CODE_MAX)
        : codeDe(nom, args);
  const action: ActionAgent = { genre, texte, code };
  const sortie = resultat.trim();
  if (sortie)
    action.sortie = sortie.length > SORTIE_MAX ? sortie.slice(0, SORTIE_MAX) + '…' : sortie;
  if (ECHEC.test(resultat.trim())) action.echec = true;
  // Commande : échec si le code de sortie n'est pas 0 (ou si elle n'a pas pu se lancer).
  if (genre === 'commande' && /"code":\s*(null|[1-9]|-)/.test(resultat)) action.echec = true;
  if (genre === 'modification') {
    const fichier = args.nom ?? args.chemin;
    if (typeof fichier === 'string') action.fichier = fichier.split(/[\\/]/).pop();
    if (nom === 'ecrire_resultat') action.cree = true;
    const nouveau = lignes(args.contenu ?? args.texte ?? args.nouveau);
    const ancien = lignes(args.ancien);
    if (nouveau) action.ajout = nouveau;
    if (ancien) action.retrait = ancien;
  }
  return action;
}

export type GroupeActions = { resume: string; actions: ActionAgent[]; echecs: number };

const NOMS: Record<Exclude<GenreAction, 'modification'>, [string, string]> = {
  note: ['note', 'notes'],
  lecture: ['lecture', 'lectures'],
  recherche: ['recherche', 'recherches'],
  ordinateur: ["action sur l'ordinateur", "actions sur l'ordinateur"],
  commande: ['commande', 'commandes'],
  autre: ['étape', 'étapes'],
};

/** Regroupe les actions qui se suivent et vont ensemble ; chaque modification de fichier reste seule. */
export function grouperActions(actions: ActionAgent[]): GroupeActions[] {
  const groupes: GroupeActions[] = [];
  for (const a of actions) {
    const dernier = groupes.at(-1);
    if (a.genre !== 'modification' && dernier && dernier.actions[0].genre === a.genre)
      dernier.actions.push(a);
    else groupes.push({ resume: '', actions: [a], echecs: 0 });
  }
  for (const g of groupes) {
    g.echecs = g.actions.filter((a) => a.echec).length;
    const a = g.actions[0];
    if (a.genre === 'modification') {
      const chiffres = [a.ajout ? `+${a.ajout}` : '', a.retrait ? `−${a.retrait}` : '']
        .filter(Boolean)
        .join(' ');
      g.resume = `Modifié ${a.fichier ?? 'un fichier'}${chiffres ? ' ' + chiffres : ''}`;
    } else {
      const [un, plusieurs] = NOMS[a.genre];
      g.resume = g.actions.length === 1 ? a.texte : `${g.actions.length} ${plusieurs}`;
      if (g.actions.length === 1 && !a.texte) g.resume = `1 ${un}`;
    }
    if (g.echecs) g.resume += ` (${g.echecs} échec${g.echecs > 1 ? 's' : ''})`;
  }
  return groupes;
}

/** Une phrase de Six pendant le travail (« Je lis le plan pour repérer les sections manquantes. »). */
export function noteDe(texte: string): ActionAgent | null {
  const t = texte
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/[^\S\n]+\n/g, '\n')
    .trim();
  if (!t) return null;
  return { genre: 'note', texte: t.length > 700 ? t.slice(0, 700) + '…' : t };
}

/**
 * Un tour de travail affiché : les phrases de Six (« note ») entre des lignes de résumé repliables
 * (« Exécuté 5 commandes, créé 1 fichier, modifié 1 fichier +126 −5 ⌄ »), dans l'ordre où tout s'est passé.
 */
export type BlocTour =
  | { type: 'note'; texte: string }
  | {
      type: 'actions';
      resume: string;
      actions: ActionAgent[];
      echecs: number;
      /** Lignes ajoutées et retirées par les modifications du bloc. */
      ajout: number;
      retrait: number;
    };

const entreGuillemets = (t: string) => /«\s*([^»]+?)\s*»/.exec(t)?.[1];

const fichiers = (n: number) => `${n} fichier${n > 1 ? 's' : ''}`;

function verbe(genre: Exclude<GenreAction, 'note'>, liste: ActionAgent[]): string {
  const n = liste.length;
  switch (genre) {
    case 'modification': {
      const crees = liste.filter((a) => a.cree);
      const modifies = liste.filter((a) => !a.cree);
      const nom = (l: ActionAgent[]) =>
        l.length === 1 && l[0].fichier ? l[0].fichier : fichiers(l.length);
      return [
        crees.length ? `créé ${nom(crees)}` : '',
        modifies.length ? `modifié ${nom(modifies)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    }
    case 'lecture': {
      const nom = n === 1 ? entreGuillemets(liste[0].texte) : undefined;
      if (nom) return `lu ${nom.split(/[\\/]/).pop()}`;
      // Lister l'espace ou un dossier n'est pas « lire un fichier ».
      if (liste.every((a) => /espace|dossier|liste|parcour/i.test(a.texte)))
        return n === 1 ? 'parcouru les fichiers' : `parcouru ${n} dossiers`;
      return `lu ${fichiers(n)}`;
    }
    case 'recherche':
      return n === 1 ? 'fait 1 recherche' : `fait ${n} recherches`;
    case 'commande':
      return n === 1 ? 'exécuté 1 commande' : `exécuté ${n} commandes`;
    case 'ordinateur':
      return n === 1 ? "agi sur l'ordinateur" : `fait ${n} actions sur l'ordinateur`;
    default:
      return `${n} étape${n > 1 ? 's' : ''}`;
  }
}

/** Résumé d'une suite d'actions (sans note) : « Exécuté 5 commandes, créé 1 fichier, modifié TexteMis.tsx ». */
export function resumeActions(actions: ActionAgent[]): string {
  const ordre: Exclude<GenreAction, 'note'>[] = [];
  const par = new Map<string, ActionAgent[]>();
  for (const a of actions) {
    if (a.genre === 'note') continue;
    const liste = par.get(a.genre);
    if (liste) liste.push(a);
    else {
      par.set(a.genre, [a]);
      ordre.push(a.genre);
    }
  }
  const t = ordre.map((g) => verbe(g, par.get(g) ?? [])).join(', ');
  const echecs = actions.filter((a) => a.echec).length;
  const phrase = t ? t[0].toUpperCase() + t.slice(1) : '';
  return echecs ? `${phrase} · ${echecs} échec${echecs > 1 ? 's' : ''}` : phrase;
}

export function blocsTour(actions: ActionAgent[]): BlocTour[] {
  const blocs: BlocTour[] = [];
  for (const a of actions) {
    if (a.genre === 'note') {
      blocs.push({ type: 'note', texte: a.texte });
      continue;
    }
    const dernier = blocs.at(-1);
    if (dernier?.type === 'actions') dernier.actions.push(a);
    else blocs.push({ type: 'actions', resume: '', actions: [a], echecs: 0, ajout: 0, retrait: 0 });
  }
  for (const b of blocs)
    if (b.type === 'actions') {
      b.echecs = b.actions.filter((a) => a.echec).length;
      b.resume = resumeActions(b.actions);
      b.ajout = b.actions.reduce((t, a) => t + (a.ajout ?? 0), 0);
      b.retrait = b.actions.reduce((t, a) => t + (a.retrait ?? 0), 0);
    }
  return blocs;
}
