/**
 * Règles du routeur de Six (sans dépendance serveur) : utilisables aussi dans la page.
 * Voir lib/routeur.ts pour le choix du modèle.
 *
 * Les rôles (plan du 29/11) :
 * - conversation : l'expression, parler à la personne ;
 * - rapport : rapports, mémoires, plans (fond et forme) ;
 * - arriere_plan : tout logiciel qui se pilote par code (SolidWorks par API, fichiers, dossiers, scripts) ;
 * - ordinateur : le premier plan, souris et clavier dans une application à l'écran ;
 * - calcul : les calculs (faits par code, pas de tête) ;
 * - web : navigation et recherche en ligne ;
 * - culture : questions de connaissance générale.
 */
import { demandeNavigateurInterne } from './agent/demande-navigation';
import { demandeApplication, demandeSouris } from './agent/langage-oral';
import { styleSiteDemande } from './styles-site';

export type Specialite =
  | 'conversation'
  | 'rapport'
  | 'arriere_plan'
  | 'ordinateur'
  | 'calcul'
  | 'web'
  | 'culture'
  | 'recherche';

export const SPECIALITES: Specialite[] = [
  'conversation',
  'rapport',
  'arriere_plan',
  'ordinateur',
  'calcul',
  'web',
  'culture',
  // Le chercheur : vers lui que le chef se tourne quand aucun autre ne sait faire la tâche (il s'informe, il retient).
  'recherche',
];

const B = '(?<![\\wÀ-ÿ])';
const F = '(?![\\wÀ-ÿ])';

// Travail par code, sans toucher à l'écran : modélisation, fichiers et dossiers, scripts, automatisation.
const ARRIERE_PLAN = new RegExp(
  `${B}(mod[ée]lise[rz]?|pi[eè]ce (3d|m[ée]canique)|esquisse|extrusion|macro|script|automatise[rz]?|cubes?|cudes?|pav[ée]s?|parall[ée]l[ée]pip[eè]des?|sph[eè]res?|boules?|c[oô]nes?|r[ée]volution|demi[- ]?cercles?|bossage|poulies?|` +
    `en arri[eè]re-plan|par code|renomme[rz]?|d[ée]place[rz]? (le|la|les|ce|ces|mes|un|une) (fichier|dossier|document)s?|` +
    `cr[ée]e[rz]? (un|le|les|des) dossiers?|range[rz]? (mes|les) (fichiers|documents|dossiers))${F}`,
  'i',
);
const ORDINATEUR =
  /(?<![\wÀ-ÿ])(ouvre|ouvrir|lance|lancer|clique|cliquer|tape|taper|ferme|fermer|va sur|vas sur|aller sur)\s+(le |la |l'|l’|les |sur )?(word|excel|powerpoint|solidworks|ltspice|bloc-notes|notepad|paint|explorateur|application|appli|logiciel|fenêtre|dossier|fichier)|(?<![\wÀ-ÿ])(sur (mon|l'|l’)\s*(ordinateur|pc)|contrôle de l'ordinateur|à l'écran|à l’écran|dans (word|excel|powerpoint|solidworks))(?![\wÀ-ÿ])/i;
const WEB =
  /(?<![\wÀ-ÿ])(navigue|naviguer|site web|sur internet|sur le web|page web|https?:\/\/|www\.|google|youtube|wikip[ée]dia|cherche en ligne|recherche en ligne)(?![\wÀ-ÿ])/i;
const RAPPORT =
  /(?<![\wÀ-ÿ])(rapport|m[ée]moire|tfc|th[eè]se|synth[eè]se|plan d[eu]|r[ée]dige|r[ée]diger|dissertation|expos[ée]|pr[ée]sentation|diaporama|powerpoint|cahier des charges|compte rendu|compte-rendu|article)(?![\wÀ-ÿ])/i;
