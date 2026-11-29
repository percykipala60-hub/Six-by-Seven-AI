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
    text: "Installe Six sur ton téléphone ou ton ordinateur. Sur ordinateur, Cosinus peut y faire le travail pour toi.",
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
    { href: "/#confidentialite", label: "Confidentialité" },
    { href: "/#questions", label: "Questions" },
  ],
};

export const hero = {
  title: "L'IA propose. Tu décides.",
  lead: "Pose une question, réponds à un message, confie une tâche à ton ordinateur : Six t'aide pour tout ça, dans trois espaces, avec un seul compte. Il propose et il prépare. C'est toujours toi qui décides.",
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
  text: "Passe d'un espace à l'autre en un geste. Ton compte, ton forfait et tes appareils sont les mêmes partout.",
  points: [
    {
      title: "Chat",
      text: "Parle de tout avec Six. Pose une question, fais un calcul, cherche sur le web, demande un rapport en Word ou en PDF prêt à télécharger.",
    },
    {
      title: "Responsive",
      text: "Colle une conversation : Six masque tes informations, te dit ce qu'il a compris, repère les arnaques et propose trois réponses dans le ton que tu veux.",
    },
    {
      title: "Cosinus",
      text: "Six travaille sur ton ordinateur : il crée et range tes fichiers, navigue sur le web, pilote tes logiciels. Tu peux lui confier une tâche depuis ton téléphone.",
    },
    {
      title: "Un seul forfait",
      text: "Chat, Responsive et Cosinus partagent le même forfait. Dans les réglages, tu vois la part de chaque appareil.",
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
  title: "Fait pour ta vie de tous les jours.",
  text: "Six ne remplace personne : il te fait gagner du temps là où tu en as besoin, et il tient compte de ton contexte, de tes relations et de ta culture.",
  points: [
    { title: "Études", text: "Comprendre un cours, préparer un exposé, obtenir un rapport propre en Word ou en PDF." },
    { title: "Travail", text: "Répondre à un client sur le bon ton, ranger tes fichiers, préparer un document sur ton ordinateur." },
    { title: "Famille et amis", text: "Trouver les mots justes avec un proche, même quand le sujet est délicat." },
    { title: "D'une culture à l'autre", text: "Une même phrase ne se comprend pas pareil partout. Six t'aide à éviter les malentendus." },
  ],
};

export const privacy = {
  id: "confidentialite",
  title: "Tes données restent les tiennes.",
  text: "Tes données servent à faire marcher Six et à ne rien perdre, jamais à autre chose. Chaque espace te dit clairement ce qui part à l'IA.",
  points: [
    { title: "Jamais vendues", text: "Tes données ne sont ni vendues ni utilisées pour entraîner l'IA. Elles servent à faire fonctionner ton compte." },
    { title: "Masquées dans Responsive", text: "Noms, numéros, codes, comptes et adresses sont remplacés avant que l'IA ne lise tes conversations. Les captures sont lues sur ton appareil." },
    { title: "Ton ordinateur, sur ta demande", text: "Cosinus ne fouille pas tes dossiers : il ne va que là où tu lui dis d'aller. Tu suis chaque étape en direct." },
    { title: "Tes appareils sous contrôle", text: "Tu vois où ton compte est connecté. Retirer un appareil demande un code envoyé par e-mail, et tu en es prévenu." },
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
      q: "Que sait faire Six ?",
      a: "Trois choses, dans trois espaces. Le Chat répond à tes questions et prépare des documents (Word, PDF). Responsive t'aide à répondre à tes messages et repère les arnaques. Cosinus fait le travail sur ton ordinateur : fichiers, web, logiciels.",
    },
    {
      q: "Faut-il payer chaque espace ?",
      a: "Non. Chat, Responsive et Cosinus sont dans le même forfait, pour tout ton compte et tous tes appareils. Tu vois dans les réglages la part utilisée par chaque appareil.",
    },
    {
      q: "Qu'est-ce que Cosinus peut faire sur mon ordinateur ?",
      a: "Avec l'application installée, Six crée et range des fichiers, fait des recherches sur le web et pilote des logiciels. Il ne cherche dans tes dossiers que si tu lui dis lesquels, et tu vois chaque étape en direct. Depuis ton téléphone, tu peux lui confier une tâche.",
    },
    {
      q: "Que deviennent mes données ?",
      a: "Elles servent à faire fonctionner ton compte et sont sauvegardées pour ne rien perdre. Elles ne sont jamais vendues ni utilisées pour entraîner l'IA. Dans Responsive, tes conversations sont masquées avant l'analyse ; dans le Chat et Cosinus, évite d'écrire des mots de passe ou des codes.",
    },
    {
      q: "Six agit-il à ma place ?",
      a: "Non. Il propose, il prépare et il fait ce que tu lui demandes. Dans Responsive, il n'envoie jamais un message à ta place : c'est toi qui choisis et qui envoies.",
    },
    {
      q: "Sur quels appareils fonctionne Six ?",
      a: "Sur iPhone, Android, Mac et Windows, et dans n'importe quel navigateur avec la version web. Le Chat et Responsive marchent partout ; Cosinus travaille sur l'ordinateur où l'application est installée.",
    },
    {
      q: "Comment retirer un appareil de mon compte ?",
      a: "Dans Réglages, Appareils connectés : choisis l'appareil, puis saisis le code reçu par e-mail (et ton mot de passe si ton compte en a un). L'appareil est déconnecté et tu reçois un e-mail d'avis.",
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
  intro: "Sur ton téléphone, ton ordinateur ou dans le navigateur. Le Chat et Responsive marchent partout ; installe l'application sur ton ordinateur pour que Cosinus puisse y travailler.",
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
  text: "Choisis comment tu veux l'utiliser. Le Chat et Responsive marchent partout ; Cosinus travaille sur l'ordinateur où l'application est installée.",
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
