// Tout le texte du site vit ici. Les composants ne font que l'afficher :
// on peut refaire le design sans toucher au contenu, et inversement.
// Ton : simple, concret, à la deuxième personne. Pas de slogans en cascade.

export const brand = {
  product: "Six",
  company: "Seven.AI",
  tagline: "L'IA propose. Tu décides.",
};

// Liens de l'application, à renseigner dès qu'ils existent. Tant qu'ils sont vides, les boutons
// « Télécharger » mènent à la page Télécharger, et les boutons de chaque plateforme ne sont pas cliquables.
export type PlatformId = "ios" | "android" | "mac" | "windows";

export const app = {
  webUrl: "https://app.sixbysevenai.com/", // version web de Six, sur notre serveur
  // Liens de téléchargement par plateforme : vides tant que les versions ne sont pas publiées.
  platforms: [
    { id: "ios", name: "iPhone", system: "iOS", url: "" },
    { id: "android", name: "Android", system: "Téléphones Android", url: "/Six-test.apk" },
    { id: "mac", name: "Mac", system: "macOS", url: "" },
    { id: "windows", name: "Windows", system: "PC Windows", url: "" },
  ] satisfies { id: PlatformId; name: string; system: string; url: string }[],
  downloadPage: "/telecharger",
  sectionId: "telecharger",
  // Libellés des deux boutons d'action, les mêmes partout sur le site.
  download: {
    label: "Télécharger l'application",
    title: "L'application",
    text: "Installe Six sur ton téléphone depuis un simple lien. Elle s'ouvre même quand le réseau coupe.",
    platforms: "iPhone, Android, Mac et Windows",
  },
  web: {
    label: "Aller vers Six",
    title: "La version web",
    text: "Utilise Six directement dans ton navigateur, sur téléphone comme sur ordinateur. Rien à installer.",
    platforms: "Tous les navigateurs",
  },
};

// Coordonnées de Seven.AI : utilisées dans le pied de page et les pages légales.
export const contact = {
  email: "sevenai.dc@gmail.com",
};

export const nav = {
  links: [
    { href: "/#comment", label: "Comment ça marche" },
    { href: "/#espaces", label: "Les trois espaces" },
    { href: "/#securite", label: "Arnaques" },
    { href: "/#confidentialite", label: "Confidentialité" },
    { href: "/#questions", label: "Questions" },
  ],
};

export const hero = {
  title: "L'IA propose. Tu décides.",
  lead: "Un message auquel tu ne sais pas quoi répondre, une question, un travail à faire sur ton ordinateur : Six t'aide pour les trois. Il propose, il prépare, il agit quand tu le lui demandes. C'est toujours toi qui décides.",
  meta: "Sur iPhone, Android, Mac, Windows et dans le navigateur.",
};

// Exemple de masquage : chaque segment sensible a sa version originale et sa version masquée.
export type MaskSegment = string | { original: string; masked: string };

export const maskExample = {
  toggle: { original: "Reçu", masked: "Envoyé à l'IA" },
  segments: [
    "Salut ",
    { original: "Patrick", masked: "[PRÉNOM]" },
    ", appelle-moi au ",
    { original: "+243 81 234 5678", masked: "[NUMÉRO]" },
    ". Mon compte est ",
    { original: "0123-4567", masked: "[COMPTE]" },
    ", mais ne le dis à personne.",
  ] satisfies MaskSegment[],
};

// Les trois espaces de Six, sur un seul compte et un seul forfait.
export const espaces = {
  id: "espaces",
  title: "Trois espaces, un seul Six.",
  text: "Six n'est plus seulement là pour tes messages. Passe d'un espace à l'autre en un geste : ton compte, ton forfait et tes appareils sont les mêmes partout.",
  points: [
    {
      title: "Responsive",
      text: "Colle une conversation : Six masque tes informations, te dit ce qu'il a compris, repère les arnaques et propose trois réponses dans le ton que tu veux.",
    },
    {
      title: "Chat",
      text: "Parle de tout avec Six. Pose une question, fais un calcul, demande un rapport en Word ou en PDF, prêt à télécharger.",
    },
    {
      title: "Cosinus",
      text: "Six travaille sur ton ordinateur : il range et crée tes fichiers, navigue sur le web, pilote tes logiciels. Tu suis chaque étape en direct, même depuis ton téléphone.",
    },
    {
      title: "Un seul forfait",
      text: "Responsive, Chat et Cosinus partagent le même forfait. Dans les réglages, tu vois la part de chaque appareil.",
    },
  ],
};

