'use strict';
/**
 * Six — application de bureau.
 *
 * La fenêtre charge Six en ligne par défaut. SIX_URL permet de viser un serveur de développement.
 * Dans Cosinus, le volet « navigateur » est un vrai navigateur Chromium (WebContentsView) posé exactement sur la zone
 * de la page : tous les sites s'affichent (aucun refus d'affichage intégré), nets, fluides, avec le vrai curseur.
 *
 * Sécurité :
 * - l'app et le navigateur sont séparés : le navigateur a son propre profil (persist:cosinus, connexions gardées),
 *   aucun accès à Node ni aux fichiers, aucune autorisation (caméra, micro, position…) ni téléchargement par défaut ;
 * - seule la page de l'app (même origine que SIX_URL) peut le piloter, par quelques commandes (preload.cjs) ;
 * - la fenêtre de l'app ne quitte jamais son origine : les liens externes s'ouvrent dans le navigateur par défaut.
 *
 * Connexion Google ou Apple : elle s'ouvre dans le navigateur de l'ordinateur ; la page /connexion/retour renvoie
 * ensuite vers l'app par un lien six://auth (protocole « six » enregistré pour cet utilisateur au lancement), que
 * l'app transmet à la page de Six pour terminer la connexion.
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { spawn } = require('node:child_process');
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  shell,
  Menu,
  dialog,
  powerSaveBlocker,
  protocol,
  screen,
  session,
  Tray,
} = require('electron');
const { creerEspaceLocal } = require('./fichiers.cjs');
const { creerNavigateur } = require('./navigateur.cjs');
const { creerOrdinateur } = require('./ordinateur.cjs');
const { creerTerminaux } = require('./terminal.cjs');
const { lireReglageScripts, creerAgent } = require('./agent.cjs');
const { creerMiseAJour, sourceMiseAJour, sourceCodeMiseAJour } = require('./mise-a-jour.cjs');
const { SCRIPT_CALME, creerSiteAJour } = require('./site-a-jour.cjs');

/*
 * Les sites voient un Chrome ordinaire. La marque d'origine (« Electron/… » et le nom de l'app) faisait prendre le
 * navigateur de Six pour un robot : Google, Cloudflare et d'autres réclamaient « Confirmez que vous n'êtes pas un
 * robot » à chaque fois (12/12). Toutes les sessions (onglets, profils) reprennent cette marque.
 */
app.userAgentFallback = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;

/** Hauteur de la barre du haut de Six (barre.html), au-dessus de l'app. */
const BARRE = 40;

const URL_APP = process.env.SIX_URL || 'https://app.sixbysevenai.com/cosinus';
const ORIGINE_APP = new URL(URL_APP).origin;
// Espace de travail local : le site (en ligne) lit les dossiers de l'ordinateur par six-espace:// (fichiers.cjs).
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'six-espace',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
let espaceLocal = null;
// Windows : nom de l'app sur ses notifications (en développement, Windows exige le chemin de l'exécutable).
if (process.platform === 'win32')
  app.setAppUserModelId(app.isPackaged ? 'com.six.app' : process.execPath);
// Le .exe et `electron .` sont la même app : mêmes données (connexion, profils, environnements, accords), dans le
// dossier de `electron .` (%APPDATA%\@six\bureau), au lieu d'un dossier « Six » à part pour le .exe.
if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), '@six', 'bureau'));
const instancePrincipale = app.requestSingleInstanceLock();
const profils = instancePrincipale ? require('./profils.cjs').preparerProfils(ORIGINE_APP) : null;
// ---------- Accord du micro ----------
// Donné une fois pour toute l'app (03/12 : il était redemandé à chaque discussion / relance) : « Toujours » est
// gardé sur l'ordinateur, « Une fois » vaut jusqu'à la fermeture de l'app (fichier six-micro.json).
const fichierMicro = () => path.join(app.getPath('userData'), 'six-micro.json');
let microSession = false;
function microAutorise() {
  if (microSession) return true;
  try {
    return JSON.parse(readFileSync(fichierMicro(), 'utf8')).micro === 'toujours';
  } catch {
    return false;
  }
}
function retenirMicro(choix) {
  if (choix !== 'toujours' && choix !== 'une-fois') return;
  microSession = true;
  if (choix === 'toujours') {
    try {
      writeFileSync(fichierMicro(), JSON.stringify({ micro: 'toujours' }));
    } catch {
      /* dossier de l'app en lecture seule : l'accord vaut jusqu'à la fermeture */
    }
  }
}

let moteurVocal = null;
const URL_VOIX = 'http://127.0.0.1:8765';
const LANGUES_VOIX = new Set(['fr', 'en', 'es', 'de', 'zh', 'ln', 'sw', 'auto']);

/**
 * Dossier du projet Six (moteur vocal local dans .local-tools). Lancé avec `electron .` : trois dossiers au-dessus.
 * Dans le .exe construit sur cet ordinateur : le chemin noté à la construction (resources/racine-projet.json).
 */
function racineProjet() {
  if (!app.isPackaged) return path.resolve(__dirname, '../../..');
  try {
    const r = JSON.parse(
      readFileSync(path.join(process.resourcesPath, 'racine-projet.json'), 'utf8'),
    ).racine;
    return typeof r === 'string' && path.isAbsolute(r) ? r : null;
  } catch {
    return null;
  }
}

async function demarrerMoteurVocal() {
  const racine = racineProjet();
  if (!racine) return;
  const python = path.join(racine, '.local-tools/voice/Scripts/python.exe');
  if (!existsSync(python)) return;
  try {
    const res = await fetch(`${URL_VOIX}/health`, { signal: AbortSignal.timeout(1500) });
    if (res.ok) return;
  } catch {
    /* Le moteur n'est pas encore démarré. */
  }
  const lance = spawn(python, [path.join(racine, 'app/scripts/transcription-locale.py')], {
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, HF_HOME: path.join(racine, '.local-tools/models') },
  });
  moteurVocal = lance;
  moteurVocalLance = Date.now();
  const oublier = () => {
    if (moteurVocal === lance) moteurVocal = null;
  };
  lance.on('error', oublier);
  lance.on('exit', oublier);
}
let moteurVocalLance = 0;
/**
 * Le moteur vocal ne répond pas : relancé s'il s'est arrêté, ou s'il est figé depuis plus de 3 minutes (12/12 :
 * figé au chargement, la dictée ne marchait plus jusqu'au prochain démarrage de Six).
 */
