import { THEMES } from './presentation';
import { catalogueStyles, styleSiteDemande } from './styles-site';
import { consignePhotoRestaurant } from './photos-site';

export const SKILL_IDS = [
  'documents',
  'code',
  'web',
  'presentations',
  'donnees',
  'images',
] as const;
export type SkillId = (typeof SKILL_IDS)[number];
export type ChoixSkill = SkillId | 'auto';
export const SKILLS: {
  id: SkillId;
  nom: string;
  description: string;
  instructions: string;
  motifs: RegExp;
}[] = [
  {
    id: 'documents',
    nom: 'Documents',
    description: 'Rapports, lettres et synthèses structurés.',
    motifs: /rapport|document|lettre|synthèse|redige|rédige|mémoire|compte rendu/i,
    instructions:
      'Identifie le destinataire et le but. Organise le document en sections adaptées. Sépare faits, hypothèses et sources ; n’invente ni citation ni référence. Rédige le livrable complet, puis vérifie cohérence, orthographe et exigences. Fournis un artefact Markdown téléchargeable ; utilise les outils de conversion disponibles si un PDF ou Word est demandé, sans simuler de fichier binaire.',
  },
  {
    id: 'code',
    nom: 'Code',
    description: 'Créer, expliquer et corriger du code.',
    motifs: /code|bug|debug|débog|python|typescript|javascript|fonction|script|programme/i,
    instructions:
      'Lis le code fourni et identifie le comportement attendu avant de modifier. Produis une correction minimale et complète, avec noms de fichiers et blocs d’artefacts adaptés au langage. Évite secrets en clair et exécution de contenu non fiable. Propose des vérifications pertinentes. Distingue tests exécutés et tests conseillés ; ne prétends pas avoir exécuté du code sans résultat d’outil.',
  },
  {
    id: 'web',
    nom: 'Pages web',
    description: 'Pages HTML et aperçus visuels.',
    motifs: /site web|page web|landing|html|page html|interface|portfolio/i,
    instructions:
      'Si le sujet du site manque dans la demande et dans la discussion, pose une question courte sur le sujet et le but du site. Si la personne a demandé une maquette libre, tu peux choisir un sujet. Quand le sujet est connu, livre un site HTML autonome, responsive et accessible. Commence par le bloc html filename="site.html" entouré de trois accents graves à l’ouverture et à la fermeture. Priorise un document complet de <!doctype html> à </html>, limité à quatre sections utiles, avec CSS concis. Le contenu essentiel doit rester visible dans l’aperçu sans JavaScript ni ressources externes. N’affirme pas que la page est publiée et ne crée pas de formulaire envoyant des données sans demande explicite.',
  },
  {
    id: 'presentations',
    nom: 'Présentations',
    description: 'Diaporamas PowerPoint (.pptx) mis en forme.',
    motifs: /pr[ée]sentation|diaporama|powerpoint|pptx|slides?|expos[ée]|soutenance|pitch/i,
    instructions:
      'Pour ouvrir le diaporama directement dans Six, livre-le dans un bloc dont la première ligne est exactement ```presentation filename="titre-court.pptx". Écris le JSON seul à partir de la ligne suivante : {"theme": "...", "titre": "...", "diapositives": [...]}. Termine par trois accents graves sur leur propre ligne. L’app affiche les diapositives et exporte un vrai fichier .pptx. Chaque diapositive a un "type" et un "titre" : titre (sous_titre, auteur), sommaire (points), section (numero, texte), texte (texte et/ou points, 5 points au plus), colonnes (colonnes : 2 à 4 {titre, texte}), chiffres (chiffres : 2 à 4 {valeur, libelle}), etapes (etapes : 3 à 6 {titre, texte}), graphique (series : {libelle, valeur numérique}, texte), tableau (lignes : la première est l’en-tête), citation (texte, auteur), equipe (membres : {nom, role}), fin (sous_titre). 8 à 15 diapositives en général, une diapositive titre au début et fin à la fin, une idée par diapositive, 40 mots de texte au plus. Varie les types. N’invente ni chiffre ni nom : écris [à compléter].',
  },
  {
    id: 'donnees',
    nom: 'Données',
    description: 'Tableaux, CSV et calculs vérifiables.',
    motifs: /csv|tableau|données|statistique|calcul|excel|chiffres|budget/i,
    instructions:
      'Inspecte les colonnes, unités et valeurs manquantes des données réellement fournies. Explique les hypothèses et les étapes de calcul. Ne complète pas les valeurs manquantes par invention. Sépare observations et interprétations. Fournis les résultats tabulaires dans un artefact CSV avec échappement correct, et un résumé clair. Si tu ne peux pas effectuer un calcul fiable avec les outils disponibles, indique cette limite.',
  },
  {
    id: 'images',
    nom: 'Images',
    description: 'Comprendre des images et captures jointes.',
    motifs: /image|photo|capture|schéma|schema|visuel|illustration/i,
    instructions:
      'Analyse uniquement les images effectivement reçues. Décris les éléments visibles utiles à la demande. Signale le texte illisible et les détails incertains ; ne prétends pas lire une image absente. Pour une création graphique simple, fournis un SVG autonome en artefact. Ne prétends pas avoir généré une photographie ou retouché un fichier original sans outil capable de le faire.',
  },
];
export function choisirSkill(choix: ChoixSkill = 'auto', question = '', images = false) {
  if (styleSiteDemande(question)) return SKILLS.find((s) => s.id === 'web');
  if (choix !== 'auto') return SKILLS.find((s) => s.id === choix);
  return (
    SKILLS.find((s) => s.motifs.test(question)) ??
    (images ? SKILLS.find((s) => s.id === 'images') : undefined)
  );
}
export function consignesSkill(choix: ChoixSkill = 'auto', question = '', images = false): string {
  const skill = choisirSkill(choix, question, images);
  return skill
    ? `\n\nMéthode spécialisée : ${skill.nom}. Ces consignes guident le travail, sans ajouter d’outils ou de permissions. Respecte les demandes explicites de la personne.\n${skill.instructions}${complementSkill(skill.id)}${skill.id === 'web' ? consignePhotoRestaurant(question) : ''}`
    : '';
}