// Remarque affichée à l'étape « arnaques » du guide.
export const security = {
  note: "Une alerte reste une aide. En cas de doute, appelle l'organisme concerné par son numéro officiel.",
};

// Toutes les relations, toutes les cultures : on ne répond pas de la même façon à chacun,
// ni d'un pays à l'autre.
export const relations = {
  id: "relations",
  title: "Chaque relation a ses codes.",
  text: "On ne répond pas de la même façon à un parent, à un collègue ou à un inconnu. Et d'un pays à l'autre, une même phrase peut se comprendre autrement. Six tient compte de la relation et du contexte pour te proposer une réponse qui convient à la personne en face.",
  points: [
    { title: "Famille et amis", text: "Répondre avec tact à un proche, même quand le sujet est délicat." },
    { title: "Travail", text: "Trouver le ton juste avec un collègue, un client ou un responsable." },
    { title: "Tous les autres", text: "Un vendeur, un propriétaire, un message inattendu : chaque échange compte." },
    { title: "D'une culture à l'autre", text: "Les usages changent selon les pays. Six t'aide à éviter les malentendus." },
  ],
};

export const privacy = {
  id: "confidentialite",
  title: "Tes conversations restent les tiennes.",
  text: "Avant d'envoyer quoi que ce soit à l'IA, Six remplace les informations personnelles. Les vraies sont remises à leur place dans la réponse, sur notre serveur. Tes données servent à faire marcher Six et à ne rien perdre, jamais à autre chose.",
  points: [
    { title: "Jamais vendues", text: "Tes données ne sont ni vendues ni utilisées pour entraîner l'IA. Elles servent à faire fonctionner ton compte." },
    { title: "Sauvegardées pour ne rien perdre", text: "Ton compte et tes données sont sauvegardés, pour être restaurés en cas de panne." },
    { title: "Les captures restent sur ton téléphone", text: "Le texte est lu sur l'appareil. L'image n'est jamais envoyée." },
    { title: "Sept types d'informations masquées", text: "Noms, prénoms, numéros, codes, comptes, adresses et pseudos. Si un nom passe, tu le masques toi-même." },
  ],
};

// Un réseau sans `href` s'affiche grisé : ajoute le lien ici dès qu'il existe.
export type SocialId = "whatsapp" | "instagram" | "linkedin" | "tiktok" | "facebook";
export const socials: { id: SocialId; name: string; handle?: string; href?: string }[] = [
  { id: "whatsapp", name: "WhatsApp", handle: "Chaîne Seven.AI", href: "https://whatsapp.com/channel/0029Vb9blFv4o7qVCCbRPi1Y" },
  { id: "instagram", name: "Instagram", handle: "@sevenai.dc", href: "https://www.instagram.com/sevenai.dc/" },
  { id: "linkedin", name: "LinkedIn", handle: "Seven.AI", href: "https://lnkd.in/p/dM_ZkJfP" },
  { id: "tiktok", name: "TikTok", handle: "@sevenai..dc", href: "https://www.tiktok.com/@sevenai..dc" },
  { id: "facebook", name: "Facebook", handle: "Seven.AI", href: "https://www.facebook.com/profile.php?id=61595213814728" },
];