const CALCUL = new RegExp(
  `${B}(calcule[rz]?|calcul|combien (font|fait|vaut)|r[ée]sous|r[ée]soudre|[ée]quations?|d[ée]riv[ée]e|int[ée]grale|` +
    `pourcentage|moyenne de|pgcd|ppcm|racine carr[ée]e|convertis|conversion|int[ée]r[eê]ts? compos[ée]s)${F}` +
    `|\\d\\s*[-+*×÷/^]\\s*\\d`,
  'i',
);
const CULTURE =
  /^(qui|quand|o[uù]|pourquoi|comment|combien|quel(le)?s?|qu'est-ce|qu’est-ce|c'est quoi|c’est quoi|explique|d[ée]finis|d[ée]finition|raconte|histoire de|parle-moi de)(?![\wÀ-ÿ])/i;

// Créer quelque chose DANS un logiciel de CAO (« va sur SolidWorks et fais-moi… ») : construit par code, en
// arrière-plan, plutôt qu'en cliquant (le premier plan reste pour « clique », « tape »… dans ces logiciels).
const LOGICIEL_CAO =
  /(?<![\wÀ-ÿ])(solid ?works?|solides?|solid|sw|cao|catia|inventor|fusion 360|freecad)(?![\wÀ-ÿ])/i;
const CREER =
  /(?<![\wÀ-ÿ])(fais|fait|faire|cr[ée]e[rz]?|dessine[rz]?|mod[ée]lise[rz]?|construi[st]|construire|g[ée]n[èe]re[rz]?|con[çc]ois|concevoir)(?![\wÀ-ÿ])/i;