function reparerMoteurVocal() {
  if (moteurVocal && Date.now() - moteurVocalLance < 180_000) return;
  if (moteurVocal) {
    try {
      moteurVocal.kill();
    } catch {
      /* déjà arrêté */
    }
    moteurVocal = null;
  }
  void demarrerMoteurVocal();
}
// ---------- Six reste ouvert dans la zone de notification (comme Claude) ----------
// Fermer la fenêtre la cache : Six continue (tâches en cours, accords, pastille) et revient par son icône près de
// l'horloge. Seul « Quitter Six » (menu de l'icône) arrête l'app.
let quitter = false;
/** @type {Tray | null} */
let icone = null;
function montrerFenetre() {
  if (!fenetre) {
    creerFenetre();
    return;
  }
  if (fenetre.isMinimized()) fenetre.restore();
  fenetre.show();
  fenetre.focus();
}
/** Forfait et limites lus dans la page de Six (window.sixEtatForfait, PontBureau.tsx), gardés pour le menu. */
let etatForfait = null;
let etatForfaitLu = 0;
async function lireEtatForfait() {
  if (!appli) return;
  const e = await Promise.race([
    appli.webContents
      .executeJavaScript('window.sixEtatForfait ? window.sixEtatForfait() : null')
      .catch(() => null),
    new Promise((r) => setTimeout(() => r(null), 3000)),
  ]);
  if (e && typeof e === 'object') {
    etatForfait = e;
    etatForfaitLu = Date.now();
  }
}
/** « 8 déc., 23:50 ». */
function dateCourte(ms) {
  const d = new Date(ms);
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
function ilYA(ms) {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return 'Mis à jour à l’instant';
  if (min < 60) return `Mis à jour il y a ${min} min`;
  return `Mis à jour il y a ${Math.floor(min / 60)} h`;
}
/** Lignes du forfait, comme le menu de Claude (grisées : à lire, pas à cliquer). */
function lignesForfait() {
  const e = etatForfait;
  const info = (label) => ({ label, enabled: false });
  if (!e) return [info('Forfait : ouvrez Six pour le lire')];
  if (!e.connecte) return [info('Non connecté')];
  const l = [info(`Forfait ${e.forfait}`)];
  if (e.sansLimite) l.push(info('Sans limite pour le moment'));
  else {
    if (e.session)
      l.push(
        info(
          `Limite des 5 heures : ${e.session.part} %${e.session.fin ? ` · remise à zéro le ${dateCourte(e.session.fin)}` : ''}`,
        ),
      );
    if (e.semaine)
      l.push(
        info(
          `Chaque semaine · tous les modèles : ${e.semaine.part} % · remise à zéro le ${dateCourte(e.semaine.fin)}`,
        ),
      );
  }
  if (etatForfaitLu) l.push(info(ilYA(etatForfaitLu)));
  return l;
}
/** Fenêtre recentrée sur l'écran principal, à sa taille de départ (perdue hors de l'écran, trop petite…). */
function reinitialiserPosition() {
  montrerFenetre();
  if (!fenetre) return;
  if (fenetre.isMaximized()) fenetre.unmaximize();
  const zone = screen.getPrimaryDisplay().workArea;
  const largeur = Math.min(1440, zone.width - 40);
  const hauteur = Math.min(900, zone.height - 40);
  fenetre.setBounds({
    x: zone.x + Math.round((zone.width - largeur) / 2),
    y: zone.y + Math.round((zone.height - hauteur) / 2),
    width: largeur,
    height: hauteur,
  });
}
/** Menu de l'icône : nouvelle discussion dans l'espace ouvert (Chat ou Cosinus), sinon dans Chat. */
function nouvelleDiscussion() {
  montrerFenetre();
  const chemin = cheminApp();
  if (chemin.startsWith('/chat') || chemin.startsWith('/cosinus')) versApp({ type: 'nouvelle' });
  else versApp({ type: 'aller', chemin: '/chat' });
}
/** Menu de l'icône : la page « Envoyer un avis » (note en étoiles, message facultatif ; table avis de Supabase). */
function envoyerAvis() {
  montrerFenetre();
  versApp({ type: 'aller', chemin: '/avis' });
}
function menuIcone() {
  return Menu.buildFromTemplate([
    { label: 'Ouvrir Six', click: montrerFenetre },
    { label: 'Nouvelle discussion', click: nouvelleDiscussion },
    { label: 'Envoyer un avis', click: envoyerAvis },
    { label: 'Réinitialiser la position de la fenêtre', click: reinitialiserPosition },
    { type: 'separator' },
    ...lignesForfait(),
    { type: 'separator' },
    ...lignesMiseAJour(),
    {
      label: 'Redémarrer Six',
      click: () => {
        quitter = true;
        app.relaunch();
        app.quit();
      },
    },
    {
      label: 'Quitter Six',
      click: () => {
        quitter = true;
        app.quit();
      },
    },
  ]);
}
// ---------- Mises à jour du .exe (mise-a-jour.cjs) ----------
// Six regarde s'il existe une version plus récente ; le bouton du volet gauche (et ce menu) la télécharge au clic,
// puis « Redémarrer » l'installe. Seulement dans le .exe : lancé avec `electron .`, le code est déjà le dernier.
// D'habitude seul le code de Six change (quelques Mo, depuis GitHub) : appliquer-code.ps1 le remplace une fois Six
// fermé ; Electron et le SDK restent. Quand le socle change, c'est l'installateur complet.
/** @type {ReturnType<typeof creerMiseAJour> | null} */
let miseAJour = null;
/** Lancé par la mise à jour en silence (« --six-cache ») : la fenêtre reste cachée jusqu'au clic sur l'icône. */
const demarrageCache = process.argv.includes('--six-cache');
function demarrerMisesAJour() {
  if (!app.isPackaged || miseAJour) return;
  // Dossier général de Six (pas celui du compte connecté, qui change avec le profil).
  const donnees = path.join(app.getPath('appData'), '@six', 'bureau');
  miseAJour = creerMiseAJour({
    versionActuelle: app.getVersion(),
    dossierDonnees: donnees,
    source: () => sourceMiseAJour(donnees, racineProjet()),
    sourceCode: sourceCodeMiseAJour,
    // Socle installé : ce que le code d'une mise à jour légère doit retrouver tel quel.
    socle: {
      electron: process.versions.electron,
      sdk: require('./package.json').dependencies['@anthropic-ai/claude-agent-sdk'],
    },
    codePossible: dossierCodeModifiable,
    surEtat: (e) => {
      appli?.webContents.send('six:mise-a-jour', e);
      if (e.etat === 'prete') installerSiCache();
    },
  });
  setTimeout(() => void miseAJour?.verifier(), 8000);
  setInterval(() => void miseAJour?.verifier(), 4 * 3600_000);
}
/** Retour sur la fenêtre de Six : nouvelle vérification (au plus une fois par quart d'heure), sans attendre 4 h. */
let derniereVerification = 0;
function verifierAuRetour() {
  if (!miseAJour || Date.now() - derniereVerification < 15 * 60_000) return;
  derniereVerification = Date.now();
  void miseAJour.verifier();
}
/**
 * Le code de Six peut-il être remplacé ici ? Oui si Six est installé « pour moi seulement » (dossier de l'utilisateur) ;
 * installé « pour tous » (Program Files), il faut l'installateur complet, qui demande les droits.
 */
function dossierCodeModifiable() {
  const essai = path.join(process.resourcesPath, `.essai-maj-${process.pid}`);
  try {
    writeFileSync(essai, '');
    rmSync(essai, { force: true });
    return true;
  } catch {
    return false;
  }
}
/**
 * Mise à jour du code : appliquer-code.ps1 (copié à côté de l'archive : l'original est dans le dossier remplacé)
 * attend la fermeture de Six, remplace app.asar et app.asar.unpacked, puis relance Six (caché si `cache`).
 */
/** Lanceur de PowerShell sans fenêtre (wscript n'a pas de console) : la commande arrive encodée par l'environnement. */
const LANCEUR_CACHE = `' Lance PowerShell cache des le depart (aucune fenetre, meme un instant).
Set s = CreateObject("WScript.Shell")
c = s.Environment("Process")("SIX_PS_CMD64")
If Len(c) > 0 Then s.Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand " & c, 0, False
`;

/**
 * Lance PowerShell pour qu'il continue une fois Six fermé (mises à jour), sans aucune fenêtre. Ni « detached » :
 * PowerShell 5.1 lancé sans console s'arrête aussitôt ; ni un enfant ordinaire : il est arrêté avec Six ; ni
 * `cmd /c start` : il marche, mais une fenêtre du Terminal apparaît un instant (vu le 12/12). wscript (sans console)
 * lance PowerShell caché dès le départ (vérifié : aucune fenêtre, script exécuté après la fermeture de Six). La
 * commande passe encodée (Base64) et les chemins par l'environnement : rien n'est interprété.
 */
function powershellApresSix(commande, env) {
  const dossier = path.join(app.getPath('userData'), 'mises-a-jour');
  mkdirSync(dossier, { recursive: true });
  const lanceur = path.join(dossier, 'lancer-cache.vbs');
  writeFileSync(lanceur, LANCEUR_CACHE);
  spawn('wscript.exe', ['//B', '//Nologo', lanceur], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      ...env,
      SIX_PS_CMD64: Buffer.from(commande, 'utf16le').toString('base64'),
    },
  }).unref();
}
function lancerMiseAJourCode(archive, cache) {
  const script = path.join(path.dirname(archive), 'appliquer-code.ps1');
  copyFileSync(
    path.join(__dirname, 'appliquer-code.ps1').replace('app.asar', 'app.asar.unpacked'),
    script,
  );
  powershellApresSix(
    `. $env:SIX_MAJ_SCRIPT -Processus $env:SIX_MAJ_PROCESSUS -Archive $env:SIX_MAJ_ARCHIVE -Ressources $env:SIX_MAJ_RESSOURCES -App $env:SIX_MAJ_APP${cache ? ' -Cache' : ''}`,
    {
      SIX_MAJ_SCRIPT: script,
      SIX_MAJ_PROCESSUS: String(process.pid),
      SIX_MAJ_ARCHIVE: archive,
      SIX_MAJ_RESSOURCES: process.resourcesPath,
      SIX_MAJ_APP: process.execPath,
    },
  );
}
/** Installe la mise à jour prête (code seul, ou installateur complet en silence), puis quitte ; Six se rouvre. */
function installerMiseAJour() {
  const pret = miseAJour?.pret();
  if (!pret) return false;
  if (pret.type === 'code') lancerMiseAJourCode(pret.fichier, false);
  else
    spawn(pret.fichier, ['--updated', '/S', '--force-run'], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  quitter = true;
  app.quit();
  return true;
}
/** Six n'est pas à l'écran (fenêtre fermée, resté près de l'horloge). */
const fenetreCachee = () => !fenetre || !fenetre.isVisible();
/**
 * Mise à jour prête et Six caché : installée tout de suite, sans rien demander ; Six repart caché près de l'horloge
 * et la nouvelle version est là à la prochaine ouverture. Jamais pendant une tâche de Six (réessayé une minute
 * plus tard). Six à l'écran : c'est le bouton « Redémarrer » qui la propose.
 */
let attenteInstallation = null;
function installerSiCache() {
  clearTimeout(attenteInstallation);
  attenteInstallation = setTimeout(() => {
    if (!fenetreCachee() || !miseAJour?.pret()) return;
    if (agent.occupe() || compact) return installerSiCache();
    const pret = miseAJour.pret();
    if (pret.type === 'code') {
      lancerMiseAJourCode(pret.fichier, true);
      quitter = true;
      app.quit();
      return;
    }
    const fichier = pret.fichier;
    // PowerShell attend la fin de l'installation, puis relance Six caché (chemins passés à part, jamais dans la
    // commande).
    powershellApresSix(
      "Start-Process -FilePath $env:SIX_MAJ_INSTALLATEUR -ArgumentList '--updated','/S' -Wait; Start-Process -FilePath $env:SIX_MAJ_APP -ArgumentList '--six-cache'",
      { SIX_MAJ_INSTALLATEUR: fichier, SIX_MAJ_APP: process.execPath },
    );
    quitter = true;
    app.quit();
  }, 60_000);
}
function lignesMiseAJour() {
  const e = miseAJour?.etat();
  if (!e || e.etat === 'aucune') return [];
  if (e.etat === 'prete')
    return [
      { label: `Redémarrer pour mettre à jour (${e.version})`, click: installerMiseAJour },
      { type: 'separator' },
    ];
  if (e.etat === 'telechargement')
    return [
      { label: `Téléchargement de la mise à jour : ${e.progres ?? 0} %`, enabled: false },
      { type: 'separator' },
    ];
  return [
    {
      label: `${e.etat === 'erreur' ? 'Réessayer de télécharger' : 'Télécharger la mise à jour'} (${e.version})`,
      click: () => void miseAJour?.telecharger(),
    },
    { type: 'separator' },
  ];
}
function creerIcone() {
  if (icone) return;
  icone = new Tray(path.join(__dirname, 'icone.ico'));
  icone.setToolTip('Six');
  icone.on('click', montrerFenetre);
  // Clic droit : le menu s'ouvre tout de suite, comme pour les autres apps (12/12 : il attendait jusqu'à 3 s la
  // lecture du forfait, on cliquait plusieurs fois). Le forfait affiché est le dernier lu, relu chaque minute en fond.
  icone.on('right-click', () => {
    icone?.popUpContextMenu(menuIcone());
    void lireEtatForfait();
  });
  void lireEtatForfait();
  setInterval(() => void lireEtatForfait(), 60_000).unref?.();
}
/** Première fois que la fenêtre se cache : une bulle dit où Six est resté (une seule fois). */
function prevenirArrierePlan() {
  const fichier = path.join(app.getPath('userData'), 'six-arriere-plan.json');
  if (existsSync(fichier)) return;
  try {
    writeFileSync(fichier, JSON.stringify({ prevenu: true }));
  } catch {
    /* sans fichier : la bulle reviendra */
  }
  icone?.displayBalloon({
    iconType: 'info',
    title: 'Six reste ouvert',
    content:
      'Six continue en arrière-plan. Retrouvez-le près de l’horloge ; « Quitter Six » l’arrête complètement.',
  });
}

/** La mémoire de la page (thème, discussions, réglages…) écrite sur le disque tout de suite, pas plus tard. */
function ecrireMemoireLocale() {
  try {
    session.defaultSession.flushStorageData();
  } catch {
    /* rien à écrire */
  }
}

app.on('before-quit', () => {
  ecrireMemoireLocale();
  quitter = true;
  agent.fermer();
  terminaux.toutFermer();
  moteurVocal?.kill();
  ordinateur.arreter();
});

/** @type {BrowserWindow | null} */
let fenetre = null;
/** L'app Six elle-même, sous la barre du haut. @type {WebContentsView | null} */
let appli = null;
/** Ordinateur gardé éveillé (Réglages → Application de bureau) : identifiant du blocage de veille, ou null. */
let eveil = null;
/** Ce que l'app signale à la barre (volet ouvert, espace Cosinus). */
let etatApp = { volet: null, terminal: false, cosinus: false, connecte: false, voletX: null };
/** Derniers onglets du navigateur, pour la barre du haut. */
let ongletsBarre = { actif: 0, onglets: [] };
/**
 * Panneaux ouverts en onglets au-dessus du volet (navigateur, fichiers, terminal), dans l'ordre d'ouverture, et le
 * dernier affiché (rouvert par le bouton du volet). Oubliés en quittant Cosinus ou Chat.
 */
let panneauxOuverts = [];
let dernierPanneau = null;
/** Couleurs du thème de l'app, reprises par la barre et les boutons Windows. */
let theme = null;
const fichierTheme = () => path.join(app.getPath('userData'), 'six-theme-fenetre.json');
/** Couleurs du dernier thème (clair, sombre…), ou null au tout premier lancement. */
function themeGarde() {
  try {
    const t = JSON.parse(readFileSync(fichierTheme(), 'utf8'));
    return t && typeof t.fond === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(t.fond)
      ? t
      : null;
  } catch {
    return null;
  }
}

const web = (u) => {
  try {
    const p = new URL(u).protocol;
    return p === 'https:' || p === 'http:';
  } catch {
    return false;
  }
};

/**
 * Fenêtres cachées qui traitent une discussion écrite depuis le téléphone, sans l'ouvrir devant la personne
 * (webContents → discussion). Elles ont les mêmes droits que la page de l'app (même origine, même preload).
 */
const travailleurs = new Map();
const TRAVAIL_MAX_MS = 20 * 60_000;

function travailArrierePlan(chemin) {
  if (typeof chemin !== 'string' || !/^\/cosinus\?c=[\w-]{1,80}$/.test(chemin)) return false;
  for (const c of travailleurs.values()) if (c === chemin) return true;
  const f = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: ['--six-profils-v1', '--six-travailleur'],
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });
  const wc = f.webContents;
  travailleurs.set(wc, chemin);
  const fermer = () => {
    travailleurs.delete(wc);
    if (!f.isDestroyed()) f.destroy();
  };
  setTimeout(fermer, TRAVAIL_MAX_MS);
  wc.on('will-navigate', (e, u) => {
    if (new URL(u).origin !== ORIGINE_APP) e.preventDefault();
  });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  f.on('closed', () => travailleurs.delete(wc));
  void wc.loadURL(ORIGINE_APP + chemin);
  return true;
}

