import { AsyncLocalStorage } from 'node:async_hooks';
import { REGLAGES_DEFAUT, type ReglagesModele } from './reglages-modele';

/**
 * Côté serveur : les réglages de la demande en cours (gamme, effort, façon de faire), comme la spécialité du routeur.
 * Tout ce qui suit dans le traitement de la demande (chat, agent, IA locale) les lit ici.
 */
/** Réglages de la demande, plus « premium » : faux pour un compte gratuit (modèle léger partout). */
type ReglagesServeur = ReglagesModele & { premium?: boolean };
const stockage = new AsyncLocalStorage<ReglagesServeur>();

export function fixerReglagesModele(r: Partial<ReglagesServeur>): void {
  stockage.enterWith({
    ...REGLAGES_DEFAUT,
    ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)),
  });
}
export function reglagesCourants(): ReglagesServeur {
  return stockage.getStore() ?? REGLAGES_DEFAUT;
}

/** Pluton choisi : en ligne, il passe au modèle le plus puissant (classe Opus), pas au modèle de Vénus. */
export function estPluton(r: ReglagesModele = reglagesCourants()): boolean {
  return r.gamme === 'pluton';
}

const FACTEUR = { bas: 0.5, moyen: 1, eleve: 1.3, extra: 1.6, max: 2 } as const;

/** Longueur de réponse permise selon l'effort (Mercure reste court). */
export function jetonsSelonEffort(jetons: number, r: ReglagesModele = reglagesCourants()): number {
  const f = FACTEUR[r.effort] * (r.gamme === 'mercure' ? 0.75 : 1);
  return Math.max(64, Math.round(jetons * f));
}

/** IA locale : le modèle réfléchit (« think ») avec Pluton, ou à partir de l'effort Extra. */
export function reflexionLocale(r: ReglagesModele = reglagesCourants()): boolean {
  return r.gamme === 'pluton' || r.effort === 'extra' || r.effort === 'max';
}

/**
 * IA locale : Mercure et Pluton peuvent avoir leur propre modèle (IA_LOCALE_MODELE_MERCURE, _PLUTON) ; sinon, et
 * avec Vénus, chaque demande va à son spécialiste comme d'habitude.
 */
export function modeleLocalGamme(
  env: (n: string) => string | undefined,
  r: ReglagesModele = reglagesCourants(),
): string {
  return r.gamme === 'venus' ? '' : (env(`IA_LOCALE_MODELE_${r.gamme.toUpperCase()}`) ?? '');
}

/** Fournisseurs en ligne : Mercure prend le modèle léger. */
export function premiumSelonGamme(
  premium: boolean,
  r: ReglagesModele = reglagesCourants(),
): boolean {
  return premium && r.gamme !== 'mercure';
}

/** Outils retirés en mode Plan : Six lit et prépare, mais ne modifie ni ne lance rien. */
export const OUTILS_HORS_PLAN = [
  'ecrire_resultat',
  'modifier_document',
  'executer_commande',
  'ordinateur',
  'naviguer',
  'appliquer_sql',
  'modeliser_piece',
];

/** Ce que les consignes de Six disent de l'effort et de la façon de faire choisis. */
export function consignesReglages(r: ReglagesModele = reglagesCourants()): string {
  const l: string[] = [];
  if (r.gamme === 'mercure' || r.effort === 'bas')
    l.push('Effort demandé : bas. Va droit au but, réponse courte, sans détour.');
  if (r.effort === 'eleve') l.push('Effort demandé : élevé. Réponse soignée et complète.');
  if (r.effort === 'extra' || r.effort === 'max' || r.gamme === 'pluton')
    l.push(
      'Effort demandé : ' +
        (r.effort === 'max' ? 'maximal' : 'approfondi') +
        '. Réfléchis étape par étape, vérifie chaque résultat (calculs, sources, fichiers) avant de conclure.',
    );
  if (r.conduite === 'plan')
    l.push(
      'Mode Plan : ne modifie rien et ne lance rien. Lis ce qu’il faut, puis propose un plan numéroté, court et concret. Termine en disant que, pour l’appliquer, il suffit de choisir un autre mode (Automatique ou Accepter les modifications) et de dire « Vas-y ».',
    );
  if (r.conduite === 'manuel')
    l.push(
      'Mode Manuel : avant de créer ou modifier un fichier, dis en une phrase ce que tu vas faire et demande l’accord ; attends la réponse.',
    );
  if (r.conduite === 'modifications' || r.conduite === 'sans-restrictions')
    l.push('La personne accepte les modifications de fichiers : enchaîne sans redemander.');
  return l.length ? `\n\n${l.join('\n')}` : '';
}

