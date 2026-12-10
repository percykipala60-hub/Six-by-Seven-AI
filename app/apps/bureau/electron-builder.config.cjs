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
    'icone.ico',
    'six-512.png',
    'package.json',
    '!*.test.cjs',
    '!electron-builder.config.cjs',
    '!construire-exe.mjs',
    '!paquet-code.mjs',
    // Jamais le programme du SDK dans le code de Six (il est emporté à part, resources/claude) : selon l'installation
    // de pnpm, le paquet de la plateforme peut se trouver dans node_modules (constaté sur GitHub : 166 Mo).
    '!**/node_modules/@anthropic-ai/claude-agent-sdk-*/**',
    '!**/node_modules/**/*.exe',
  ],
  // Mises à jour légères (mise-a-jour.cjs, appliquer-code.ps1) : app.asar est remplacé par une version plus récente.
  // Ne jamais activer le fusible d'Electron EnableEmbeddedAsarIntegrityValidation (désactivé par défaut) : avec lui,
  // un app.asar remplacé ne se lancerait plus.
  // Lancés comme des programmes : ils doivent rester des fichiers ordinaires, hors de l'archive app.asar.
  asarUnpack: ['*.ps1', 'node_modules/@anthropic-ai/**'],
  // SIX_CODE_SEUL (GitHub, .github/workflows/bureau-code.yml) : seul le code de Six est construit, pour le paquet de
  // mise à jour (paquet-code.mjs) ; le programme du SDK et le chemin du projet restent ceux de l'installateur.
  extraResources: process.env.SIX_CODE_SEUL
    ? []
    : [
        { from: '.construction/racine-projet.json', to: 'racine-projet.json' },
        // Programme du SDK de Claude (moteur d'agent local) : paquet de la plateforme, que pnpm range à part.
        { from: '.construction/claude', to: 'claude' },
      ],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: path.join(__dirname, '..', '..', '..', 'windows', 'Six.Windows', 'Assets', 'six.ico'),
  },
  // Installateur comme les autres applications Windows : assistant en français (pour moi seulement ou pour tous,
  // dossier au choix), Six dans le menu Démarrer (à épingler à la barre des tâches) et sur le Bureau, désinstallation
  // depuis Paramètres > Applications. Une nouvelle version s'installe par-dessus l'ancienne.
  nsis: {
    oneClick: false,
    perMachine: false, // proposé « pour moi seulement » (sans droits d'administrateur) ou « pour tous »
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    menuCategory: false,
    shortcutName: 'Six',
    uninstallDisplayName: 'Six',
    runAfterFinish: true,
    deleteAppDataOnUninstall: false, // les données (connexion, environnements) restent après une désinstallation
    installerIcon: path.join(
      __dirname,
      '..',
      '..',
      '..',
      'windows',
      'Six.Windows',
      'Assets',
      'six.ico',
    ),
    uninstallerIcon: path.join(
      __dirname,
      '..',
      '..',
      '..',
      'windows',
      'Six.Windows',
      'Assets',
      'six.ico',
    ),
    // Page « Scripts de Six » (les garder ou non, et où), après le choix du dossier d'installation.
    include: path.join(__dirname, 'installateur.nsh'),
    installerLanguages: ['fr_FR'],
    language: '1036',
    multiLanguageInstaller: false,
    artifactName: 'Six-Setup-${version}.${ext}',
  },
};