/** Le message vient-il bien de la page de l'app (et pas d'un site ouvert dans le navigateur) ? */
function depuisApp(evenement) {
  try {
    return (
      fenetre !== null &&
      appli !== null &&
      (evenement.sender === appli.webContents || travailleurs.has(evenement.sender)) &&
      new URL(evenement.senderFrame?.url ?? '').origin === ORIGINE_APP
    );
  } catch {
    return false;
  }
}

// Navigateur de Cosinus (onglets, menu ⋯) : navigateur.cjs.
const navigateur = creerNavigateur({
  fenetre: () => fenetre,
  appli: () => appli,
  barre: BARRE,
  depuisApp,
  // Onglets du navigateur aussi dans la barre du haut (au-dessus du volet de droite).
  surOnglets: (e) => {
    ongletsBarre = e;
    fenetre?.webContents.send('six:barre-onglets', e);
  },
});

// Contrôle de l'ordinateur par l'agent de Six (accords, interdits et arrêt d'urgence : ordinateur.cjs).
const ordinateur = creerOrdinateur({
  fenetre: () => fenetre,
  demander: demanderAccord,
  stockage: path.join(app.getPath('userData'), 'six-autorisations.json'),
  // Commandes de Six (début, sortie au fil de l'eau, fin) vers l'onglet « Six » du terminal interne de l'app.
  diffuserCommande: (e) => appli?.webContents.send('six:terminal-six', e),
});

/**
 * Scripts de Six (les programmes qu'il écrit pour fabriquer un résultat) : les garder ou non, et où, choisi sur la page
 * « Scripts de Six » de l'installateur (installateur.nsh, HKCU\Software\Six). Relu à chaque tâche. Sans choix (app
 * lancée avec `electron .`, ancienne installation) : gardés dans Documents\Six\Scripts de Six.
 */
function reglageScripts() {
  const parDefaut = {
    garder: true,
    dossier: path.join(app.getPath('documents'), 'Six', 'Scripts de Six'),
  };
  if (process.platform !== 'win32') return parDefaut;
  try {
    // reg.exe écrit dans la page de code de la console : UTF-8 demandé (chcp 65001), sinon « Données » serait mal lu.
    const sortie = require('node:child_process').execFileSync(
      'cmd.exe',
      ['/d', '/s', '/c', 'chcp 65001 >nul & reg query HKCU\\Software\\Six'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000 },
    );
    return lireReglageScripts(sortie, parDefaut);
  } catch {
    return parDefaut; // pas encore de choix enregistré
  }
}

/** Change le choix « Scripts de Six » (Réglages de l'app), au même endroit que la page de l'installateur. */
function ecrireReglageScripts(nom, type, valeur) {
  require('node:child_process').execFileSync(
    'reg',
    ['add', 'HKCU\\Software\\Six', '/v', nom, '/t', type, '/d', valeur, '/f'],
    { windowsHide: true, timeout: 3000, stdio: 'ignore' },
  );
}

// Moteur d'agent sur l'ordinateur, cerveau en ligne par le serveur de Six (agent.cjs). Le jeton du compte est relu
// dans la page à chaque appel (toujours à jour, jamais gardé ici).
const agent = creerAgent({
  origine: ORIGINE_APP,
  reglageScripts,
  relais: process.env.SIX_RELAIS || '',
  jeton: async () => {
    if (!appli) return '';
    const j = await appli.webContents.executeJavaScript(
      'typeof window.sixJetonCompte === "function" ? window.sixJetonCompte() : ""',
      true,
    );
    return typeof j === 'string' ? j : '';
  },
  demanderAccord: (d) => demanderAccord(d),
  envoyer: (id, evenement) => {
    if (evenement && (evenement.type === 'fin' || evenement.type === 'erreur')) fermerCompact(id);
    else if (evenement && evenement.type === 'etape' && compact?.ids.has(id))
      etatCompact({ etape: evenement.texte });
    appli?.webContents.send('six:agent', { id, evenement });
  },
  dossierConfig: path.join(app.getPath('userData'), 'moteur-agent'),
  // Le moteur pilote l'ordinateur par le même module que l'agent en ligne ; la pastille compacte s'affiche.
  ordinateur: async (args, id) => {
    ouvrirCompact(id);
    return ordinateur.piloter(args);
  },
  // Commandes du moteur : visibles dans l'onglet « Six » du terminal interne, comme celles de l'agent en ligne.
  terminal: (e) => appli?.webContents.send('six:terminal-six', e),
});

// ---------- Pastille « Six utilise votre ordinateur » (compact.html) ----------
// Toujours au-dessus, en haut au centre de l'écran, sans prendre le focus (Six travaille dans une autre fenêtre).
/** Tâches qui utilisent l'ordinateur en ce moment (plusieurs à la fois possible) : la pastille reste tant qu'il y en a. */
/** @type {{ ids: Set<string>, fenetre: BrowserWindow } | null} */
let compact = null;

function etatCompact(e) {
  if (compact && !compact.fenetre.isDestroyed())
    compact.fenetre.webContents.send('six:compact-etat', { ...e, theme });
  if (lueur && !lueur.isDestroyed()) lueur.webContents.send('six:compact-etat', { theme });
}

// ---------- Lueur sur les bords de l'écran (lueur.html), avec la pastille ----------
// Fenêtre transparente sur tout l'écran principal, au-dessus de tout, qui laisse passer tous les clics.
/** @type {BrowserWindow | null} */
let lueur = null;
function ouvrirLueur() {
  if (lueur && !lueur.isDestroyed()) return;
  const { bounds } = screen.getPrimaryDisplay();
  const f = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'compact-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  f.setIgnoreMouseEvents(true);
  f.setAlwaysOnTop(true, 'screen-saver');
  f.webContents.on('will-navigate', (ev) => ev.preventDefault());
  f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  f.once('ready-to-show', () => {
    f.showInactive();
    f.webContents.send('six:compact-etat', { theme });
  });
  f.on('closed', () => {
    if (lueur === f) lueur = null;
  });
  lueur = f;
  void f.loadFile(path.join(__dirname, 'lueur.html'));
}
function fermerLueur() {
  const f = lueur;
  lueur = null;
  if (f && !f.isDestroyed()) f.close();
}

