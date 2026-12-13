'use strict';
/**
 * Pont entre l'app Six (page web) et l'application de bureau : quelques commandes pour le navigateur de Cosinus,
 * la connexion par le navigateur, la dictée locale, le terminal de Cosinus (tapé par la personne). Aucun accès
 * direct à Node. Disponible dans la page sous window.sixBureau.
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const piloter = (commande) => ipcRenderer.invoke('six:navigateur', commande);

contextBridge.exposeInMainWorld('sixBureau', {
  /** Espace de travail local servi par l'app de bureau (six-espace://local/api/sixtouch/espace). */
  espaceLocal: 'six-espace://local/api/sixtouch/espace',
  // 2 : la barre du haut porte Session et VS Code (la page cache alors ses doubles).
  // 3 : la barre du haut porte aussi les onglets du volet (la page donne son bord gauche et cache sa rangée).
  version: 3,
  versionProfils: process.argv.includes('--six-profils-v1') ? 1 : 0,
  profils: process.argv.includes('--six-profils-v1')
    ? Object.fromEntries(
        Object.entries({
          liste: 'liste',
          retrouver: 'retrouver',
          choisir: 'choisir',
          ajouter: 'ajouter',
          quitter: 'quitter',
          toutQuitter: 'tout-quitter',
          lire: 'lire',
          memoriser: 'memoriser',
          effacer: 'effacer',
        }).map(([nom, action]) => [
          nom,
          (valeur) => ipcRenderer.invoke('six:profils', action, valeur),
        ]),
      )
    : undefined,
  voix: {
    disponible: () => ipcRenderer.invoke('six:voix-disponible'),
    /** rapide : aperçu pendant la dictée (moins précis, bien plus vite). */
    transcrire: (audio, langue, rapide) =>
      ipcRenderer.invoke('six:transcrire', audio, langue, rapide === true),
  },
  /** Volet Fichiers : montre un fichier dans l'Explorateur de Windows (ou le Finder). */
  montrerFichier: (chemin) => ipcRenderer.invoke('six:montrer-fichier', chemin),
  ouvrirDossier: (chemin) => ipcRenderer.invoke('six:ouvrir-dossier', chemin),
  /** Cosinus : sélecteur de dossier de l'ordinateur ; renvoie le chemin choisi, ou null. */
  choisirDossier: () => ipcRenderer.invoke('six:choisir-dossier'),
  ouvrirVSCode: (dossier) => ipcRenderer.invoke('six:ouvrir-vscode', dossier),
  // Menu clic droit de l'explorateur de Cosinus : un fichier ou dossier dans son application, VS Code ou un terminal.
  ouvrirElement: (chemin, avec) => ipcRenderer.invoke('six:ouvrir-element', chemin, avec),
  // Discussion du téléphone traitée en arrière-plan (fenêtre cachée) ; « travailleur » : cette page en est une.
  travailArrierePlan: (chemin) => ipcRenderer.invoke('six:travail-arriere-plan', chemin),
  travailleur: process.argv.includes('--six-travailleur'),
  /** Chemin complet d'un fichier glissé, collé ou choisi (affiché sur la carte de la pièce jointe). */
  cheminFichier: (fichier) => {
    try {
      return webUtils.getPathForFile(fichier) || '';
    } catch {
      return '';
    }
  },
  /** Mises à jour de l'app de bureau : bouton du volet gauche (télécharger au clic, puis redémarrer). */
  miseAJour: {
    etat: () => ipcRenderer.invoke('six:mise-a-jour', 'etat'),
    telecharger: () => ipcRenderer.invoke('six:mise-a-jour', 'telecharger'),
    installer: () => ipcRenderer.invoke('six:mise-a-jour', 'installer'),
    surEtat: (rappel) => {
      const f = (_e, etat) => rappel(etat);
      ipcRenderer.on('six:mise-a-jour', f);
      return () => ipcRenderer.removeListener('six:mise-a-jour', f);
    },
  },
  /** État de Cosinus pour la barre du haut (volet ouvert). */
  signaler: (etat) => ipcRenderer.invoke('six:app-etat', etat),
  /** Connexion Google ou Apple dans le navigateur de l'ordinateur ; renvoie le lien six://auth du retour. */
  connexion: {
    ouvrir: (url) => ipcRenderer.invoke('six:connexion', url),
    premierPlan: () => ipcRenderer.invoke('six:premier-plan'),
  },
  /** Demandes d'accord affichées dans la conversation (boutons Autoriser / Refuser). */
  accord: {
    surDemande: (rappel) => {
      const f = (_e, d) => rappel(d);
      ipcRenderer.on('six:accord-conversation', f);
      return () => ipcRenderer.removeListener('six:accord-conversation', f);
    },
    recu: (id) => ipcRenderer.invoke('six:accord-recu', id),
    repondre: (id, choix) => ipcRenderer.invoke('six:accord-conversation', id, choix),
  },
  /** Réglages de l'application de bureau (lire, lancement au démarrage, garder éveillé). */
  reglages: (commande) => ipcRenderer.invoke('six:reglages-bureau', commande),
  /** Terminal de Cosinus (PowerShell sous Windows), ouvert dans le dossier de la discussion. */
  terminal: {
    piloter: (commande) => ipcRenderer.invoke('six:terminal', commande),
    /** Sortie, invite prête (« pret », avec le dossier courant) ou fin du shell. */
    surEvenement: (rappel) => {
      const f = (_e, evenement) => rappel(evenement);
      ipcRenderer.on('six:terminal', f);
      return () => ipcRenderer.removeListener('six:terminal', f);
    },
    /** Commandes lancées par Six (outil executer_commande) : début, sortie, fin — affichées en lecture seule. */
    surSix: (rappel) => {
      const f = (_e, evenement) => rappel(evenement);
      ipcRenderer.on('six:terminal-six', f);
      return () => ipcRenderer.removeListener('six:terminal-six', f);
    },
  },
  /**
   * Moteur d'agent de l'app de bureau (le corps ici, le cerveau en ligne par le serveur de Six) : mêmes événements
   * que l'agent en ligne (étape, action, plan, fin, erreur).
   */
  agent: {
    disponible: () => ipcRenderer.invoke('six:agent', { action: 'disponible' }),
    lancer: (demande) => ipcRenderer.invoke('six:agent', { ...demande, action: 'lancer' }),
    arreter: (id) => ipcRenderer.invoke('six:agent', { action: 'arreter', id }),
    /** Message envoyé pendant la tâche : lu par Six entre deux étapes (vrai s'il l'a reçu). */
    ajouter: (id, texte, images) =>
      ipcRenderer.invoke('six:agent', { action: 'ajouter', id, texte, images }),
    surEvenement: (rappel) => {
      const f = (_e, m) => rappel(m);
      ipcRenderer.on('six:agent', f);
      return () => ipcRenderer.removeListener('six:agent', f);
    },
  },
  /**
   * Micro : la personne vient de cliquer « Autoriser » sur la carte des autorisations de Six ; c'est son accord, retenu
   * pour toujours (sans seconde carte « Autoriser Six à utiliser le microphone ? »).
   */
  micro: {
    autoriser: () => ipcRenderer.invoke('six:micro-autoriser'),
  },
  /** Contrôle de l'ordinateur par l'agent (accords demandés à la personne par l'app de bureau). */
  ordinateur: {
    piloter: (commande) => ipcRenderer.invoke('six:ordinateur', commande),
  },
  navigateur: {
    /** Discussion affichée (« chat:… » ou « cosinus:… ») : ses propres onglets et son propre profil. */
    contexte: (contexte) => piloter({ action: 'contexte', contexte }),
    /** Premier message d'une discussion : son brouillon de navigation (« …:nouvelle ») devient le sien. */
    adopter: (de, vers) => piloter({ action: 'contexte-adopter', de, vers }),
    afficher: (bornes) => piloter({ action: 'afficher', bornes }),
    cacher: () => piloter({ action: 'cacher' }),
    /** Image (data URL) de l'onglet affiché, ou null. */
    capture: () => piloter({ action: 'capture' }),
    /** Sélection en direct dans la page : attend un clic sur un élément ; renvoie sa description (ou null). */
    selectionner: () => piloter({ action: 'selectionner' }),
    /** Fin de la sélection : retire le cadre et les numéros posés sur la page. */
    finSelection: () => piloter({ action: 'selection-fin' }),
    /** Barre de saisie posée par-dessus le site (couche flottant.html) : place, état, et ses actions. */
    flottant: (bornes, etat) => piloter({ action: 'flottant', bornes, etat }),
    cacherFlottant: () => piloter({ action: 'flottant-cacher' }),
    surFlottant: (rappel) => {
      const f = (_e, m) => rappel(m);
      ipcRenderer.on('six:flottant-message', f);
      return () => ipcRenderer.removeListener('six:flottant-message', f);
    },
    ouvrir: (url) => piloter({ action: 'ouvrir', url }),
    retour: () => piloter({ action: 'retour' }),
    avant: () => piloter({ action: 'avant' }),
    recharger: () => piloter({ action: 'recharger' }),
    etat: () => piloter({ action: 'etat' }),
    nouvelOnglet: (url) => piloter({ action: 'onglet-nouveau', url }),
    choisirOnglet: (id) => piloter({ action: 'onglet-choisir', id }),
    fermerOnglet: (id) => piloter({ action: 'onglet-fermer', id }),
    rechercher: (texte, options) => piloter({ action: 'rechercher', texte, ...(options ?? {}) }),
    arreterRecherche: () => piloter({ action: 'arreter-recherche' }),
    zoom: (sens) => piloter({ action: 'zoom', sens }),
    /** « Ouvrir un fichier… » : PDF, Word, Excel, images de l'ordinateur, choisis par la personne. */
    ouvrirFichier: () => piloter({ action: 'ouvrir-fichier' }),
    menu: (x, y) => piloter({ action: 'menu', x, y }),
    /** Six en ligne pilote l'onglet affiché (ouvrir, observer, cliquer, remplir…) ; renvoie l'observation. */
    agent: (geste) => piloter({ ...geste, action: 'agent' }),
    /** Onglets ouverts et onglet actif. */
    surOnglets: (rappel) => {
      const f = (_e, etat) => rappel(etat);
      ipcRenderer.on('six:navigateur-onglets', f);
      return () => ipcRenderer.removeListener('six:navigateur-onglets', f);
    },
    /** Commandes venues du menu ⋯ ou du clavier (rechercher, historique). */
    surCommande: (rappel) => {
      const f = (_e, c) => rappel(c);
      ipcRenderer.on('six:navigateur-commande', f);
      return () => ipcRenderer.removeListener('six:navigateur-commande', f);
    },
    /** Résultat de la recherche dans la page. */
    surRecherche: (rappel) => {
      const f = (_e, r) => rappel(r);
      ipcRenderer.on('six:navigateur-recherche', f);
      return () => ipcRenderer.removeListener('six:navigateur-recherche', f);
    },
    /** Abonnement aux changements (adresse, titre, chargement) ; renvoie de quoi se désabonner. */
    surEtat: (rappel) => {
      const f = (_e, etat) => rappel(etat);
      ipcRenderer.on('six:navigateur-etat', f);
      return () => ipcRenderer.removeListener('six:navigateur-etat', f);
    },
  },
});