export type EffortEnLigne = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/**
 * En ligne : profondeur de réflexion du modèle principal (paramètre « effort » de l'API).
 * Pluton réfléchit vraiment plus que Vénus ; l'effort choisi sous la barre de saisie module le tout.
 */
export function effortEnLigne(r: ReglagesModele = reglagesCourants()): EffortEnLigne {
  if (r.gamme === 'pluton')
    return r.effort === 'bas'
      ? 'medium'
      : r.effort === 'extra' || r.effort === 'max'
        ? 'xhigh'
        : 'high';
  return ({ bas: 'low', moyen: 'medium', eleve: 'high', extra: 'xhigh', max: 'max' } as const)[
    r.effort
  ];
}

/**
 * En ligne : la réflexion prend aussi des jetons ; Pluton en reçoit en plus de la réponse. Allégé (3 000 au lieu
 * de 6 000, effort « high » par défaut) : un message Pluton coûte environ 3 fois un message Vénus, pas 5.
 */
export function jetonsReflexionEnLigne(r: ReglagesModele = reglagesCourants()): number {
  return r.gamme === 'pluton' ? 3000 : 0;
}

/**
 * Haiku 5 : réflexion coupée (réponses courtes sans réponse vide, coût le plus bas). L'API ne l'accepte qu'avec un
 * effort « high » au plus : voir effortPour.
 */
export function sansReflexion(modele: string): boolean {
  return /claude-haiku-5/.test(modele);
}

/** Effort pour ce modèle : celui des réglages, plafonné à « high » quand la réflexion est coupée. */
export function effortPour(modele: string, r: ReglagesModele = reglagesCourants()): EffortEnLigne {
  const e = effortEnLigne(r);
  return sansReflexion(modele) && (e === 'xhigh' || e === 'max') ? 'high' : e;
}

/**
 * Modèle qui écrit une pièce (SolidWorks) : au moins Sonnet (13/12 : en Mercure, Haiku sans réflexion sortait une
 * manette en plaque de 5 mm) ; Pluton : Opus. (Le 04/12, toujours Opus : une pièce demandée en Mercure prenait à elle
 * seule une grande part de la session.)
 */
export function modeleCao(
  env: (n: string) => string | undefined,
  r: ReglagesServeur = reglagesCourants(),
): string {
  if (r.premium !== false && r.gamme === 'pluton')
    return env('CLAUDE_MODEL_CAO') || env('CLAUDE_MODEL_PLUTON') || 'claude-opus-5-5';
  return env('CLAUDE_MODEL_CAO_VENUS') || env('CLAUDE_MODEL_REDACTION') || 'claude-sonnet-5-5';
}

/** Effort pour écrire une pièce : celui des réglages, mais jamais moins que « medium » (une pièce se raisonne). */
export function effortCao(modele: string, r: ReglagesModele = reglagesCourants()): EffortEnLigne {
  const e = effortPour(modele, r);
  return e === 'low' ? 'medium' : e;
}

/** Modèles en ligne qui acceptent le paramètre « effort » (les plus anciens le refusent). */
export function accepteEffort(modele: string): boolean {
  return /claude-(opus|sonnet|haiku)-5|claude-fable|claude-mythos/.test(modele);
}
