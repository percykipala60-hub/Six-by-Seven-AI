import type { SkillId, ChoixSkill } from './skills-cosinus';
import type { Conduite, Gamme } from './reglages-modele';

/**
 * Commandes « / » de la barre de saisie : taper « / » ouvre un menu au-dessus de la barre. Choisir une commande l'écrit
 * dans la barre (« /document ») et la personne écrit ses ordres à la suite (« /document un rapport sur les ventes ») :
 * rien n'est reformulé, la bulle montre exactement ce qui a été tapé, et Six comprend la commande à l'envoi
 * (lireCommande). Seules les commandes sans suite possible (ouvrir un réglage) agissent dès qu'on les choisit.
 */
export type EffetCommande =
  | { type: 'methode'; skill: ChoixSkill }
  | { type: 'modele'; gamme: Gamme }
  | { type: 'demande'; texte: string }
  | { type: 'conduite'; conduite: Conduite }
  | { type: 'ouvrir'; cible: string }
  | { type: 'action'; action: 'compacter' };

export type GroupeCommande =
  'Méthodes' | 'Modèles' | 'Demandes' | 'Discussion' | 'Façon de faire' | 'Réglages';

export type Commande = {
  nom: string;
  description: string;
  groupe: GroupeCommande;
  effet: EffetCommande;
  /** Seulement dans Cosinus (l'agent qui agit sur l'ordinateur). */
  cosinus?: boolean;
};

const methode = (nom: string, skill: SkillId, description: string): Commande => ({
  nom,
  description,
  groupe: 'Méthodes',
  effet: { type: 'methode', skill },
});
const demande = (nom: string, description: string, texte: string): Commande => ({
  nom,
  description,
  groupe: 'Demandes',
  effet: { type: 'demande', texte },
});

export const COMMANDES: Commande[] = [
  methode('document', 'documents', 'Rapport, lettre ou synthèse structurés'),
  methode('presentation', 'presentations', 'Diaporama PowerPoint mis en forme'),
  methode('site', 'web', 'Page web ou site complet, avec aperçu'),
  methode('code', 'code', 'Écrire, expliquer ou corriger du code'),
  methode('donnees', 'donnees', 'Tableaux, CSV et calculs vérifiables'),
  methode('image', 'images', 'Comprendre une image ou une capture'),
  {
    nom: 'auto',
    description: 'Six choisit la méthode selon la demande',
    groupe: 'Méthodes',
    effet: { type: 'methode', skill: 'auto' },
  },
  {
    nom: 'mercure',
    description: 'Modèle rapide, pour les demandes simples',
    groupe: 'Modèles',
    effet: { type: 'modele', gamme: 'mercure' },
  },
  {
    nom: 'venus',
    description: 'Modèle équilibré',
    groupe: 'Modèles',
    effet: { type: 'modele', gamme: 'venus' },
  },
  {
    nom: 'pluton',
    description: 'Le plus puissant · consomme environ 9 fois plus que Vénus',
    groupe: 'Modèles',
    effet: { type: 'modele', gamme: 'pluton' },
  },
  demande('resume', 'Résumer la conversation ou un texte', 'Résume en quelques points clairs : '),
  demande('traduire', 'Traduire un texte', 'Traduis en anglais, en gardant le ton : '),
  demande(
    'corriger',
    'Corriger l’orthographe et la grammaire',
    'Corrige l’orthographe et la grammaire de ce texte, sans changer le sens : ',
  ),
  demande(
    'reformuler',
    'Rendre un texte plus clair',
    'Reformule ce texte pour qu’il soit plus clair : ',
  ),
  demande('email', 'Rédiger un e-mail', 'Rédige un e-mail clair et poli pour : '),
  demande('expliquer', 'Expliquer simplement', 'Explique simplement, avec un exemple : '),
  demande('idees', 'Trouver des idées', 'Propose 10 idées variées pour : '),
  demande('recherche', 'Chercher sur le web', 'Cherche sur le web et cite tes sources : '),
  demande(
    'comparer',
    'Comparer des options',
    'Compare ces options dans un tableau, puis conseille-moi : ',
  ),
  {
    nom: 'compacter',
    description: 'Résumer la discussion pour libérer de la place, sans rien oublier',
    groupe: 'Discussion',
    effet: { type: 'action', action: 'compacter' },
  },
  {
    nom: 'plan',
    description: 'Six propose un plan avant de modifier quoi que ce soit',
    groupe: 'Façon de faire',
    effet: { type: 'conduite', conduite: 'plan' },
    cosinus: true,
  },
  {
    nom: 'manuel',
    description: 'Six demande toujours avant d’agir',
    groupe: 'Façon de faire',
    effet: { type: 'conduite', conduite: 'manuel' },
    cosinus: true,
  },
  {
    nom: 'utilisation',
    description: 'Voir ce qu’il reste de votre forfait',
    groupe: 'Réglages',
    effet: { type: 'ouvrir', cible: '/reglages?v=utilisation' },
  },
  {
    nom: 'forfaits',
    description: 'Comparer et changer de forfait',
    groupe: 'Réglages',
    effet: { type: 'ouvrir', cible: '/reglages?v=forfaits' },
  },
  {
    nom: 'memoire',
    description: 'Ce que Six retient de vous',
    groupe: 'Réglages',
    effet: { type: 'ouvrir', cible: '/reglages?v=votre-six' },
  },
];

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Commandes proposées pour la saisie en cours : seulement quand elle commence par « / » sans espace (on tape encore
 * le nom). Le début du nom passe avant le reste ; les accents et majuscules sont ignorés.
 */
export function commandesPour(saisie: string, cosinus: boolean): Commande[] | null {
  const m = /^\/(\S*)$/.exec(saisie);
  if (!m) return null;
  const q = sansAccents(m[1] ?? '');
  const visibles = COMMANDES.filter((c) => cosinus || !c.cosinus);
  if (!q) return visibles;
  const debut = visibles.filter((c) => c.nom.startsWith(q));
  const ailleurs = visibles.filter(
    (c) => !c.nom.startsWith(q) && sansAccents(`${c.nom} ${c.description}`).includes(q),
  );
  return [...debut, ...ailleurs];
}

/** Une commande en tête du message envoyé (« /document un rapport… ») : la commande et les ordres qui suivent. */
export function lireCommande(
  texte: string,
  cosinus: boolean,
): { commande: Commande; suite: string } | null {
  const m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(texte.trim());
  if (!m) return null;
  const nom = sansAccents(m[1] ?? '');
  const commande = COMMANDES.find((c) => c.nom === nom && (cosinus || !c.cosinus));
  return commande ? { commande, suite: (m[2] ?? '').trim() } : null;
}

/** Ce que l'IA reçoit pour une commande : pour une demande courante, la consigne puis les ordres ; sinon les ordres. */
export function texteCommande({ commande, suite }: { commande: Commande; suite: string }): string {
  const e = commande.effet;
  if (e.type !== 'demande') return suite;
  return suite
    ? `${e.texte}${suite}`
    : `${e.texte.replace(/\s*:\s*$/, '')} ce qui précède dans la discussion.`;
}
