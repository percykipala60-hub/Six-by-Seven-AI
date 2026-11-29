// Textes de la page « Découvrir » : une visite animée de Six, pilotée par le défilement.
// Les quatre appareils tournent en cercle ; un téléphone puis un ordinateur, tirés au hasard,
// s'avancent et la caméra entre dans leur écran pour un court guide de Six.

export const experience = {
  title: "Découvrir Six",
  // Le titre et le texte du haut de page sont ceux de l'accroche (`hero` dans site.ts).
  intro: {
    // Invitation sous le cercle d'appareils : la visite se vit étape par étape.
    cue: "Fais défiler, Six te fait la visite",
    cueHint: "une étape à la fois, à ton rythme",
  },
  // Repère du lien « Comment ça marche » : le début du guide sur téléphone.
  anchor: "comment",
  // Repère du lien « Arnaques » : l'étape du guide sur les arnaques.
  scamAnchor: "securite",
  phone: {
    // Légendes affichées pendant que le téléphone s'avance.
    arrive: { title: "Une question, un message, une tâche.", text: "Six t'aide pour les trois." },
    open: { title: "Ouvre Six.", text: "Trois espaces, un seul compte." },
    done: { title: "Six propose. Tu décides.", text: "Il prépare et il agit seulement quand tu le lui demandes." },
  },
  laptop: {
    arrive: { title: "Sur ordinateur, Six passe à l'action.", text: "Cosinus fait le travail, le Chat a plus de place." },
    done: { title: "Ton téléphone, ton ordinateur.", text: "Un seul compte, un seul forfait, sur tous tes appareils." },
  },
  // Un seul guide d'utilisation, numéroté en continu : les étapes 1 à 4 se jouent sur le téléphone (Chat,
  // Responsive, Cosinus depuis le téléphone, forfait unique), puis l'ordinateur (Cosinus, Chat, arnaques).
  phoneGuide: [
    {
      title: "Chat : parle de tout.",
      text: "Une question, un calcul, une recherche, un rapport en Word ou en PDF prêt à télécharger.",
    },
    {
      title: "Responsive : réponds sans stress.",
      text: "Colle une conversation. Elle est masquée, Six dit ce qu'il a compris et propose trois réponses. Tu envoies toi-même.",
    },
    {
      title: "Cosinus : ton ordinateur travaille.",
      text: "Depuis ton téléphone, confie une tâche à ton ordinateur et suis chaque étape en direct.",
    },
    {
      title: "Un seul forfait.",
      text: "Chat, Responsive et Cosinus partagent le même forfait. Tu vois la part de chaque appareil.",
    },
  ],
  desktopGuide: [
    {
      title: "Cosinus, sur ton ordinateur.",
      text: "Six crée et range tes fichiers, navigue sur le web, pilote tes logiciels. Il ne va que là où tu lui dis d'aller.",
    },
    {
      title: "Le Chat, avec plus de place.",
      text: "Des réponses longues, des tableaux, des documents à télécharger : tout se lit confortablement.",
    },
    {
      title: "Les arnaques, il les voit venir.",
      text: "Gain miracle, faux conseiller : Responsive te prévient avant de proposer quoi que ce soit.",
    },
  ],
  labels: {
    empty: "Choisis une conversation",
    paste: "pour la coller dans",
  },
};
