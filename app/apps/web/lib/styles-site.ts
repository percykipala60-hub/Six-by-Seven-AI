/**
 * Sites web : catalogue de styles (palette, typographie, mise en page), inspirés de styles courants du web. Il part
 * avec les consignes de la méthode « Pages web » (lib/skills-cosinus.ts), seulement quand elle est choisie : le reste du
 * temps, le prompt reste court (et en cache).
 */

export type StyleSite = {
  id: string;
  nom: string;
  /** Pour quel genre de site. */
  pour: string;
  /** Palette, typographie et éléments de mise en page, en une ligne. */
  recette: string;
  source?: { titre: string; auteur: string; url: string };
};

export function brouillonSite(style: StyleSite, projet = ''): string {
  return `Crée un site web avec le style « ${style.nom} » (${style.id}).\n\nProjet : ${projet.trim()}`;
}

export const STYLES_SITE: StyleSite[] = [
  {
    id: 'epure',
    nom: 'Épuré monochrome',
    pour: 'produit haut de gamme, automobile, technologie',
    recette:
      'fond #F5F5F4 et blanc, encre #111, gris #8A8A8A ; titres sans empattement très gras et serrés (clamp(40px,6vw,72px), letter-spacing -0.03em) ; boutons pilules noirs avec flèche ; héros à gauche, grand visuel à droite ; bande de 3 chiffres clés avec icônes fines séparées par des filets ; grille de cartes aux coins arrondis 20px.',
  },
  {
    id: 'citron',
    nom: 'Clair et citron',
    pour: 'électronique, application, produit grand public',
    recette:
      'fond #F2F2F0, cartes blanches ou #EBEBE8 arrondies 24px, accent citron #D9F24A (boutons, pastilles d’icônes), encre #111 ; petits sur-titres en capitales espacées suivis d’un trait ; titre géant sur 3 lignes ; 3 cartes de fonctionnalités avec pastille ronde et grand chiffre gris clair ; rangée de logos « compatible avec ».',
  },
  {
    id: 'glacier',
    nom: 'Nuit et glacier',
    pour: 'finance, conseil patrimonial, SaaS, tableau de bord',
    recette:
      'héros en dégradé nuit #0E2A3B → #1B4B5E avec montagne en SVG, accent menthe #9FE7E0 ; cartes en verre (fond rgba(255,255,255,.08), bordure rgba(255,255,255,.18), backdrop-filter: blur) avec une courbe SVG ; puis fond clair #F4F8FA, 5 cartes de services aux icônes turquoise, bande de 4 chiffres, témoignage dans une carte.',
  },
  {
    id: 'galerie',
    nom: 'Galerie mode',
    pour: 'mode, boutique, marque de vêtements',
    recette:
      'fond gris perle #ECEAE8 et blanc, encre noire ; titres en CAPITALES très gras et larges ; navigation en capitales espacées ; grilles de 4 cartes produits arrondies 12px (visuel en dégradé gris-beige, nom et prix) ; boutons rectangulaires fins (noir plein ou contour 1px) ; bloc newsletter avec champ et bouton noirs collés.',
  },
  {
    id: 'evasion',
    nom: 'Évasion ardoise',
    pour: 'voyage, tourisme, réservation, événement',
    recette:
      'blanc, ardoise #7C8BA6 pour les cartes pleines, marine #2B3A55 pour les boutons pilules ; héros pleine largeur arrondi 24px (paysage en dégradé vert-bleu et collines SVG) avec un mot géant blanc ; barre de recherche pilule dans l’en-tête ; cartes de destination avec étiquette de prix ; étapes « 1-2-3 » ; 3 chiffres ronds avec icônes.',
  },
  {
    id: 'atelier-nuit',
    nom: 'Atelier de nuit',
    pour: 'architecture, décoration, hôtellerie, luxe',
    recette:
      'fond #121212 et sections #1C1C1C, texte #EDE6DA, accent sable #CBB89D ; titres à empattements (Georgia) ; mot du nom en très grandes lettres translucides derrière le héros ; petites cartes de chiffres en verre ; 6 cartes de services fines aux bords #2A2A2A ; grilles de visuels arrondis 16px ; avis client avec étoiles.',
  },
  {
    id: 'residence',
    nom: 'Résidence dorée',
    pour: 'immobilier, agence, location',
    recette:
      'crème #FBF7F2, marine #1B2A4A, or #C59D5F ; titre marine avec un mot en italique doré (Georgia italic) ; barre de recherche blanche en pilule qui chevauche le héros (lieu, type, budget, bouton) ; 4 garanties en icônes rondes beiges ; cartes de biens (étiquette « À vendre », pièces, surface, prix) ; bandeau d’appel marine arrondi.',
  },
  {
    id: 'botanique',
    nom: 'Botanique',
    pour: 'cosmétique naturelle, bio, bien-être, épicerie',
    recette:
      'blanc cassé #F7F6F0, vert profond #2F5D34, sauge #DDE6D5 ; bandeau d’annonce vert en haut ; titres à empattements (Georgia), capitales pour les rubriques ; héros sauge avec produits dessinés en formes arrondies ; 4 promesses avec icônes au trait ; grille de 6 catégories ; cartes produits avec bouton « Ajouter au panier » vert.',
  },
  {
    id: 'velours',
    nom: 'Velours rose',
    pour: 'beauté, maquillage, mode féminine',
    recette:
      'blanc, vieux rose #A85C72, rose pâle #F6E7EA, prune #4A1F33 pour le pied de page ; titres à empattements élégants ; héros rose poudré ; barre de 4 promesses dans une carte blanche flottante ; catégories en médaillons ronds ; offre en bloc vieux rose à côté d’un visuel ; notes en étoiles dorées.',
  },
  {
    id: 'cabinet',
    nom: 'Cabinet bleu acier',
    pour: 'conseil, cabinet, entreprise de services, institution',
    recette:
      'héros marine #1E2D4D avec immeubles en SVG et voile dégradé, accent bleu acier #4F7CA8 ; 3 cartes blanches ombrées qui chevauchent le héros (icône, titre, texte, bouton) ; section claire #EEF2F7 avec 4 axes séparés par des filets ; projets récents en cartes ; boutons rectangulaires arrondis 4px.',
  },
  {
    id: 'agence-creme',
    nom: 'Agence crème',
    pour: 'architecture, studio créatif, portfolio, ONG',
    recette:
      'crème #F3F0EA, vert sapin #2F4A35, encre #1E1E1E ; titres fins et grands avec un mot en italique à empattements ; visuel du héros à coins très arrondis (40px) avec une pastille de 3 chiffres ; carrousel de projets ; 6 cartes de services #ECE7DE avec pastille sapin ; témoignages dont un sur fond sapin.',
  },
  {
    id: 'restaurant-bistrot',
    nom: 'Bistrot et réservations',
    pour: 'bistrot, brasserie, restaurant',
    recette:
      'Crème #FFF7EC, bordeaux #722D3A et encre #2A201D. Menu par service, horaires lisibles, adresse et bouton de réservation. N’invente aucun plat ni prix.',
  },
  {
    id: 'restaurant-cafe',
    nom: 'Café et commande à emporter',
    pour: 'café, boulangerie, restauration rapide',
    recette:
      'Fond #FFF5E3, encre #352417 et accent #946038. Carte courte, options à emporter, produits du jour et accès aux horaires. Indique les prix et allergènes seulement si fournis.',
  },
  {
    id: 'boutique-catalogue',
    nom: 'Boutique en ligne et catalogue',
    pour: 'e-commerce, catalogue de produits',
    recette:
      'Fond #F8FAFC, encre #14263C, accent #17685E. Catégories, filtres et fiches produits avec variantes. Prévois un panier de démonstration, les conditions de livraison et de retour si fournies.',
  },
  {
    id: 'boutique-createurs',
    nom: 'Boutique de créateurs',
    pour: 'artisanat, accessoires, collections en ligne',
    recette:
      'Toile #FAF4EC, encre #392923 et accent #A04032. Mets en avant les collections, la provenance des pièces et les matériaux. Présente les articles en grille et prévois un espace pour les délais de fabrication.',
  },
  {
    id: 'agence-positivus',
    nom: 'Agence et études de cas',
    pour: 'agence marketing, studio créatif, services',
    recette:
      'Encre #191A23 et accent #B9FF66 sur fond clair. Accueil à deux colonnes, grille de services à cartes alternées, études de cas, processus numéroté et formulaire de contact. Crée une illustration et une identité propres au projet.',
    source: {
      titre: 'Positivus Landing Page Design',
      auteur: 'Olga',
      url: 'https://www.figma.com/community/file/1230604708032389430/positivus-landing-page-design',
    },
  },
  {
    id: 'saas-whitepace',
    nom: 'SaaS et collaboration',
    pour: 'logiciel, gestion de projets, outil collaboratif',
    recette:
      'Bleu profond #043873, bleu clair #4F9CF9 et surfaces blanches. Alterne les blocs texte et démo, avec trois offres lisibles, intégrations et une invitation à essayer le produit.',
    source: {
      titre: 'Whitepace - SaaS Landing Page',
      auteur: 'Al Razi Siam',
      url: 'https://www.figma.com/community/file/1156860863353724933/whitepace-saas-landing-page',
    },
  },
  {
    id: 'boutique-hamza',
    nom: 'Boutique et collections',
    pour: 'commerce en ligne, catalogue, marque',
    recette:
      'Ivoire #FAF8F4, encre #211D19 et accent cuivre #A35234. Présente une collection phare, une navigation par catégorie puis une grille de produits avec prix fournis et informations de livraison.',
    source: {
      titre: 'E-commerce Website Template (Freebie)',
      auteur: 'Hamza Naeem',
      url: 'https://www.figma.com/community/file/1273571982885059508/e-commerce-website-template-freebie',
    },
  },
  {
    id: 'voyage-convertica',
    nom: 'Voyage et destinations',
    pour: 'agence de voyages, activités, séjours',
    recette:
      'Fond crème #FFF9F1, encre #233438 et accent corail #B33D25. Accueil centré sur le départ, recherche par destination, cartes de séjours et étapes de réservation, avec un paysage original en CSS.',
    source: {
      titre: 'Travel Website Landing Page',
      auteur: 'Convertica Studio',
      url: 'https://www.figma.com/community/file/993910904620677970/travel-website-landing-page',
    },
  },
];