// Questions fréquentes : réponses tirées de ce que le site dit déjà, sans promesse nouvelle.
export const faq = {
  id: "questions",
  title: "Questions fréquentes",
  intro: "Ce qu'on nous demande le plus souvent avant d'essayer Six.",
  items: [
    {
      q: "Six lit-il mes conversations tout seul ?",
      a: "Non. Six ne voit que ce que tu lui montres : un texte collé, l'export d'une conversation ou une capture d'écran.",
    },
    {
      q: "Que deviennent mes données ?",
      a: "Avant l'analyse, les noms, numéros, codes et adresses sont remplacés. Tes données sont enregistrées et sauvegardées pour faire fonctionner ton compte et ne rien perdre en cas de panne. Elles ne sont jamais vendues ni utilisées pour entraîner l'IA, et tu peux demander leur suppression à tout moment.",
    },
    {
      q: "Six marche-t-il pour toutes mes conversations ?",
      a: "Oui : famille, amis, travail, commerces ou inconnus. Six tient compte de la relation et du contexte, car une même phrase ne se reçoit pas de la même façon partout, d'une personne, d'un pays ou d'une culture à l'autre.",
    },
    {
      q: "Qu'est-ce que Cosinus ?",
      a: "L'espace où Six agit sur ton ordinateur, avec l'application installée : il crée et range des fichiers, fait des recherches sur le web, pilote des logiciels. Il ne cherche dans tes dossiers que si tu lui dis lesquels.",
    },
    {
      q: "Faut-il payer chaque espace ?",
      a: "Non. Responsive, Chat et Cosinus sont dans le même forfait, pour tout ton compte et tous tes appareils.",
    },
    {
      q: "Faut-il une bonne connexion ?",
      a: "Non. Six s'installe depuis un simple lien, sans passer par un store, et s'ouvre même quand le réseau coupe. Il a été pensé pour les petits écrans et les vieux téléphones.",
    },
    {
      q: "Sur quels appareils fonctionne Six ?",
      a: "Sur iPhone, Android, Mac et Windows, et dans n'importe quel navigateur avec la version web. Responsive et le Chat marchent partout. Cosinus travaille sur l'ordinateur où l'application est installée ; depuis ton téléphone, tu peux lui confier une tâche et la suivre en direct.",
    },
  ],
};

// Mesure d'audience : identifiant de mesure Google Analytics 4 (« G-… »), visible dans Analytics sous
// Administration > Flux de données > le flux du site. Vide : aucune mesure.
export const analytics = {
  gaMeasurementId: "G-C9NW9ZH62Z", // compte Google Analytics « Seven.AI » de sevenai.dc@gmail.com
};

// Bandeau et panneau de consentement aux cookies.
export const cookies = {
  title: "Tes choix sur les cookies",
  text: "Nous utilisons des cookies nécessaires au site. Avec ton accord, nous mesurons aussi l'audience et activons Google Traduction si tu changes de langue. Tu peux changer d'avis à tout moment, en bas de page.",
  policy: "Politique cookies",
  policyHref: "/legal/cookies",
  refuseAll: "Tout refuser",
  acceptAll: "Tout accepter",
  customize: "Personnaliser",
  save: "Enregistrer mes choix",
  close: "Fermer",
  panelTitle: "Gérer mes cookies",
  panelIntro: "Choisis ce que tu autorises. Les cookies nécessaires ne peuvent pas être désactivés : sans eux, le site ne fonctionne pas correctement.",
  alwaysOn: "Toujours actifs",
  manage: "Gérer les cookies",
  categories: [
    {
      id: "necessary",
      title: "Nécessaires",
      text: "Retenir tes choix de cookies, la langue du site et l'étape atteinte dans la visite animée. Rien n'est utilisé pour te suivre.",
    },
    {
      id: "audience",
      title: "Mesure d'audience",
      text: "Compter les visites et les pages consultées avec Google Analytics, pour savoir ce qui est utile et améliorer le site. Aucune donnée n'est utilisée pour de la publicité.",
    },
    {
      id: "translation",
      title: "Traduction automatique",
      text: "Quand tu choisis une autre langue que le français, la page est traduite par Google Traduction, qui peut alors déposer ses propres cookies. Sans ton accord, le site reste en français.",
    },
  ] as const,
};