const PREMIER_PLAN =
  /(?<![\wÀ-ÿ])(au premier plan|en avant[- ]plan|à l['’]écran|montre[- ]moi|sous mes yeux|que je (te )?voie)(?![\wÀ-ÿ])/i;
const GESTE_ECRAN =
  /(?<![\wÀ-ÿ])(clique[rz]?|tape[rz]?|appuie|survole|glisse|fais d[ée]filer)(?![\wÀ-ÿ])/i;

/** Créer une pièce dans un logiciel de CAO (SolidWorks…) : construite par code par l'agent en ligne. */
export function demandeCao(question: string): boolean {
  return LOGICIEL_CAO.test(question) && CREER.test(question) && !GESTE_ECRAN.test(question);
}

/** Le chef (règles) : quelle spécialité pour cette demande ? */
export function classer(question: string): Specialite {
  const q = question.trim();
  if (styleSiteDemande(q)) return 'web';
  // « Touche la souris », « prends la main », « fais-le toi-même devant moi » : le premier plan, demandé explicitement.
  if (demandeSouris(q)) return 'ordinateur';
  if (LOGICIEL_CAO.test(q) && CREER.test(q) && !GESTE_ECRAN.test(q)) return 'arriere_plan';
  if (ARRIERE_PLAN.test(q)) return 'arriere_plan';
  // Réflexe n° 1 : une action se fait en arrière-plan (par code). Le premier plan (souris, clavier à l'écran) est
  // pour un geste à l'écran demandé (« clique », « tape »…) ou le premier plan demandé explicitement.
  if (ORDINATEUR.test(q) || demandeApplication(q))
    return GESTE_ECRAN.test(q) || PREMIER_PLAN.test(q) ? 'ordinateur' : 'arriere_plan';
  if (RAPPORT.test(q)) return 'rapport';
  // « Entre sur GitHub et va dans les paramètres », « c'est quoi ce bouton ? » : le navigateur interne (web).
  if (WEB.test(q) || demandeNavigateurInterne(q)) return 'web';
  if (CALCUL.test(q)) return 'calcul';
  if (CULTURE.test(q) && q.length > 12) return 'culture';
  return 'conversation';
}

/** Chercher, se renseigner, vérifier, citer des sources : demandé en toutes lettres. */
const RECHERCHE_DEMANDEE =
  /(?<![\wÀ-ÿ])(cherche[rz]?|recherche[rz]?|renseigne[- ]toi|informe[- ]toi|trouve[- ]moi|fais une recherche|v[ée]rifie (?:sur|en ligne|sur internet)|sources?|r[ée]f[ée]rences?|sur internet|sur le web|en ligne|google|wikip[ée]dia|recherche approfondie|recherche pouss[ée]e)(?![\wÀ-ÿ])/i;
/** Ce qui change avec le temps : un modèle seul répondrait de mémoire, souvent périmée. */
const INFO_RECENTE =
  /(?<![\wÀ-ÿ])(actualit[ée]s?|nouvelles|derni[eè]re?s? (?:nouvelles|infos?|informations|version|mise à jour|sortie|r[ée]sultats?)|r[ée]cent(?:e|es|s)?|r[ée]cemment|aujourd['’]hui|hier|cette semaine|ce mois-ci|cette ann[ée]e|en ce moment|actuellement|actuel(?:le)?|20(?:2[4-9]|3\d)|m[ée]t[ée]o|cours (?:du|de l['’]|de la|des)|bourse|taux de change|prix|tarifs?|co[uû]te|combien co[uû]te|score|r[ée]sultats? (?:du|des|de l['’]) (?:match|[ée]lection|bac)|[ée]lections?|qui a gagn[ée]|date de sortie|sorti(?:e)? quand|horaires?|ouvert le|meilleur(?:e|s|es)? [\wÀ-ÿ]+ (?:de |en |pour )?20\d\d|comparatif|compar(?:e|er|aison) (?:les|des|entre)|avis (?:sur|clients?)|versus|\bvs\.?)(?![\wÀ-ÿ])/i;
/** Créer un site ou une page (style de site) : ce n'est pas une recherche. */
const CREER_SITE =
  /(?<![\wÀ-ÿ])(cr[ée]e|fais|fait|construis|g[ée]n[èe]re|code)[- ](?:moi )?(?:un|une|le|la|mon|ma) (?:site|page|landing)/i;

/**
 * La réponse demande de s'informer sur internet (recherche demandée, information récente ou qui change, sources à
 * citer) : Six cherche et lit des pages avant de répondre, et cite ses sources, sur toutes les versions de l'app.
 */
export function demandeRecherche(question: string): boolean {
  const q = question.trim();
  if (q.length < 6 || CREER_SITE.test(q)) return false;
  return RECHERCHE_DEMANDEE.test(q) || INFO_RECENTE.test(q);
}

/** Rapport demandé sans format : un document Word, envoyé dans la discussion. « Va sur Word… » = l'ordinateur. */
export function formatsParDefaut(
  question: string,
  demandes: ('docx' | 'pdf')[],
): ('docx' | 'pdf')[] {
  if (demandes.length) return demandes;
  return classer(question) === 'rapport' ? ['docx'] : [];
}

/** Verbes d'action des différents spécialistes (chercher, modéliser, rédiger, calculer, ranger, ouvrir…). */
const ACTIONS =
  /(?<![\wÀ-ÿ])(cherche[rz]?|renseigne|trouve[rz]?|mod[ée]lise[rz]?|construi[st]|dessine[rz]?|r[ée]dige[rz]?|[ée]cri[st]|fais(?:[- ]moi)? (?:un |une |le |la )?(?:rapport|synth[eè]se|plan|pr[ée]sentation|pi[eè]ce)|calcule[rz]?|range[rz]?|renomme[rz]?|ouvre[rz]?|envoie[rz]?|compare[rz]?|r[ée]sume[rz]?|traduis|v[ée]rifie[rz]?)(?![\wÀ-ÿ])/gi;

/**
 * Demande en plusieurs étapes, pour plusieurs spécialistes (« cherche les cotes d'un vérin, modélise-le, puis
 * fais-moi un rapport ») : le chef les fait travailler l'un après l'autre, chacun repartant du travail du précédent.
 */
export function demandeEnPlusieursEtapes(question: string): boolean {
  const verbes = new Set(
    [...question.matchAll(ACTIONS)].map((m) =>
      m[1]
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .slice(0, 5),
    ),
  );
  return (
    verbes.size >= 2 &&
    /(puis|ensuite|apr[eè]s (?:[çc]a|cela)|et (?:apr[eè]s|enfin)|,\s*(?:et\s+)?(?:puis\s+)?\w+[- ]?(?:le|la|les|moi)\b|\bet\b)/i.test(
      question,
    )
  );
}
