import type { IconName } from '@/components/Icon';

export const CREATIONS_ARTEFACTS = [
  {
    id: 'document',
    nom: 'Documents',
    icone: 'file',
    texte: 'Crée un document Word sur le sujet suivant.\n\nSujet : ',
  },
  {
    id: 'diapos',
    nom: 'Diapositives',
    icone: 'ordinateur',
    texte: 'Crée une présentation PowerPoint sur le sujet suivant.\n\nSujet : ',
  },
  {
    id: 'tableur',
    nom: 'Feuilles de calcul',
    icone: 'clavier',
    texte: 'Crée un classeur Excel pour le projet suivant.\n\nProjet : ',
  },
  {
    id: 'design',
    nom: 'Design web',
    icone: 'palette',
    texte: 'Crée un site web pour le projet suivant.\n\nProjet : ',
  },
  {
    id: 'donnees',
    nom: 'Données',
    icone: 'sliders',
    texte: 'Crée un tableau CSV à partir des données suivantes.\n\nDonnées : ',
  },
  {
    id: 'tableau',
    nom: 'Tableau blanc',
    icone: 'artefacts',
    texte:
      'Crée un tableau blanc sous forme de schéma SVG autonome pour organiser ces idées.\n\nIdées : ',
  },
] satisfies { id: string; nom: string; icone: IconName; texte: string }[];
