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
    id: 'canva',
    nom: 'Présentation Canva',
    icone: 'palette',
    texte:
      'Crée une présentation PowerPoint importable dans Canva, avec des textes éditables et une mise en page simple. Évite les objets SmartArt et les graphiques natifs. Si le sujet manque, demande-le avant de créer le fichier.\n\nSujet : ',
  },
  {
    id: 'remotion',
    nom: 'Vidéo Remotion',
    icone: 'ordinateur',
    texte:
      'Prépare une composition vidéo Remotion. Si le sujet manque, demande le sujet, le format et la durée. Une fois le brief connu, livre des artefacts nommés pour le code TypeScript/React (composition, point d’entrée et package.json), à télécharger. Utilise Composition, registerRoot, useCurrentFrame et useVideoConfig. N’utilise que les médias fournis et n’annonce un MP4 que si un rendu a réellement été effectué.\n\nBrief : ',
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