function ouvrirCompact(id) {
  if (compact && !compact.fenetre.isDestroyed()) {
    compact.ids.add(id);
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  const largeur = 440;
  const f = new BrowserWindow({
    x: Math.round(workArea.x + (workArea.width - largeur) / 2),
    y: workArea.y + 12,
    width: largeur,
    height: 66,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'compact-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  f.setAlwaysOnTop(true, 'screen-saver');
  f.webContents.on('will-navigate', (e) => e.preventDefault());
  f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  f.once('ready-to-show', () => {
    f.showInactive();
    etatCompact({});
  });
  f.on('closed', () => {
    if (compact?.fenetre === f) compact = null;
  });
  compact = { ids: new Set([id]), fenetre: f };
  // Mode focus : la fenêtre où Six travaille reste devant tant qu'il pilote (seul Six peut passer devant).
  ordinateur.modeFocus(true);
  ouvrirLueur();
  void f.loadFile(path.join(__dirname, 'compact.html'));
}

function fermerCompact(id) {
  if (!compact) return;
  if (id) {
    compact.ids.delete(id);
    if (compact.ids.size) return; // une autre tâche utilise encore l'ordinateur
  }
  const f = compact.fenetre;
  compact = null;
  ordinateur.modeFocus(false);
  fermerLueur();
  if (!f.isDestroyed()) f.close();
}

// Six en ligne (Cosinus, agent du serveur) pilote l'ordinateur par la page : la pastille et la lueur s'affichent aussi,
// comme pour le moteur local. La page ne signale pas la fin de la tâche : elles se ferment après 30 s sans geste, ou
// tout de suite à « arrêter ». Voir l'écran, cliquer, taper, ouvrir ou fermer une app comptent ; pas les simples
// lectures (état, liste des applications et des fenêtres).
const PILOTAGE_EN_LIGNE = 'six-en-ligne';
const GESTES_A_MONTRER = new Set([
  'observer',
  'capture',
  'cliquer',
  'remplir',
  'taper',
  'raccourci',
  'ouvrir',
  'fermer',
  'focaliser',
]);
/** @type {NodeJS.Timeout | null} */
let finPilotageEnLigne = null;
function surPilotageEnLigne(c) {
  const action = c && typeof c === 'object' ? c.action : '';
  if (action === 'arreter') {
    if (finPilotageEnLigne) clearTimeout(finPilotageEnLigne);
    finPilotageEnLigne = null;
    fermerCompact(PILOTAGE_EN_LIGNE);
    return;
  }
  if (!GESTES_A_MONTRER.has(action)) return;
  ouvrirCompact(PILOTAGE_EN_LIGNE);
  if (finPilotageEnLigne) clearTimeout(finPilotageEnLigne);
  finPilotageEnLigne = setTimeout(() => {
    finPilotageEnLigne = null;
    fermerCompact(PILOTAGE_EN_LIGNE);
  }, 30_000);
}

// ---------- Demande d'accord (accord.html) ----------
// Fenêtre séparée aux couleurs de Six, au-dessus de l'app : la page web ne peut ni la voir ni cliquer dedans.
/** @type {{ fenetre: BrowserWindow, resoudre: (oui: boolean) => void } | null} */
let accord = null;

/** Demandes posées dans la conversation : id → { resoudre, recu }. */
const accordsConversation = new Map();
let accordSuivant = 1;

/**
 * Demande l'accord de la personne, d'abord dans la conversation (message de Six avec deux boutons) ; si la page ne
 * l'a pas affichée dans la seconde (autre écran que le Chat ou Cosinus), dans une fenêtre d'accord à part.
 */
function demanderAccord(demande) {
  // La demande s'affiche devant : la fenêtre de Six revient au premier plan si elle était derrière ou réduite.
  if (fenetre && !fenetre.isDestroyed()) {
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.show();
    fenetre.focus();
  }
  if (!appli) return demanderAccordFenetre(demande);
  const id = accordSuivant++;
  return new Promise((resoudre) => {
    const entree = { resoudre, recu: false };
    accordsConversation.set(id, entree);
    appli.webContents.send('six:accord-conversation', { id, ...demande });
    setTimeout(() => {
      if (entree.recu || !accordsConversation.has(id)) return;
      accordsConversation.delete(id);
      void demanderAccordFenetre(demande).then(resoudre);
    }, 1200);
  });
}

/** Fenêtre d'accord à part ; résout false si elle est fermée sans réponse. */
function demanderAccordFenetre({ titre, texte, garanties = false, element }) {
  if (!fenetre) return Promise.resolve('non');
  if (accord) accord.resoudre('non');
  const zone = fenetre.getBounds();
  const largeur = 480;
  const hauteur = 250 + (element ? 90 : 0) + (garanties ? 110 : 0);
  const f = new BrowserWindow({
    parent: fenetre,
    modal: true,
    x: Math.round(zone.x + (zone.width - largeur) / 2),
    y: Math.round(zone.y + Math.max(60, (zone.height - hauteur) / 3)),
    width: largeur,
    height: hauteur,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'accord-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  f.webContents.on('will-navigate', (e) => e.preventDefault());
  f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return new Promise((resoudre) => {
    let fini = false;
    const terminer = (oui) => {
      if (fini) return;
      fini = true;
      if (accord?.fenetre === f) accord = null;
      resoudre(oui);
      if (!f.isDestroyed()) f.close();
    };
    accord = { fenetre: f, resoudre: terminer };
    f.on('closed', () => terminer('non'));
    f.webContents.once('did-finish-load', () => {
      f.webContents.send('six:accord-demande', { titre, texte, garanties, element, theme });
      f.show();
      f.focus();
    });
    void f.loadFile(path.join(__dirname, 'accord.html'));
  });
}
// Terminal de Cosinus : la sortie de chaque shell part vers l'app (événement six:terminal).
const terminaux = creerTerminaux((e) => appli?.webContents.send('six:terminal', e));

// ---------- Connexion par le navigateur de l'ordinateur ----------

/** @type {{ resoudre: (r: { url: string }) => void, minuterie: NodeJS.Timeout } | null} */
let connexionEnCours = null;

function terminerConnexion(url) {
  if (!connexionEnCours) return;
  clearTimeout(connexionEnCours.minuterie);
  connexionEnCours.resoudre({ url });
  connexionEnCours = null;
}

/** Un lien six://… reçu de Windows (deuxième lancement) ou de macOS (open-url). */
function recevoirLien(lien) {
  if (typeof lien !== 'string' || !lien.toLowerCase().startsWith('six://')) return;
  if (fenetre) {
    if (fenetre.isMinimized()) fenetre.restore();
    fenetre.focus();
  }
  if (/^six:\/\/auth(?:[/?#]|$)/i.test(lien) && lien.length < 8000) terminerConnexion(lien);
}

function connexion(evenement, url) {
  if (!depuisApp(evenement) || typeof url !== 'string' || url.length > 8000) return { url: '' };
  let cible;
  try {
    cible = new URL(url);
  } catch {
    return { url: '' };
  }
  // Seule la page de connexion du projet Supabase s'ouvre ainsi.
  if (cible.protocol !== 'https:' || !cible.hostname.endsWith('.supabase.co')) return { url: '' };
  terminerConnexion(''); // une connexion précédente restée ouverte est abandonnée
  return new Promise((resoudre) => {
    connexionEnCours = {
      resoudre,
      minuterie: setTimeout(() => terminerConnexion(''), 10 * 60_000),
    };
    void shell.openExternal(cible.href);
  });
}

const borne = (v, min, max) => Math.round(Math.min(max, Math.max(min, Number(v) || 0)));

// ---------- Barre du haut ----------

const ESPACES = [
  { chemin: '/chat', label: 'Chat' },
  { chemin: '/cosinus', label: 'Cosinus' },
  { chemin: '/responsive', label: 'Responsive' },
];

/** Envoie un événement à la page de l'app (commandes fixes : aller dans un espace, ouvrir un volet). */
function versApp(detail) {
  if (!appli) return;
  const code = `window.dispatchEvent(new CustomEvent('six-bureau', { detail: ${JSON.stringify(detail)} }))`;
  void appli.webContents.executeJavaScript(code).catch(() => {});
}

function cheminApp() {
  try {
    return appli ? new URL(appli.webContents.getURL()).pathname : '';
  } catch {
    return '';
  }
}

/** Précédent / suivant d'après l'historique de la page (les changements d'espace de l'app ne rechargent pas). */
const LIRE_HISTORIQUE = `(() => ({
  retour: Boolean(window.navigation?.canGoBack),
  avant: Boolean(window.navigation?.canGoForward),
}))()`;

async function etatBarre() {
  if (!fenetre || !appli) return;
  const w = appli.webContents;
  const chemin = cheminApp();
  const h = (await w.executeJavaScript(LIRE_HISTORIQUE).catch(() => null)) ?? {
    retour: w.navigationHistory.canGoBack(),
    avant: w.navigationHistory.canGoForward(),
  };
  if (!fenetre) return;
  fenetre.webContents.send('six:barre-etat', {
    chemin,
    retour: h.retour,
    avant: h.avant,
    volet: etatApp.volet,
    terminal: etatApp.terminal,
    session: etatApp.session === true,
    vscode: etatApp.vscode === true,
    voletX: etatApp.volet ? etatApp.voletX : null,
    panneaux: panneauxOuverts,
    terminaux: etatApp.terminaux ?? null,
    origine: ORIGINE_APP,
    connecte: etatApp.connecte,
    cosinus: etatApp.cosinus && chemin.startsWith('/cosinus'),
    chat: etatApp.chat === true && chemin.startsWith('/chat'),
    logo: `${ORIGINE_APP}/icon.png`,
    theme,
    agrandie: fenetre.isMaximized(),
  });
}

const LIRE_THEME = `(() => {
  const r = getComputedStyle(document.documentElement);
  const v = (n) => r.getPropertyValue(n).trim();
  return { fond: v('--bg'), texte: v('--ink'), doux: v('--muted'), marque: v('--brand') };
})()`;

/** Couleurs du thème choisi dans l'app (clair, sombre, couleur) : la barre et les boutons Windows les suivent. */
async function lireTheme() {
  if (!appli || !fenetre) return;
  const t = await appli.webContents.executeJavaScript(LIRE_THEME).catch(() => null);
  if (!t || !fenetre) return;
  const change = JSON.stringify(t) !== JSON.stringify(theme);
  theme = t;
  if (!change) return;
  // Gardé pour le prochain lancement : l'écran de chargement et la barre prennent tout de suite ces couleurs.
  try {
    writeFileSync(fichierTheme(), JSON.stringify(t));
  } catch {
    /* couleurs par défaut au prochain lancement */
  }
  // Les boutons de la fenêtre sont dans la barre de Six : ils prennent ses couleurs (etatBarre).
  void etatBarre();
}

// ---------- Bulle d'aide de la barre (bulle.html), comme dans Claude ----------
// Petite fenêtre transparente posée sous le bouton survolé, par-dessus la page ; elle ne prend ni le focus ni les clics.
/** @type {BrowserWindow | null} */
let bulle = null;
function montrerBulle(texte, x, y) {
  if (!fenetre || fenetre.isDestroyed()) return;
  if (typeof texte !== 'string' || !texte) {
    if (bulle && !bulle.isDestroyed()) bulle.hide();
    return;
  }
  if (!bulle || bulle.isDestroyed()) {
    bulle = new BrowserWindow({
      width: 10,
      height: 30,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      focusable: false,
      show: false,
      hasShadow: false,
      parent: fenetre,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    bulle.setIgnoreMouseEvents(true);
    bulle.webContents.on('will-navigate', (ev) => ev.preventDefault());
    void bulle.loadFile(path.join(__dirname, 'bulle.html'));
  }
  const f = bulle;
  const poser = async () => {
    const taille = await f.webContents
      .executeJavaScript(
        `(() => { const t = document.getElementById('texte'); t.textContent = ${JSON.stringify(texte.slice(0, 80))}; const r = t.getBoundingClientRect(); return [Math.ceil(r.width) + 2, Math.ceil(r.height) + 2]; })()`,
      )
      .catch(() => null);
    if (!taille || !fenetre || f.isDestroyed()) return;
    const zone = fenetre.getContentBounds();
    const largeur = taille[0];
    // Centrée sous le bouton, sans dépasser le bord droit de la fenêtre (boutons réduire / fermer).
    const gauche = Math.min(
      zone.x + borne(x, 0, zone.width) - Math.round(largeur / 2),
      zone.x + zone.width - largeur - 4,
    );
    f.setBounds({
      x: Math.max(zone.x + 4, gauche),
      y: zone.y + borne(y, 0, BARRE) + 6,
      width: largeur,
      height: taille[1],
    });
    f.showInactive();
  };
  if (f.webContents.isLoading()) f.webContents.once('did-finish-load', () => void poser());
  else void poser();
}

function commandeBarre(evenement, c) {
  if (!fenetre || !appli || evenement.sender !== fenetre.webContents) return;
  if (!c || typeof c !== 'object') return;
  const w = appli.webContents;
  switch (c.action) {
    case 'retour':
      void w.executeJavaScript('history.back()').catch(() => {});
      break;
    case 'avant':
      void w.executeJavaScript('history.forward()').catch(() => {});
      break;
    case 'recharger':
      w.reload();
      break;
    case 'aller':
      if (c.chemin === '/reglages' || ESPACES.some((e) => e.chemin === c.chemin))
        versApp({ type: 'aller', chemin: c.chemin });
      break;
    case 'volet':
      if (['navigateur', 'fichiers', 'terminal'].includes(c.onglet))
        versApp({ type: 'volet', onglet: c.onglet });
      break;
    case 'session':
      versApp({ type: 'session' });
      break;
    case 'vscode':
      versApp({ type: 'vscode' });
      break;
    case 'menu-espaces':
      ouvrirMenuEspaces(borne(c.x, 0, 4000), borne(c.y, 0, BARRE + 8));
      break;
    // Onglets du navigateur posés dans la barre du haut.
    case 'onglet-choisir':
    case 'onglet-fermer':
      navigateur.ongletBarre(c);
      break;
    case 'onglet-nouveau':
      nouvelOngletBarre();
      break;
    // Le bouton « + » (après les onglets) : nouvel onglet, navigateur, fichiers, terminal, VS Code.
    case 'menu-outils':
      ouvrirMenuOutils(borne(c.x, 0, 4000), borne(c.y, 0, BARRE + 8), c.droite === true);
      break;
    // Onglet d'un panneau (Fichiers, Terminal, ou le navigateur) : l'afficher, ou le fermer.
    case 'panneau-afficher':
      if (['navigateur', 'fichiers', 'terminal'].includes(c.onglet))
        versApp({ type: 'volet-afficher', onglet: c.onglet });
      break;
    case 'panneau-fermer':
      fermerPanneau(c.onglet);
      break;
    // Un terminal choisi ou fermé dans la barre (la page tient les shells).
    case 'terminal-choisir':
    case 'terminal-fermer':
      if (Number.isInteger(c.id)) versApp({ type: c.action, id: c.id });
      break;
    // Bord du volet tiré dans la barre : la page règle sa largeur (gardée au lâcher).
    case 'volet-largeur':
      versApp({ type: 'volet-largeur', x: borne(c.x, 0, 8000), fin: c.fin === true });
      break;
    // Bouton du volet, à droite : le replier (Session revient), ou le rouvrir sur le dernier panneau.
    case 'replier':
      replierVolet();
      break;
    case 'deplier':
      if (dernierPanneau && panneauxOuverts.includes(dernierPanneau))
        versApp({ type: 'volet-afficher', onglet: dernierPanneau });
      else ouvrirMenuOutils(borne(c.x, 0, 4000), borne(c.y, 0, BARRE + 8), true);
      break;
    case 'etat':
      void etatBarre();
      fenetre.webContents.send('six:barre-onglets', ongletsBarre);
      break;
    case 'bulle':
      montrerBulle(c.texte, c.x, c.y);
      break;
    // Boutons de la fenêtre dessinés dans la barre (barre.html).
    case 'reduire':
      fenetre.minimize();
      break;
    case 'agrandir':
      if (fenetre.isMaximized()) fenetre.unmaximize();
      else fenetre.maximize();
      break;
    case 'fermer':
      fenetre.close();
      break;
  }
}

// ---------- Menu des espaces (menu.html) ----------

/** @type {BrowserWindow | null} */
let menu = null;
const MENU_LARGEUR = 400;
const MENU_HAUTEUR = 3 * 54 + 2 * 2 + 12 + 12 + 2;

/** Petite fenêtre sans bord, posée sous le nom de l'espace ; se ferme dès qu'on clique ailleurs. */
function ouvrirMenuEspaces(x, y) {
  if (!fenetre) return;
  if (menu) {
    menu.close();
    return;
  }
  const zone = fenetre.getContentBounds();
  menu = new BrowserWindow({
    parent: fenetre,
    x: zone.x + x - 6,
    y: zone.y + y - 6,
    width: MENU_LARGEUR,
    height: MENU_HAUTEUR,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'menu-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  const m = menu;
  m.webContents.on('will-navigate', (e) => e.preventDefault());
  m.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  m.on('blur', () => m.close());
  m.on('closed', () => {
    if (menu === m) menu = null;
  });
  m.webContents.once('did-finish-load', () => {
    m.webContents.send('six:menu-etat', { actuel: cheminApp(), theme });
    m.show();
  });
  void m.loadFile(path.join(__dirname, 'menu.html'));
}

function choixMenu(evenement, chemin) {
  if (!menu || evenement.sender !== menu.webContents) return;
  if (typeof chemin === 'string' && ESPACES.some((e) => e.chemin === chemin))
    versApp({ type: 'aller', chemin });
  menu.close();
}

// ---------- Menu « + » de la barre (outils.html) : tous les panneaux dans un seul bouton, comme dans Claude ----------

/** @type {BrowserWindow | null} */
let menuOutils = null;
const OUTILS_LARGEUR = 260;

/** Liste des terminaux envoyée par la page, vérifiée : { actif, liste: [{ id, nom }] }. */
function lireTerminaux(t) {
  if (!t || typeof t !== 'object' || !Array.isArray(t.liste)) return null;
  const liste = t.liste
    .filter((o) => o && Number.isInteger(o.id) && typeof o.nom === 'string')
    .slice(0, 20)
    .map((o) => ({ id: o.id, nom: o.nom.slice(0, 40) }));
  return { actif: Number.isInteger(t.actif) ? t.actif : null, liste };
}

/** Suit les panneaux ouverts (onglets du volet) à chaque état envoyé par la page. */
function noterPanneaux(avant) {
  const e = etatApp;
  // Oubliés seulement en quittant Cosinus et Chat : la page envoie aussi « plus de volet » un court instant à chaque
  // changement de panneau, ce qui ne doit pas effacer les autres onglets.
  const chemin = cheminApp();
  if (!chemin.startsWith('/cosinus') && !chemin.startsWith('/chat')) {
    panneauxOuverts = [];
    dernierPanneau = null;
    etatApp = { ...etatApp, terminaux: null };
    return;
  }
  const ajouter = (p) => {
    if (!panneauxOuverts.includes(p)) panneauxOuverts = [...panneauxOuverts, p];
  };
  if (e.volet) {
    ajouter(e.volet);
    dernierPanneau = e.volet;
  }
  if (e.terminal) ajouter('terminal');
  // Volet qui s'ouvre : Session (panneau par défaut) lui laisse la place ; il reviendra au repli.
  if (!avant && e.volet && e.session) versApp({ type: 'session-fermer' });
}

/** Volet replié : il se ferme (ses onglets restent pour le rouvrir) et Session, le panneau par défaut, revient. */
function replierVolet() {
  versApp({ type: 'volet-replier' });
  versApp({ type: 'session-ouvrir' });
}

/** Croix d'un onglet de panneau : le suivant s'affiche, ou le volet se replie s'il n'en reste aucun. */
function fermerPanneau(p) {
  if (!panneauxOuverts.includes(p)) return;
  // L'onglet des terminaux fermé : leurs shells s'arrêtent.
  if (p === 'terminal') versApp({ type: 'terminal-tout-fermer' });
  panneauxOuverts = panneauxOuverts.filter((x) => x !== p);
  if (dernierPanneau === p) dernierPanneau = panneauxOuverts.at(-1) ?? null;
  if (etatApp.volet === p) {
    if (dernierPanneau) versApp({ type: 'volet-afficher', onglet: dernierPanneau });
    else replierVolet();
  }
  void etatBarre();
}

function nouvelOngletBarre() {
  if (!navigateur.ongletBarre({ action: 'onglet-nouveau' })) return;
  appli?.webContents.focus();
  versApp({ type: 'nouvel-onglet' }); // la page met le curseur dans la barre d'adresse
}

/** Ce que le menu propose, d'après l'espace ouvert : panneaux (cochés s'ils sont déjà en onglet) et VS Code. */
function elementsOutils() {
  const chemin = cheminApp();
  const cosinus = etatApp.cosinus && chemin.startsWith('/cosinus');
  const chat = etatApp.chat === true && chemin.startsWith('/chat');
  if (!etatApp.connecte || !(cosinus || chat)) return [];
  const ouvert = (o) => panneauxOuverts.includes(o);
  const l = [];
  if (etatApp.volet === 'navigateur')
    l.push({ id: 'nouvel-onglet', label: 'Nouvel onglet' }, { separateur: true });
  l.push({ id: 'navigateur', label: 'Navigateur', coche: ouvert('navigateur') });
  if (cosinus)
    l.push(
      { id: 'fichiers', label: 'Fichiers', coche: ouvert('fichiers') },
      { id: 'terminal', label: 'Terminal', coche: ouvert('terminal') },
    );
  if (cosinus && etatApp.vscode)
    l.push({ separateur: true }, { id: 'vscode', label: 'Ouvrir dans VS Code' });
  return l;
}

/** Petite fenêtre sans bord sous le bouton « + » (ou alignée à droite, sous le bouton du volet) ; se ferme dès qu'on
 * clique ailleurs. */
function ouvrirMenuOutils(x, y, alignerADroite) {
  if (!fenetre) return;
  if (menuOutils) {
    menuOutils.close();
    return;
  }
  const elements = elementsOutils();
  if (!elements.length) return;
  const hauteur = elements.reduce((h, e) => h + (e.separateur ? 9 : 34), 0) + 2 * 6 + 2 * 6 + 2;
  const zone = fenetre.getContentBounds();
  menuOutils = new BrowserWindow({
    parent: fenetre,
    x: Math.max(zone.x, zone.x + (alignerADroite ? x - OUTILS_LARGEUR + 6 : x - 6)),
    y: zone.y + y - 6,
    width: OUTILS_LARGEUR,
    height: hauteur,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'outils-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  const m = menuOutils;
  m.webContents.on('will-navigate', (e) => e.preventDefault());
  m.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  m.on('blur', () => m.close());
  m.on('closed', () => {
    if (menuOutils === m) menuOutils = null;
  });
  m.webContents.once('did-finish-load', () => {
    m.webContents.send('six:outils-etat', { elements, theme });
    m.show();
  });
  void m.loadFile(path.join(__dirname, 'outils.html'));
}

function choixOutils(evenement, id) {
  if (!menuOutils || evenement.sender !== menuOutils.webContents) return;
  const permis = elementsOutils().some((e) => e.id === id);
  menuOutils.close();
  if (!permis) return;
  if (id === 'nouvel-onglet') nouvelOngletBarre();
  // Un panneau choisi s'ouvre comme un onglet du volet (ou s'affiche, s'il l'est déjà).
  else if (id === 'navigateur' || id === 'fichiers' || id === 'terminal') {
    // Terminal déjà ouvert : un terminal de plus (Terminal 2…), comme dans Claude.
    if (id === 'terminal' && panneauxOuverts.includes('terminal'))
      versApp({ type: 'terminal-nouveau' });
    versApp({ type: 'volet-afficher', onglet: id });
  } else if (id === 'vscode') versApp({ type: 'vscode' });
}

function placerAppli() {
  if (!fenetre || !appli) return;
  const [l, h] = fenetre.getContentSize();
  appli.setBounds({ x: 0, y: BARRE, width: l, height: Math.max(0, h - BARRE) });
}

function creerFenetre() {
  fenetre = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: 'Six',
    // Relancé après une mise à jour installée en silence : Six reste caché près de l'horloge.
    show: !demarrageCache,
    backgroundColor: themeGarde()?.fond || '#11141c',
    // Pas de barre Windows : la barre de Six (barre.html) la remplace ; Windows garde ses trois boutons à droite.
    // Sans cadre de Windows (bords, ombre et ancrage gardés) : réduire / agrandir / fermer sont dans la barre de Six.
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'barre-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  // La barre est un fichier local : elle ne va jamais ailleurs.
  fenetre.webContents.on('will-navigate', (e) => e.preventDefault());
  fenetre.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void fenetre.loadFile(path.join(__dirname, 'barre.html'));

  appli = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: ['--six-profils-v1'],
      // Fenêtre cachée (Six dans la zone de notification) : la page continue ses tâches à pleine vitesse.
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  // Dernier thème connu (clair ou sombre) dès l'ouverture : plus de grand écran noir pendant le chargement.
  if (!theme) theme = themeGarde();
  appli.setBackgroundColor(theme?.fond || '#11141c');
  fenetre.contentView.addChildView(appli);
  placerAppli();
  fenetre.on('resize', placerAppli);
  // Bouton agrandir / niveau inférieur de la barre : suit l'état de la fenêtre (double-clic, ancrage, Win+↑…).
  fenetre.on('maximize', () => void etatBarre());
  fenetre.on('unmaximize', () => void etatBarre());
  const wc = appli.webContents;
  if (!espaceLocal) {
    espaceLocal = creerEspaceLocal({
      fichierAutorises: path.join(app.getPath('userData'), 'dossiers-autorises.json'),
      defaut: path.join(app.getPath('documents'), 'Six'),
      origine: ORIGINE_APP,
      demander: async (dossier) => {
        if (!fenetre) return false;
        // Carte d'autorisation de Six (conversation ou fenêtre aux couleurs de Six), pas la boîte de Windows.
        const choix = await demanderAccord({
          titre: 'Faire confiance à ce dossier ?',
          texte:
            'Six y lit et y enregistre des fichiers, et ne touche qu’à ce dossier. Vous pouvez le retirer à tout moment.',
          element: { nom: path.basename(dossier) || dossier, detail: dossier },
        });
        return choix === 'toujours' || choix === 'une-fois';
      },
    });
  }
  // Seule la page de Six (même origine) peut demander des fichiers : le reste est refusé.
  wc.session.protocol.handle('six-espace', (req) => {
    const origine = req.headers.get('origin');
    if (origine && origine !== ORIGINE_APP) return new Response('Refusé', { status: 403 });
    return espaceLocal.repondre(req);
  });
  const origineApp = (url) => {
    try {
      return new URL(url).origin === ORIGINE_APP;
    } catch {
      return false;
    }
  };
  // Notifications de Six (fin d'une réponse quand la fenêtre est derrière) : permises pour la page de Six seulement ;
  // la personne les coupe dans Réglages → Notifications.
  wc.session.setPermissionCheckHandler(
    (demandeur, permission, origine) =>
      demandeur === wc &&
      origineApp(origine) &&
      ((permission === 'media' && microAutorise()) || permission === 'notifications'),
  );
  wc.session.setPermissionRequestHandler(async (demandeur, permission, repondre, details) => {
    if (demandeur === wc && origineApp(details.requestingUrl) && permission === 'notifications') {
      repondre(true);
      return;
    }
    if (
      demandeur !== wc ||
      !origineApp(details.requestingUrl) ||
      permission !== 'media' ||
      !details.mediaTypes?.length ||
      details.mediaTypes.some((type) => type !== 'audio')
    ) {
      repondre(false);
      return;
    }
    try {
      if (!microAutorise()) {
        // Même carte d'autorisation que les autres demandes (dans la conversation, ou sa fenêtre aux couleurs de
        // Six), au lieu de la boîte de dialogue de Windows. Une seule fois pour toute l'app (03/12).
        const choix = await demanderAccord({
          titre: 'Autoriser Six à utiliser le microphone ?',
          texte:
            'Pour vos messages vocaux et la conversation vocale, dans toutes vos discussions. Rien n’est enregistré sans votre action.',
          element: { nom: 'Microphone' },
        });
        retenirMicro(choix);
      }
      repondre(microAutorise());
    } catch {
      repondre(false);
    }
  });
  // L'app reste sur son origine, sauf le passage par la connexion (Supabase, Google, Apple) et par GitHub (relier ses
  // dépôts : Réglages → Cloud), qui reviennent ensuite à l'app ; le reste s'ouvre dans le navigateur de l'ordinateur.
  // Les pages de passage n'ont accès à rien : chaque demande à l'app de bureau vérifie l'origine (depuisApp).
  wc.on('will-navigate', (e, u) => {
    try {
      const cible = new URL(u);
      if (cible.origin === ORIGINE_APP) return;
      if (
        cible.protocol === 'https:' &&
        (cible.hostname.endsWith('.supabase.co') ||
          cible.hostname === 'accounts.google.com' ||
          cible.hostname === 'appleid.apple.com' ||
          cible.hostname === 'github.com')
      )
        return;
    } catch {
      /* adresse invalide */
    }
    e.preventDefault();
    if (web(u)) void shell.openExternal(u);
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (web(url)) void shell.openExternal(url);
    else if (process.platform === 'win32' && url.startsWith('microsoft-edge:')) {
      const cible = URL.canParse(url.slice('microsoft-edge:'.length))
        ? new URL(url.slice('microsoft-edge:'.length))
        : null;
      if (cible?.origin === ORIGINE_APP && cible.pathname === '/apercu-site' && cible.hash)
        void shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  // Nouvelle page de l'app (rechargement, autre espace) : le navigateur se cache jusqu'à ce que le volet le replace.
  wc.on('did-start-navigation', (_e, _u, dansLaPage, principal) => {
    if (principal && !dansLaPage) navigateur.cacher();
  });
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'page-title-updated'])
    wc.on(ev, () => void etatBarre());
  wc.on('did-finish-load', () => void lireTheme());
  // Nouvelle version du site mise en ligne : la page se recharge au retour dans l'app, si rien n'est en cours
  // (site-a-jour.cjs). Seulement pour la page de Six, pas pour l'écran de chargement.
  const siteAJour = creerSiteAJour({ origine: ORIGINE_APP });
  wc.on('did-finish-load', () => {
    if (wc.getURL().startsWith(ORIGINE_APP + '/')) void siteAJour.pageChargee();
  });
  const siteAuRetour = () => {
    if (!wc.getURL().startsWith(ORIGINE_APP + '/')) return;
    void siteAJour.auRetour({
      occupe: () => agent.occupe() || terminaux.nombre() > 0,
      calme: () => wc.executeJavaScript(SCRIPT_CALME, true).catch(() => false),
      recharger: () => wc.reload(),
    });
  };
  fenetre.on('focus', siteAuRetour);
  fenetre.on('show', siteAuRetour);
  // Le thème peut changer dans Réglages > Thème : la barre suit.
  const suiviTheme = setInterval(() => void lireTheme(), 3000);
  // Écran de chargement local (logo de Six, couleurs du dernier thème) tant que le site arrive : il reste affiché
  // jusqu'à ce que la page de Six soit prête, même avec une connexion lente.
  const t = theme ?? {};
  void wc
    .loadFile(path.join(__dirname, 'chargement.html'), {
      query: { fond: String(t.fond || '#11141c'), texte: String(t.texte || '#e8ecf5') },
    })
    .catch(() => {})
    .finally(() => {
      // L'écran de chargement ne reste pas dans l'historique (« Précédent » n'y revient jamais).
      wc.once('did-finish-load', () => {
        try {
          wc.navigationHistory.clear();
        } catch {
          /* historique déjà vide */
        }
      });
      void wc.loadURL(URL_APP);
    });
  // Serveur de Six injoignable (connexion coupée, serveur en mise à jour) : au lieu d'un écran noir, l'écran de
  // chargement dit ce qui se passe, et Six réessaie tout seul toutes les 10 secondes.
  let reessai = null;
  wc.on('did-fail-load', (_e, code, _desc, url, principal) => {
    if (!principal || code === -3 || !origineApp(url)) return;
    void wc
      .loadFile(path.join(__dirname, 'chargement.html'), {
        query: {
          fond: String(t.fond || '#11141c'),
          texte: String(t.texte || '#e8ecf5'),
          erreur: '1',
          app: url,
        },
      })
      .catch(() => {});
    clearTimeout(reessai);
    reessai = setTimeout(() => {
      if (appli && appli.webContents === wc && !wc.isDestroyed()) void wc.loadURL(url);
    }, 10_000);
  });
  wc.on('did-finish-load', () => {
    if (origineApp(wc.getURL())) clearTimeout(reessai);
  });
  // Fermer = cacher : Six reste dans la zone de notification (sauf « Quitter Six » ou arrêt de Windows).
  fenetre.on('close', (e) => {
    if (quitter) return;
    e.preventDefault();
    fenetre?.hide();
    prevenirArrierePlan();
  });
  fenetre.on('focus', verifierAuRetour);
  // Fenêtre fermée avec une mise à jour prête : elle s'installe en silence (installerSiCache).
  fenetre.on('hide', () => {
    ecrireMemoireLocale();
    if (miseAJour?.pret()) installerSiCache();
  });
  fenetre.on('closed', () => {
    clearInterval(suiviTheme);
    fenetre = null;
    appli = null;
    navigateur.oublier();
  });
}

// Liens six:// : ouvrent cette app (en développement, electron.exe doit recevoir le dossier de l'app).
if (process.defaultApp && process.argv.length >= 2)
  app.setAsDefaultProtocolClient('six', process.execPath, [path.resolve(process.argv[1])]);
else app.setAsDefaultProtocolClient('six');

// Une seule instance : relancer l'app (ou ouvrir un lien six://) ramène la fenêtre existante.
if (!instancePrincipale) app.quit();
else {
  app.on('second-instance', (_e, argv) => {
    const lien = argv.find((a) => a.toLowerCase().startsWith('six://'));
    if (lien) recevoirLien(lien);
    else montrerFenetre();
  });
  app.on('open-url', (e, lien) => {
    e.preventDefault();
    recevoirLien(lien);
  });
  app.whenReady().then(() => {
    void demarrerMoteurVocal();
    Menu.setApplicationMenu(null);
    navigateur.preparerSession();
    ipcMain.handle('six:navigateur', navigateur.piloter);
    ipcMain.handle('six:flottant', navigateur.depuisCouche);
    ipcMain.handle('six:barre', commandeBarre);
    ipcMain.handle('six:menu', choixMenu);
    ipcMain.handle('six:outils', choixOutils);
    ipcMain.handle('six:voix-disponible', async (evenement) => {
      if (!depuisApp(evenement)) return false;
      try {
        const res = await fetch(`${URL_VOIX}/health`, {
          signal: AbortSignal.timeout(1500),
          redirect: 'error',
        });
        return res.ok && (await res.json()).ready === true;
      } catch {
        reparerMoteurVocal();
        return false;
      }
    });
    ipcMain.handle('six:transcrire', async (evenement, audio, langue, rapide) => {
      if (
        !depuisApp(evenement) ||
        !(audio instanceof Uint8Array) ||
        audio.byteLength < 1 ||
        audio.byteLength > 10 * 1024 * 1024 ||
        !LANGUES_VOIX.has(langue)
      )
        return null;
      try {
        const res = await fetch(
          `${URL_VOIX}/transcribe?langue=${langue}${rapide ? '&rapide=1' : ''}`,
          {
            method: 'POST',
            body: audio,
            signal: AbortSignal.timeout(120000),
            redirect: 'error',
          },
        );
        if (!res.ok) return null;
        const r = await res.json();
        return typeof r.texte === 'string' ? { texte: r.texte, langue: r.langue } : null;
      } catch {
        return null;
      }
    });
    // Mises à jour : état (le bouton du volet gauche), téléchargement au clic, redémarrage pour installer.
    demarrerMisesAJour();
    ipcMain.handle('six:mise-a-jour', async (evenement, action) => {
      if (!depuisApp(evenement) || !miseAJour) return null;
      if (action === 'telecharger') return miseAJour.telecharger();
      if (action === 'installer') return installerMiseAJour();
      if (action === 'verifier') return miseAJour.verifier();
      return miseAJour.etat();
    });
    // L'app signale à la barre l'état de Cosinus (volet ouvert).
    ipcMain.handle('six:app-etat', (evenement, e) => {
      if (!depuisApp(evenement) || !e || typeof e !== 'object') return;
      // Connexion signalée à part (PontBureau, sur toutes les pages) : elle ne remet pas le volet à zéro.
      if ('connecte' in e && Object.keys(e).length === 1)
        etatApp = { ...etatApp, connecte: e.connecte === true };
      // Panneau de session ouvert, VS Code disponible : signalés à part, sans toucher au volet.
      else if ('session' in e && Object.keys(e).length === 1)
        etatApp = { ...etatApp, session: e.session === true };
      else if ('vscode' in e && Object.keys(e).length === 1)
        etatApp = { ...etatApp, vscode: e.vscode === true };
      // Terminaux ouverts (Six, Terminal 1, Terminal 2…) : un onglet chacun dans la barre du haut.
      else if ('terminaux' in e && Object.keys(e).length === 1)
        etatApp = { ...etatApp, terminaux: lireTerminaux(e.terminaux) };
      // Bord gauche du volet de droite (en pixels de la page) : la barre du haut y pose ses onglets.
      else if ('voletX' in e && Object.keys(e).length === 1)
        etatApp = {
          ...etatApp,
          // 0 compte (12/12) : volet en plein écran, collé au bord gauche ; avant, il passait pour « fermé » et ses
          // onglets quittaient la barre du haut.
          voletX: Number.isFinite(e.voletX) && e.voletX >= 0 ? Math.round(e.voletX) : null,
        };
      else {
        const avant = etatApp.volet;
        etatApp = {
          ...etatApp,
          volet: ['navigateur', 'fichiers', 'terminal'].includes(e.volet) ? e.volet : null,
          terminal: e.terminal === true,
          cosinus: e.cosinus === true,
          chat: e.chat === true,
        };
        noterPanneaux(avant);
      }
      void etatBarre();
    });
    ipcMain.handle('six:profils', (e, action, valeur) => {
      if (!depuisApp(e) || e.senderFrame !== e.sender.mainFrame) throw Error('Origine refusée');
      return profils(action, valeur);
    });
    ipcMain.handle('six:connexion', connexion);
    // Demande d'accord dans la conversation : accusé de réception, puis réponse (seulement depuis l'app).
    ipcMain.handle('six:accord-recu', (evenement, id) => {
      const e = accordsConversation.get(Number(id));
      if (e && depuisApp(evenement)) e.recu = true;
    });
    ipcMain.handle('six:accord-conversation', (evenement, id, oui) => {
      const e = accordsConversation.get(Number(id));
      if (!e || !depuisApp(evenement)) return;
      accordsConversation.delete(Number(id));
      e.resoudre(oui === 'toujours' || oui === 'une-fois' ? oui : 'non');
    });
    // Réponse de la demande d'accord : acceptée seulement depuis sa propre fenêtre.
    // Pastille : « Arrêter » coupe la tâche du moteur et le contrôle de l'ordinateur (il faudra un nouvel accord).
    ipcMain.handle('six:compact-arreter', (evenement) => {
      if (!compact || evenement.sender !== compact.fenetre.webContents) return false;
      for (const id of compact.ids) agent.arreter(id);
      void ordinateur.piloter({ action: 'arreter' }).catch(() => {});
      fermerCompact();
      fenetre?.show();
      return true;
    });
    ipcMain.handle('six:accord', (evenement, oui) => {
      if (!accord || evenement.sender !== accord.fenetre.webContents) return;
      accord.resoudre(oui === 'toujours' || oui === 'une-fois' ? oui : 'non');
    });
    // Réglages → Application de bureau : version, lancement au démarrage, ordinateur gardé éveillé, scripts de Six.
    ipcMain.handle('six:reglages-bureau', async (evenement, c) => {
      if (!depuisApp(evenement) || !c || typeof c !== 'object') throw new Error('Origine refusée.');
      if (c.action === 'retirer-autorisations') ordinateur.retirerAutorisations();
      if (c.action === 'controle') ordinateur.activerControle(c.valeur === true);
      if (c.action === 'demarrage') app.setLoginItemSettings({ openAtLogin: c.valeur === true });
      if (c.action === 'scripts' && process.platform === 'win32')
        ecrireReglageScripts('GarderScripts', 'REG_DWORD', c.valeur === true ? '1' : '0');
      if (c.action === 'scripts-dossier' && fenetre && process.platform === 'win32') {
        const r = await dialog.showOpenDialog(fenetre, {
          title: 'Dossier des scripts de Six',
          buttonLabel: 'Choisir ce dossier',
          defaultPath: reglageScripts().dossier,
          properties: ['openDirectory', 'createDirectory'],
        });
        // Sans barre oblique finale (reg.exe la lirait comme un guillemet échappé) ; « D:\ » devient « D:\. ».
        const choisi = r.filePaths[0]?.replace(/[\\/]+$/, '');
        if (!r.canceled && choisi)
          ecrireReglageScripts(
            'DossierScripts',
            'REG_SZ',
            /^[a-z]:$/i.test(choisi) ? `${choisi}\\.` : choisi,
          );
      }
      if (c.action === 'scripts-ouvrir') {
        const { dossier } = reglageScripts();
        try {
          require('node:fs').mkdirSync(dossier, { recursive: true });
          await shell.openPath(dossier);
        } catch {
          /* dossier impossible à créer (disque retiré…) : rien à ouvrir */
        }
      }
      if (c.action === 'eveil') {
        if (c.valeur === true && eveil === null)
          eveil = powerSaveBlocker.start('prevent-app-suspension');
        if (c.valeur !== true && eveil !== null) {
          powerSaveBlocker.stop(eveil);
          eveil = null;
        }
      }
      return {
        version: app.getVersion(),
        demarrage: app.getLoginItemSettings().openAtLogin,
        eveil: eveil !== null,
        autorisations: ordinateur.autorisations(),
        scripts: reglageScripts(),
      };
    });
    // Terminal de Cosinus : seule la personne y tape (l'agent n'y a pas accès). Réponse { ok, resultat } ou erreur.
    ipcMain.handle('six:terminal', async (evenement, c) => {
      if (!depuisApp(evenement)) return { ok: false, erreur: 'Origine refusée.' };
      try {
        return { ok: true, resultat: await terminaux.piloter(c) };
      } catch (e) {
        return { ok: false, erreur: e instanceof Error ? e.message : String(e) };
      }
    });
    // Agent de Six : contrôle de l'ordinateur. Réponse { ok, resultat } ou { ok: false, erreur } (lisible par l'agent).
    ipcMain.handle('six:ordinateur', async (evenement, c) => {
      if (!depuisApp(evenement)) return { ok: false, erreur: 'Origine refusée.' };
      surPilotageEnLigne(c);
      try {
        return { ok: true, resultat: await ordinateur.piloter(c) };
      } catch (e) {
        return { ok: false, erreur: e instanceof Error ? e.message : String(e) };
      }
    });
    // Moteur d'agent de l'app de bureau : disponible ?, lancer une tâche (dans un dossier autorisé), arrêter.
    ipcMain.handle('six:agent', async (evenement, c) => {
      if (!depuisApp(evenement) || !c || typeof c !== 'object')
        return { ok: false, erreur: 'Origine refusée.' };
      if (c.action === 'disponible') return { ok: true, resultat: await agent.disponible() };
      if (c.action === 'arreter') {
        agent.arreter(String(c.id));
        return { ok: true };
      }
      if (c.action === 'ajouter')
        return { ok: true, resultat: agent.ajouter(String(c.id), c.texte, c.images) };
      if (c.action !== 'lancer') return { ok: false, erreur: 'Action inconnue.' };
      const dossier = await espaceLocal?.racine(c.dossier);
      if (!dossier) return { ok: false, erreur: 'Dossier non autorisé.' };
      void agent
        .lancer({
          id: String(c.id),
          tache: String(c.tache ?? ''),
          dossier,
          modele: c.modele === 'pluton' ? 'pluton' : 'venus',
          discussion: typeof c.discussion === 'string' ? c.discussion : undefined,
          contexte: typeof c.contexte === 'string' ? c.contexte : undefined,
          effort: typeof c.effort === 'string' ? c.effort : undefined,
          conduite: typeof c.conduite === 'string' ? c.conduite : undefined,
        })
        .catch((e) =>
          appli?.webContents.send('six:agent', {
            id: String(c.id),
            evenement: { type: 'erreur', error: e instanceof Error ? e.message : String(e) },
          }),
        );
      return { ok: true };
    });
    // Volet Fichiers : montrer un fichier dans l'Explorateur (seulement un fichier existant, chemin absolu ; rien
    // n'est ouvert ni exécuté).
    ipcMain.handle('six:montrer-fichier', (evenement, chemin) => {
      if (!depuisApp(evenement) || typeof chemin !== 'string' || !path.isAbsolute(chemin))
        return false;
      if (!require('node:fs').existsSync(chemin)) return false;
      shell.showItemInFolder(path.normalize(chemin));
      return true;
    });
    // Discussion écrite depuis le téléphone : traitée dans une fenêtre cachée, sans changer ce que la personne voit.
    ipcMain.handle('six:travail-arriere-plan', (evenement, chemin) =>
      depuisApp(evenement) && !travailleurs.has(evenement.sender)
        ? travailArrierePlan(chemin)
        : false,
    );
    // Menu clic droit de l'explorateur : « defaut » (application de l'ordinateur ; un dossier s'ouvre dans
    // l'Explorateur), « vscode », « terminal » (PowerShell ouvert dans le dossier). Un programme n'est jamais lancé.
    ipcMain.handle('six:ouvrir-element', async (evenement, chemin, avec) => {
      if (!depuisApp(evenement) || typeof chemin !== 'string' || !path.isAbsolute(chemin))
        return false;
      const fs = require('node:fs');
      if (!fs.existsSync(chemin)) return false;
      const cible = path.normalize(chemin);
      const dossier = fs.statSync(cible).isDirectory();
      if (avec === 'defaut') {
        if (
          !dossier &&
          /\.(exe|bat|cmd|com|pif|ps1|psm1|psd1|vb|vbs|vbe|js|jse|ws|wsf|wsh|sct|msi|msp|mst|msc|msix|msixbundle|appx|appxbundle|application|scr|lnk|url|scf|inf|reg|hta|chm|cpl|jar|xll|gadget|diagcab|settingcontent-ms|appref-ms)$/i.test(
            cible,
          )
        )
          return false;
        return (await shell.openPath(cible)) === '';
      }
      if (avec === 'vscode') {
        const url = pathToFileURL(cible);
        if (url.hostname) return false;
        await shell.openExternal(`vscode://file${url.pathname}`);
        return true;
      }
      if (avec === 'terminal') {
        const ici = dossier ? cible : path.dirname(cible);
        const { spawn } = require('node:child_process');
        const p =
          process.platform === 'win32'
            ? spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoExit'], {
                cwd: ici,
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
              })
            : process.platform === 'darwin'
              ? spawn('open', ['-a', 'Terminal', ici], { detached: true, stdio: 'ignore' })
              : spawn('x-terminal-emulator', [], { cwd: ici, detached: true, stdio: 'ignore' });
        p.on('error', () => {});
        p.unref();
        return true;
      }
      return false;
    });
    // Menu d'une discussion « Ouvrir dans › Explorateur » : le dossier de travail dans l'Explorateur de fichiers.
    ipcMain.handle('six:ouvrir-dossier', async (evenement, chemin) => {
      if (!depuisApp(evenement) || typeof chemin !== 'string' || !path.isAbsolute(chemin))
        return false;
      const fs = require('node:fs');
      if (!fs.existsSync(chemin) || !fs.statSync(chemin).isDirectory()) return false;
      return (await shell.openPath(path.normalize(chemin))) === '';
    });
    // Cosinus : choix du dossier de travail d'une discussion (sélecteur natif). Renvoie le chemin, ou null si annulé.
    ipcMain.handle('six:choisir-dossier', async (evenement) => {
      if (!depuisApp(evenement) || !fenetre) return null;
      const r = await dialog.showOpenDialog(fenetre, {
        title: 'Dossier de travail de Cosinus',
        buttonLabel: 'Choisir ce dossier',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      espaceLocal?.autoriser(r.filePaths[0]);
      return r.filePaths[0];
    });
    ipcMain.handle('six:ouvrir-vscode', async (evenement, dossier) => {
      if (!depuisApp(evenement) || !fenetre) return 'indisponible';
      const dossierSuggere =
        typeof dossier === 'string' &&
        path.isAbsolute(dossier) &&
        (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(dossier))
          ? dossier
          : undefined;
      try {
        const selection = await dialog.showOpenDialog(fenetre, {
          title: 'Ouvrir un dossier dans Visual Studio Code',
          buttonLabel: 'Ouvrir dans VS Code',
          defaultPath: dossierSuggere,
          properties: ['openDirectory'],
        });
        if (selection.canceled || !selection.filePaths[0]) return 'annule';
        const url = pathToFileURL(selection.filePaths[0]);
        if (url.hostname) return 'indisponible';
        await shell.openExternal(`vscode://file${url.pathname.replace(/\/$/, '')}/`);
        return 'ouvert';
      } catch {
        return 'indisponible';
      }
    });
    // Connexion terminée : la fenêtre revient devant le navigateur (Windows n'autorise pas toujours un simple focus).
    // Carte des autorisations de Six (PremierLancement) : « Autoriser » vaut accord du micro pour toujours, sans
    // seconde question (avant, la carte du micro de l'app redemandait juste après).
    ipcMain.handle('six:micro-autoriser', (evenement) => {
      if (!depuisApp(evenement)) return false;
      retenirMicro('toujours');
      return true;
    });
    ipcMain.handle('six:premier-plan', (evenement) => {
      if (!depuisApp(evenement) || !fenetre) return;
      if (fenetre.isMinimized()) fenetre.restore();
      fenetre.setAlwaysOnTop(true);
      fenetre.show();
      fenetre.focus();
      fenetre.setAlwaysOnTop(false);
    });
    creerFenetre();
    creerIcone();
  });
  // La fenêtre n'est que cachée : l'app ne s'arrête que par « Quitter Six ».
  app.on('window-all-closed', () => {
    if (quitter) app.quit();
  });
}