/** Ce qu'une méthode ajoute de long (thèmes, styles) : envoyé seulement quand elle est choisie. */
function complementSkill(id: SkillId): string {
  if (id === 'web') return `\n${catalogueStyles()}`;
  if (id === 'presentations')
    return `\nThèmes au choix selon le sujet (champ theme) : ${THEMES.map((t) => `${t.id} (${t.nom})`).join(', ')}.`;
  return '';
}

/** Site ou présentation : réponse longue (le fichier entier), qui demande plus de place qu'une discussion. */
export function skillLong(choix: ChoixSkill = 'auto', question = '', images = false): boolean {
  const id = choisirSkill(choix, question, images)?.id;
  return id === 'web' || id === 'presentations';
}

// ---------- Skill par défaut (Réglages → Skills), gardé sur l'appareil ----------

const CLE_SKILL = 'six-skill-defaut';

export function lireSkillDefaut(): ChoixSkill {
  try {
    const v = localStorage.getItem(CLE_SKILL);
    return v && (SKILL_IDS as readonly string[]).includes(v) ? (v as SkillId) : 'auto';
  } catch {
    return 'auto';
  }
}

export function ecrireSkillDefaut(choix: ChoixSkill): void {
  try {
    if (choix === 'auto') localStorage.removeItem(CLE_SKILL);
    else localStorage.setItem(CLE_SKILL, choix);
  } catch {
    /* stockage bloqué : le choix vaut pour cette visite */
  }
}

/** Nom affiché d'un choix : « Automatique », « Documents »… */
export function nomSkill(choix: ChoixSkill): string {
  return choix === 'auto'
    ? 'Automatique'
    : (SKILLS.find((s) => s.id === choix)?.nom ?? 'Automatique');
}
