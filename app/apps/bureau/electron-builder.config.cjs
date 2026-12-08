'use strict';
/**
 * Emballage de l'app de bureau en .exe (construire-exe.mjs) : exactement le code lancé par `electron .`, rien de
 * réécrit. L'installateur est produit sur l'ordinateur (dist/), jamais envoyé sur GitHub.
 */
const path = require('node:path');

module.exports = {
  appId: 'com.six.app', // même identifiant que app.setAppUserModelId (main.cjs)
  productName: 'Six',
  // Nom du paquet dans le .exe : dossier d'installation « Programs\six » (au lieu de « @sixbureau »).
  extraMetadata: { name: 'six' },
  copyright: 'Six',
  directories: { output: 'dist' },
  // Le moteur Electron déjà installé (node_modules/electron) : pas de second téléchargement.
  electronDist: path.join(__dirname, 'node_modules', 'electron', 'dist'),
  npmRebuild: false, // aucun module natif à recompiler
  files: [
    '*.cjs',
    '*.html',
    '*.css',
    '*.js',
    '*.ps1',
    'package.json',
    '!*.test.cjs',
    '!electron-builder.config.cjs',
    '!construire-exe.mjs',
  ],
  // Lancés comme des programmes : ils doivent rester des fichiers ordinaires, hors de l'archive app.asar.
  asarUnpack: ['*.ps1', 'node_modules/@anthropic-ai/**'],
  extraResources: [
    { from: '.construction/racine-projet.json', to: 'racine-projet.json' },
    // Programme du SDK de Claude (moteur d'agent local) : paquet de la plateforme, que pnpm range à part.
    { from: '.construction/claude', to: 'claude' },
  ],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: path.join(__dirname, '..', '..', '..', 'windows', 'Six.Windows', 'Assets', 'six.ico'),
  },
  nsis: {
    oneClick: true,
    perMachine: false, // installé pour la personne, sans droits d'administrateur
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Six',
    artifactName: 'Six-Setup-${version}.${ext}',
  },
};