// Page introuvable (404).
export const notFound = {
  code: "404",
  title: "Cette page s'est perdue en route.",
  text: "L'adresse est peut-être mal écrite, ou la page a changé de place. Voici où tu voulais sans doute aller.",
  home: "Retour à l'accueil",
  links: [
    { label: "Comment ça marche", href: "/#comment" },
    { label: "Télécharger Six", href: "/telecharger" },
    { label: "Questions fréquentes", href: "/#questions" },
    { label: "Politique de confidentialité", href: "/legal/politique-confidentialite" },
  ],
  contact: "Toujours perdu ? Écris-nous :",
};

// Page « Télécharger ».
export const downloadPage = {
  title: "Télécharger Six",
  intro: "Sur ton téléphone, ton ordinateur ou dans le navigateur. Les versions font toutes la même chose.",
  others: "Toutes les plateformes",
  otherLink: "Autres plateformes et version web",
  download: "Télécharger",
  available: "Disponible maintenant",
  // Bouton principal en haut de la page : mène à la fiche de l'appareil du visiteur.
  main: "Télécharger",
  mainFor: "Télécharger pour",
  platforms: "Sur iPhone, Android, Mac, Windows et dans le navigateur.",
  help: "Une question sur la façon dont Six utilise l'IA ?",
  helpLink: "Lire notre page dédiée",
};

export const launch = {
  title: "Télécharger Six.",
  text: "Choisis comment tu veux l'utiliser. Responsive et le Chat marchent partout ; Cosinus agit sur l'ordinateur où l'application est installée.",
  follow: "Suis-nous pour ne rien manquer.",
};

export const footer = {
  columns: [
    {
      title: "Six",
      links: [
        { label: "Télécharger", href: "/telecharger" },
        { label: "Version web", href: "/telecharger#web" },
        { label: "Comment ça marche", href: "/#comment" },
      ],
    },
    {
      title: "Sécurité et vie privée",
      links: [
        { label: "Arnaques", href: "/#securite" },
        { label: "Confidentialité", href: "/#confidentialite" },
        { label: "Utilisation de l'IA", href: "/legal/utilisation-ia" },
        { label: "Politique de confidentialité", href: "/legal/politique-confidentialite" },
      ],
    },
    {
      title: "Assistance",
      links: [
        { label: "Questions fréquentes", href: "/#questions" },
        { label: "Plateformes disponibles", href: "/telecharger#plateformes" },
        { label: "Chaîne WhatsApp", href: "https://whatsapp.com/channel/0029Vb9blFv4o7qVCCbRPi1Y" },
        { label: `Nous écrire : ${contact.email}`, href: `mailto:${contact.email}` },
      ],
    },
    {
      title: "À propos",
      links: [
        { label: "Les trois espaces", href: "/#espaces" },
        { label: "Télécharger Six", href: "/#telecharger" },
        { label: "Mentions légales", href: "/legal/mentions-legales" },
      ],
    },
  ],
  legal: [
    { label: "Conditions d'utilisation", href: "/legal/conditions-utilisation" },
    { label: "Confidentialité", href: "/legal/politique-confidentialite" },
    { label: "Utilisation de l'IA", href: "/legal/utilisation-ia" },
    { label: "Cookies", href: "/legal/cookies" },
    { label: "Mentions légales", href: "/legal/mentions-legales" },
  ],
  // Choix de la langue : le site est écrit en français, les autres langues sont traduites
  // automatiquement par Google Traduction. Chaque langue est écrite dans sa propre langue.
  languages: [
    { code: "fr", label: "Français" },
    { code: "en", label: "English" },
    { code: "ln", label: "Lingala" },
    { code: "sw", label: "Kiswahili" },
    { code: "pt", label: "Português" },
    { code: "es", label: "Español" },
    { code: "ar", label: "العربية" },
    { code: "zh-CN", label: "中文" },
  ],
  languageLabel: "Langue du site",
  follow: "Rejoignez-nous sur",
  soon: "Bientôt",
  copyright: "Copyright © 2026 Seven.AI. Tous droits réservés.",
};