/** Catalogue des styles, ajouté aux consignes de la méthode « Pages web » (lib/skills-cosinus.ts). */
export function styleSiteDemande(question: string): StyleSite | undefined {
  const id = /^Crée un site web avec le style « [^»]+ » \(([a-z-]+)\)\.$/m.exec(question)?.[1];
  return id ? STYLES_SITE.find((style) => style.id === id) : undefined;
}

export const QUESTION_PROJET_SITE =
  'Quel site veux-tu créer avec ce style ? Donne-moi le sujet ou le nom du projet, et ce que les visiteurs doivent pouvoir faire.';

export function styleSiteSansProjet(question: string): StyleSite | undefined {
  const style = styleSiteDemande(question);
  if (!style) return;
  const lignes = question
    .trim()
    .split(/\r?\n/)
    .filter((ligne) => ligne.trim());
  if (lignes.length === 1 || (lignes.length === 2 && /^Projet\s*:\s*$/i.test(lignes[1])))
    return style;
}

export function catalogueStyles(): string {
  return `Styles de site : choisis le plus adapté au sujet (ou celui que la personne nomme) et respecte sa recette. Aucune photo : remplace-les par des visuels en dégradés CSS et formes SVG simples. Textes en français ; aucun faux chiffre, faux avis ni faux nom : écris [à compléter].
Pour un style sourcé, indique dans le pied de page « Adapté de [titre] par [auteur] », avec la source et la licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Utilise des visuels originaux.
${STYLES_SITE.map((s) => `• ${s.id} — ${s.nom} (${s.pour}) : ${s.recette}${s.source ? ` Source : ${s.source.titre} par ${s.source.auteur}, ${s.source.url}.` : ''}`).join('\n')}`;
}
