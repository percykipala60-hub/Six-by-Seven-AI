'use strict';
/**
 * Contrôle de l'ordinateur par Six (app de bureau, Windows pour commencer) : lire une fenêtre (accessibilité de
 * Windows + capture d'écran), cliquer, remplir, taper, raccourcis, ouvrir une application. Le travail bas niveau est
 * fait par ordinateur-windows.ps1 (UI Automation et user32, sans dépendance) ; ce module applique les protections
 * AVANT chaque commande :
 * - accord global (une fois par lancement), puis accord par application, demandés à la personne (jamais d'office) ;
 * - applications toujours interdites : fenêtres de sécurité et de connexion de Windows, gestionnaires de mots de
 *   passe, et Six lui-même ;
 * - jamais de mot de passe (les champs de mot de passe sont refusés), jamais de clic engageant (acheter, payer,
 *   supprimer, envoyer, publier, confirmer, commander, s'abonner…) : laissés à la personne ;
 * - arrêt d'urgence : Ctrl+Alt+Échap, ou la commande « arreter » ; tout est refusé jusqu'au prochain accord, demandé
 *   même en « Sans restrictions » (l'arrêt n'est jamais levé sans la personne).
 * Seule la page de l'app (même origine) peut envoyer des commandes (vérifié par depuisApp dans main.cjs).
 */
const path = require('node:path');
const { spawn } = require('node:child_process');
const { dialog, desktopCapturer, globalShortcut } = require('electron');

const DELAI_MS = 15_000;
// Jamais pilotées, même avec accord : sécurité de Windows, connexion, gestionnaires de mots de passe.
const INTERDITES = new Set(
  [
    'consent',
    'credentialuibroker',
    'logonui',
    'lockapp',
    'securityhealthsystray',
    'sechealthui',
    'windowsdefender',
    'msmpeng',
    'mmc',
    'regedit',
    'taskmgr',
    'cmd',
    'powershell',
    'pwsh',
    'windowsterminal',
    'wt',
    '1password',
    'bitwarden',
    'keepass',
    'keepassxc',
    'protonpass',
    'dashlane',
    'lastpass',
    'enpass',
    'nordpass',
    'roboform',
  ].map((n) => n.toLowerCase()),
);
const ENGAGEANT =
  /acheter|payer|paiement|commander|supprimer|effacer d[ée]finitivement|envoyer|publier|confirmer|valider le paiement|s['’]abonner|transf[ée]rer|virement|install(er|ation)|d[ée]sinstaller|formater/i;
const { creerCommandes } = require('./commandes.cjs');
const { creerCao } = require('./cao.cjs');
const ACTIONS = new Set([
  'fenetres',
  'observer',
  'capture',
  'cliquer',
  'remplir',
  'taper',
  'raccourci',
  'focaliser',
  'ouvrir',
  'applications',
  'fermer',
  'arreter',
  'etat',
  'attendre',
]);
const RACCOURCIS_INTERDITS = /^(ctrl\+alt\+(suppr|del)|alt\+f4\+?|win)/i;

const sansAccents = (t) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// Noms courants -> nom affiché dans le menu Démarrer (Windows en français ou en anglais).
const ALIAS = new Map([
  ['bloc note', 'bloc notes'],
  ['blocnote', 'bloc notes'],
  ['blocnotes', 'bloc notes'],
  ['notepad', 'bloc notes'],
  ['calculator', 'calculatrice'],
  ['calc', 'calculatrice'],
  ['explorer', 'explorateur de fichiers'],
  ['explorateur', 'explorateur de fichiers'],
  ['file explorer', 'explorateur de fichiers'],
  ['settings', 'parametres'],
  ['reglages', 'parametres'],
  ['parametres windows', 'parametres'],
  ['parametres de windows', 'parametres'],
  ['microsoft word', 'word'],
  ['ms word', 'word'],
  ['winword', 'word'],
  ['word 365', 'word'],
  ['microsoft excel', 'excel'],
  ['microsoft powerpoint', 'powerpoint'],
  ['power point', 'powerpoint'],
  ['ppt', 'powerpoint'],
  ['chrome', 'google chrome'],
  ['edge', 'microsoft edge'],
  ['paint 3d', 'paint'],
  // Comme on le dit à l'oral (« va directement sur solide », « mets-toi sur exel », « la calculette »).
  ['solide', 'solidworks'],
  ['solides', 'solidworks'],
  ['solid', 'solidworks'],
  ['solide works', 'solidworks'],
  ['solid works', 'solidworks'],
  ['solidwork', 'solidworks'],
  ['sw', 'solidworks'],
  ['exel', 'excel'],
  ['excell', 'excel'],
  ['calculette', 'calculatrice'],
  ['calculatrice windows', 'calculatrice'],
  ['bloc', 'bloc notes'],
  ['mes fichiers', 'explorateur de fichiers'],
  ['fichiers', 'explorateur de fichiers'],
  ['explo', 'explorateur de fichiers'],
  ['power pointe', 'powerpoint'],
]);
const echapperRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** « le bloc », « la calculette », « l'explorateur », « sur solide » : on garde le nom seul. */
const sansArticle = (t) =>
  t.replace(/^(?:(?:va |vas )?(?:sur|dans) )?(?:le |la |les |l'|l’|un |une |mon |ma )?/, '').trim();

/** Distance d'édition (fautes de frappe : « exel », « powerpont », « calculatrise »). */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
}

/**
 * Choisit l'application demandée dans le menu Démarrer : nom exact, puis début du nom, puis mot entier. Plusieurs
 * candidates au même rang, ou aucune : erreur avec les noms possibles (Six ne devine jamais).
 * @param {{ nom: string, id: string }[]} liste
 */
function trouverApplication(liste, demandeBrute) {
  const d1 = sansAccents(String(demandeBrute || ''));
  const d0 = ALIAS.has(d1) ? d1 : sansArticle(d1);
  const d = ALIAS.get(d0) ?? d0;
  if (!d) throw new Error('Nom d’application manquant.');
  const motEntier = new RegExp(`(^| )${echapperRegex(d)}( |$)`);
  const debutDeMot = new RegExp(`(^| )${echapperRegex(d)}`);
  const rang = (nom) => {
    const n = sansAccents(nom);
    if (n === d || (d === 'parametres' && n === 'settings')) return 4;
    if (n.startsWith(`${d} `)) return 3;
    // « solidwork » pour « SOLIDWORKS 2025 » : début du nom, faute de frappe ou pluriel oublié.
    if (n.startsWith(d) && d.length >= 4) return 2;
    if (motEntier.test(n)) return 1;
    return debutDeMot.test(n) && d.length >= 4 ? 0.5 : 0;
  };
  const notes = liste.map((a) => ({ a, r: rang(a.nom) })).filter((x) => x.r > 0);
  const meilleur = Math.max(0, ...notes.map((x) => x.r));
  const choix = notes.filter((x) => x.r === meilleur);
  if (choix.length === 1) return choix[0].a;
  // Plusieurs noms commencent par la demande : l'application principale est celle dont le reste du nom n'est
  // qu'un pluriel ou une année (« SOLIDWORKS 2025 » plutôt que « SOLIDWORKS 2025 Routing Library Manager »).
  if (meilleur >= 2) {
    const principales = choix.filter((x) =>
      /^s?( (19|20)\d\d)?$/.test(sansAccents(x.a.nom).slice(d.length)),
    );
    if (principales.length === 1) return principales[0].a;
  }
  if (!choix.length && d.length >= 4 && !d.includes(' ')) {
    // Une faute de frappe proche d'UN SEUL nom (1 lettre, 2 pour les noms longs) : c'est lui. Sinon on ne devine pas.
    const seuil = d.length >= 7 ? 2 : 1;
    const proches = liste.filter((a) =>
      sansAccents(a.nom)
        .split(' ')
        .some((mot) => mot.length >= 4 && distance(mot, d) <= seuil),
    );
    if (proches.length === 1) return proches[0];
  }
  if (!choix.length) {
    const debut = d.split(' ')[0];
    const proches = liste.filter((a) => sansAccents(a.nom).includes(debut)).slice(0, 8);
    throw new Error(
      `Application « ${demandeBrute} » introuvable.${proches.length ? ` Noms proches : ${proches.map((a) => a.nom).join(', ')}.` : ' Utilise « applications » pour voir la liste.'}`,
    );
  }
  throw new Error(
    `Plusieurs applications correspondent à « ${demandeBrute} » : ${choix.map((x) => x.a.nom).join(', ')}. Précise laquelle.`,
  );
}

/**
 * @param {{ fenetre: () => import('electron').BrowserWindow | null, demander?: (d: { titre: string, texte: string, garanties?: boolean }) => Promise<boolean> }} ctx
 */
function creerOrdinateur(ctx) {
  /** @type {import('node:child_process').ChildProcess | null} */
  let aide = null;
  let tampon = '';
  let suivant = 1;
  const attentes = new Map();
  let accordGlobal = false;
  let arrete = false;
  const autorisees = new Set();
  const refusees = new Set();
  // Autorisations permanentes (« Toujours autoriser ») : gardées d'un lancement à l'autre, annulées par un rappel à
  // l'ordre (arrêt d'urgence ou « arrête ») ou depuis Réglages → Application de bureau.
  const fs = require('node:fs');
  // `active` : réglage « Contrôle de l'ordinateur » (désactivé = Six ne touche à rien, sans même demander).
  const permanentes = { global: false, apps: new Set(), active: true };
  try {
    const d = JSON.parse(fs.readFileSync(ctx.stockage || '', 'utf8'));
    permanentes.global = d.global === true;
    permanentes.active = d.active !== false;
    for (const a of Array.isArray(d.apps) ? d.apps : [])
      if (typeof a === 'string') permanentes.apps.add(a);
  } catch {
    /* pas encore d'autorisation permanente */
  }
  const garderPermanentes = () => {
    if (!ctx.stockage) return;
    try {
      fs.writeFileSync(
        ctx.stockage,
        JSON.stringify({
          global: permanentes.global,
          apps: [...permanentes.apps],
          active: permanentes.active,
        }),
      );
    } catch {
      /* stockage impossible : valables jusqu'à la fermeture */
    }
  };
  /** Rappel à l'ordre : tout est retiré, même ce qui était autorisé pour toujours. */
  const rappelALOrdre = () => {
    arrete = true;
    accordGlobal = false;
    autorisees.clear();
    permanentes.global = false;
    permanentes.apps.clear();
    garderPermanentes();
    commandes.oublier();
    cao.oublier();
  };
  // Terminal de Six (outil « executer_commande ») : mêmes fenêtres d'accord, accords gardés à part.
  const commandes = creerCommandes({
    // Le cadre de la demande (programme, commande, badge « Commande ») passe aussi.
    demander: ({ titre, texte, element }) =>
      demander(titre, texte, false, element ? { element } : {}),
    // Chaque commande de Six s'affiche en direct dans l'onglet « Six » du terminal interne de l'app.
    diffuser: ctx.diffuserCommande,
    stockage: ctx.stockage ? ctx.stockage.replace(/\.json$/, '-commandes.json') : '',
  });
  // SolidWorks depuis Six en ligne : le serveur écrit la pièce, l'app la construit ici (cao.cjs).
  const cao = creerCao({
    demander: ({ titre, texte, element }) =>
      demander(titre, texte, false, element ? { element } : {}),
    stockage: ctx.stockage ? ctx.stockage.replace(/\.json$/, '-cao.json') : '',
  });
  let raccourcis = null;

  function demarrerAide() {
    if (aide && !aide.killed && aide.exitCode === null) return aide;
    const script = path
      .join(__dirname, 'ordinateur-windows.ps1')
      .replace('app.asar', 'app.asar.unpacked');
    aide = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        // Le module reconnaît ainsi les fenêtres de Six (la personne regarde Six : il peut passer l'application devant).
        env: { ...process.env, SIX_CHEMIN: process.execPath },
      },
    );
    tampon = '';
    aide.stdout.on('data', (d) => {
      tampon += d.toString('utf8');
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) {
        const ligne = tampon.slice(0, i).trim();
        tampon = tampon.slice(i + 1);
        if (!ligne) continue;
        try {
          const r = JSON.parse(ligne);
          const a = attentes.get(r.id);
          if (a) {
            attentes.delete(r.id);
            clearTimeout(a.minuterie);
            if (r.ok) a.resoudre(r.resultat);
            else a.rejeter(new Error(r.erreur || 'Action impossible.'));
          }
        } catch {
          /* ligne illisible : ignorée */
        }
      }
    });
    aide.on('exit', () => {
      for (const a of attentes.values()) {
        clearTimeout(a.minuterie);
        a.rejeter(new Error('Le module de contrôle s’est arrêté.'));
      }
      attentes.clear();
      aide = null;
    });
    return aide;
  }

  function envoyer(commande, delai = DELAI_MS) {
    const p = demarrerAide();
    const id = suivant++;
    return new Promise((resoudre, rejeter) => {
      const minuterie = setTimeout(() => {
        attentes.delete(id);
        rejeter(
          new Error(
            'Pas de réponse de la fenêtre à temps : l’action continue peut-être. Observe la fenêtre avant de recommencer.',
          ),
        );
      }, delai);
      attentes.set(id, { resoudre, rejeter, minuterie });
      p.stdin.write(`${JSON.stringify({ ...commande, id })}\n`);
    });
  }

  function surveillerArret() {
    if (raccourcis) return;
    raccourcis = true;
    try {
      globalShortcut.register('CommandOrControl+Alt+Escape', () => {
        rappelALOrdre();
        void dialog.showMessageBox({
          type: 'info',
          title: 'Six',
          message: 'Contrôle de l’ordinateur arrêté.',
          detail:
            'Six ne touchera plus à l’ordinateur sans un nouvel accord, même pour les applications autorisées pour toujours.',
        });
      });
    } catch {
      /* raccourci déjà pris par une autre application */
    }
  }

  /** Réponse de la personne : « non », « une-fois » (jusqu'à la fermeture de l'app) ou « toujours ». */
  async function demander(message, detail, garanties = false, plus = {}) {
    // Dans la conversation ou fenêtre d'accord aux couleurs de Six (main.cjs) ; boîte de Windows en secours.
    // `plus` : ce qui est demandé (element : nom, chemin, badge).
    if (ctx.demander) {
      const r = await ctx.demander({ titre: message, texte: detail, garanties, ...plus });
      return r === 'toujours' || r === 'une-fois' ? r : 'non';
    }
    const f = ctx.fenetre();
    const options = {
      type: 'question',
      buttons: ['Toujours autoriser', 'Autoriser cette fois', 'Refuser'],
      defaultId: 2,
      cancelId: 2,
      title: 'Six',
      message,
      detail,
    };
    const { response } = f
      ? await dialog.showMessageBox(f, options)
      : await dialog.showMessageBox(options);
    return response === 0 ? 'toujours' : response === 1 ? 'une-fois' : 'non';
  }

  /** Façon de faire de la demande en cours (choisie sous la barre de saisie). */
  let conduite = 'auto';
  const GESTES = new Set(['cliquer', 'remplir', 'taper', 'raccourci', 'ouvrir', 'fermer']);

  async function exigerAccordGlobal() {
    if (!permanentes.active)
      throw new Error(
        'Le contrôle de l’ordinateur est désactivé dans les réglages de Six (Réglages → Application de bureau). Dis-le à la personne, sans réessayer.',
      );
    surveillerArret();
    if (accordGlobal && !arrete) return;
    // « Sans restrictions » choisi par la personne : c'est son accord (interdits inchangés). Après un arrêt
    // d'urgence, la question revient quand même : l'arrêt n'est jamais levé sans la personne.
    if (!arrete && (permanentes.global || conduite === 'sans-restrictions')) {
      accordGlobal = true;
      return;
    }
    const r = await demander(
      'Autoriser Six à contrôler cet ordinateur ?',
      'Six pourra lire les fenêtres que vous autorisez, cliquer et taper pour vous.',
      true,
      {
        element: {
          nom: 'Cet ordinateur',
          detail: 'Souris, clavier, fenêtres autorisées',
          badge: 'Contrôle complet',
        },
      },
    );
    if (r === 'non') throw new Error('Contrôle de l’ordinateur refusé par la personne.');
    accordGlobal = true;
    arrete = false;
    if (r === 'toujours') {
      permanentes.global = true;
      garderPermanentes();
    }
  }

  const estSixLuiMeme = (chemin) =>
    Boolean(chemin) &&
    path.resolve(chemin).toLowerCase() === path.resolve(process.execPath).toLowerCase();

  async function exigerApplication(appNom, chemin) {
    const nom = String(appNom || '').toLowerCase();
    if (!nom) throw new Error('Application inconnue : observe une fenêtre d’abord.');
    // La fenêtre devant est Six lui-même (la personne vient de lui écrire) : ce n'est pas un blocage, il faut d'abord
    // ouvrir ou choisir l'application voulue.
    if (estSixLuiMeme(chemin))
      throw new Error(
        'La fenêtre au premier plan est Six lui-même. Ouvre d’abord l’application voulue avec l’action « ouvrir » (par exemple app « Word » ou « Bloc-notes »), ou « fenetres » puis « focaliser », puis observe-la.',
      );
    if (INTERDITES.has(nom))
      throw new Error(`« ${appNom} » ne peut pas être contrôlée par Six (sécurité de Windows).`);
    if (autorisees.has(nom) || permanentes.apps.has(nom)) return;
    // Application par application : seulement en « Manuel ». Ailleurs, l'accord donné pour l'ordinateur suffit.
    if (conduite !== 'manuel' && !refusees.has(nom)) {
      autorisees.add(nom);
      return;
    }
    if (refusees.has(nom)) throw new Error(`La personne a refusé que Six utilise « ${appNom} ».`);
    const r = await demander(
      `Autoriser Six à utiliser « ${appNom} » ?`,
      'Six pourra lire cette fenêtre, cliquer et taper dedans. Vous pouvez l’arrêter à tout moment avec Ctrl+Alt+Échap.',
      false,
      {
        element: {
          nom: String(appNom),
          detail: chemin ? String(chemin) : undefined,
          badge: 'Contrôle complet',
        },
      },
    );
    if (r === 'non') {
      refusees.add(nom);
      throw new Error(`La personne a refusé que Six utilise « ${appNom} ».`);
    }
    autorisees.add(nom);
    if (r === 'toujours') {
      permanentes.apps.add(nom);
      garderPermanentes();
    }
  }

  /** Application de la fenêtre visée (ou de celle au premier plan). */
  async function appDe(fenetre) {
    if (fenetre) {
      const { fenetres } = await envoyer({ action: 'fenetres' });
      const f = fenetres.find((x) => String(x.fenetre) === String(fenetre));
      if (!f) throw new Error('Fenêtre introuvable : liste de nouveau les fenêtres.');
      return f;
    }
    return envoyer({ action: 'premier_plan' });
  }

  let derniereFrappe = null; // dernier texte tapé ({ cle: fenêtre + texte, quand }) : contre les répétitions
  let derniere = null; // application de la dernière observation (les repères lui appartiennent)
  let fenetreActive = null; // fenêtre où Six travaille : remise devant la personne avant chaque action
  const ouvertesParSix = new Set(); // seules fenêtres que Six peut fermer (ouvertes par lui pendant ce lancement)
  let applicationsCache = null;
  async function applications() {
    if (!applicationsCache || Date.now() - applicationsCache.quand > 5 * 60_000)
      applicationsCache = {
        quand: Date.now(),
        liste: (await envoyer({ action: 'applications' })).applications,
      };
    return applicationsCache.liste;
  }

  /** Ramène la fenêtre de travail au premier plan (la personne voit ce que fait Six, même si elle a réduit Six). */
  /** Fenêtre où Six travaille (ouverte ou observée par lui), avec l'accord de la personne pour son application. */
  async function fenetreDeTravail() {
    if (!fenetreActive)
      throw new Error('Aucune fenêtre de travail : ouvre ou observe d’abord l’application.');
    const f = await appDe(fenetreActive).catch(() => null);
    if (!f) {
      fenetreActive = null;
      throw new Error('La fenêtre de travail a été fermée : rouvre l’application.');
    }
    await exigerApplication(f.app, f.chemin);
    return f;
  }

  async function devant() {
    if (fenetreActive)
      await envoyer({ action: 'focaliser', fenetre: fenetreActive }).catch(() => {});
  }

  async function capture() {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      // 1024 × 640 : lisible, et environ 40 % de jetons en moins par image (chaque capture reste dans la discussion).
      thumbnailSize: { width: 1024, height: 640 },
    });
    const ecran = sources[0];
    if (!ecran) throw new Error('Capture d’écran indisponible.');
    return {
      image: `data:image/jpeg;base64,${ecran.thumbnail.toJPEG(60).toString('base64')}`,
      // Petite vignette pour la conversation (la personne voit ce que Six a regardé) : ~15 Ko.
      apercu: `data:image/jpeg;base64,${ecran.thumbnail.resize({ width: 360 }).toJPEG(55).toString('base64')}`,
    };
  }

  /**
   * Après un geste (clic, frappe, raccourci, ouverture…), Six regarde l'écran pour se repérer, comme une personne :
   * la capture est jointe au résultat. Seulement si la fenêtre de devant est une application autorisée (jamais
   * l'écran d'une autre application) ; sinon, rien de joint.
   */
  async function regarderApres(resultat) {
    try {
      await new Promise((r) => setTimeout(r, 450));
      const f = await appDe(undefined);
      if (!autorisees.has(String(f.app).toLowerCase()) || estSixLuiMeme(f.chemin)) return resultat;
      return {
        ...(resultat && typeof resultat === 'object' ? resultat : { fait: resultat }),
        ...(await capture()),
      };
    } catch {
      return resultat;
    }
  }

  /**
   * Commande venue de l'agent de Six (par la page de l'app). Renvoie le résultat, ou lève une erreur lisible
   * (renvoyée à l'agent comme observation).
   */
  /**
   * Mode focus « élastique » (demandé le 05/12) : tant que Six pilote l'ordinateur (pastille affichée), si une
   * autre application passe devant la fenêtre où il travaille, celle-ci revient au premier plan. Seul Six lui-même
   * (sa fenêtre, sa pastille, ses demandes d'accord) et les fenêtres de l'application de travail (boîtes de dialogue
   * de SolidWorks…) peuvent passer devant. Jamais pendant une action de Six ni juste après (ouvrir une application
   * fait légitimement changer la fenêtre de devant), ni après « Arrêter ».
   */
  let actionsEnCours = 0;
  let derniereAction = 0;
  let focus = null;
  let appDeTravail = null; // { fenetre, app } : application de la fenêtre de travail
  function modeFocus(actif) {
    if (focus) clearInterval(focus);
    focus = null;
    if (!actif) return;
    let verifie = false;
    focus = setInterval(async () => {
      if (verifie || !fenetreActive || arrete || !accordGlobal) return;
      if (actionsEnCours > 0 || Date.now() - derniereAction < 2500) return;
      verifie = true;
      try {
        const devantMaintenant = await envoyer({ action: 'premier_plan' }, 3000).catch(() => null);
        if (!devantMaintenant || String(devantMaintenant.fenetre) === String(fenetreActive)) return;
        if (estSixLuiMeme(devantMaintenant.chemin)) return;
        if (!appDeTravail || appDeTravail.fenetre !== fenetreActive) {
          const f = await appDe(fenetreActive).catch(() => null);
          appDeTravail = f
            ? { fenetre: fenetreActive, app: String(f.app || '').toLowerCase() }
            : null;
        }
        if (appDeTravail && String(devantMaintenant.app || '').toLowerCase() === appDeTravail.app)
          return;
        if (actionsEnCours > 0 || arrete) return;
        await envoyer({ action: 'focaliser', fenetre: fenetreActive }, 3000).catch(() => {});
      } finally {
        verifie = false;
      }
    }, 900);
  }

  /** Gestes après lesquels Six regarde l'écran (capture jointe). */
  const REGARDER_APRES = new Set([
    'cliquer',
    'remplir',
    'taper',
    'raccourci',
    'ouvrir',
    'double_clic',
    'clic_droit',
    'glisser',
    'choisir',
    'defiler',
  ]);

  async function piloter(c) {
    actionsEnCours++;
    try {
      const r = await piloterSansCompter(c);
      return c && REGARDER_APRES.has(c.action) ? await regarderApres(r) : r;
    } finally {
      actionsEnCours--;
      derniereAction = Date.now();
    }
  }

  async function piloterSansCompter(c) {
    if (process.platform !== 'win32')
      throw new Error('Le contrôle de l’ordinateur arrive bientôt sur ce système.');
    if (c && typeof c === 'object' && c.action === 'commande') {
      if (arrete)
        throw new Error('Six a été arrêté : la personne doit d’abord lui redonner son accord.');
      return commandes.executer(c);
    }
    if (c && typeof c === 'object' && c.action === 'cao') {
      if (arrete)
        throw new Error('Six a été arrêté : la personne doit d’abord lui redonner son accord.');
      return cao.construire(c);
    }
    if (!c || typeof c !== 'object' || !ACTIONS.has(c.action)) throw new Error('Action inconnue.');
    if (c.action === 'etat')
      return { actif: accordGlobal && !arrete, applications: [...autorisees] };
    if (c.action === 'arreter') {
      rappelALOrdre();
      return { fait: 'arrêté' };
    }
    conduite = typeof c.conduite === 'string' ? c.conduite : 'auto';
    // Mode Plan : Six regarde, mais ne clique ni ne tape (il présente son plan d'abord).
    if (conduite === 'plan' && GESTES.has(c.action))
      throw new Error(
        'Mode Plan : Six regarde mais n’agit pas. Présente ton plan ; la personne changera de mode pour l’exécuter.',
      );
    await exigerAccordGlobal();
    switch (c.action) {
      case 'applications':
        return {
          applications: (await applications())
            .map((a) => a.nom)
            .sort()
            .slice(0, 400),
        };
      case 'fermer': {
        // Retour en arrière : seulement une fenêtre que Six a lui-même ouverte (fermeture normale, l'application
        // propose d'enregistrer si besoin).
        const cible = String(c.fenetre ?? fenetreActive ?? '');
        if (!ouvertesParSix.has(cible))
          throw new Error(
            'Six ne ferme que les fenêtres qu’il a lui-même ouvertes : demande à la personne.',
          );
        await envoyer({ action: 'fermer', fenetre: cible });
        ouvertesParSix.delete(cible);
        if (fenetreActive === cible) fenetreActive = null;
        return { fait: 'fermeture demandée (l’application peut proposer d’enregistrer)' };
      }
      // Logiciel lent à démarrer (écran de chargement) : Six attend, puis voit les fenêtres ouvertes.
      case 'attendre': {
        const secondes = Math.min(30, Math.max(1, Number(c.secondes) || 5));
        await new Promise((r) => setTimeout(r, secondes * 1000));
        return { attendu: secondes, ...(await piloter({ action: 'fenetres' })) };
      }
      case 'fenetres': {
        const { fenetres } = await envoyer({ action: 'fenetres' });
        // Titres seulement pour les applications déjà autorisées : les autres ne montrent que leur nom.
        return {
          fenetres: fenetres
            .filter((f) => !estSixLuiMeme(f.chemin))
            .map((f) => ({
              fenetre: f.fenetre,
              app: f.app,
              titre: autorisees.has(String(f.app).toLowerCase()) ? f.titre : '',
            })),
        };
      }
      case 'focaliser': {
        const f = await appDe(c.fenetre);
        await exigerApplication(f.app, f.chemin);
        await envoyer({ action: 'focaliser', fenetre: f.fenetre });
        fenetreActive = f.fenetre;
        return { fait: 'fenêtre au premier plan', app: f.app, titre: f.titre };
      }
      case 'observer': {
        if (!c.fenetre) await devant();
        const f = await appDe(c.fenetre ?? fenetreActive ?? undefined);
        await exigerApplication(f.app, f.chemin);
        fenetreActive = f.fenetre;
        await devant();
        const r = await envoyer({ action: 'observer', fenetre: f.fenetre });
        derniere = String(r.app || '').toLowerCase();
        // Les valeurs des champs de mot de passe ne sont jamais lues ; on les signale seulement.
        r.elements = (r.elements || []).map((e) => (e.motDePasse ? { ...e, valeur: '' } : e));
        return r;
      }
      case 'capture': {
        const f = await appDe(undefined);
        await exigerApplication(f.app, f.chemin);
        return { app: f.app, ...(await capture()) };
      }
      // Les actions visent la FENÊTRE DE TRAVAIL (celle que Six a ouverte ou observée), pas la fenêtre active : la
      // personne peut réduire Six ou utiliser une autre application, Six continue (en arrière-plan si besoin). Le
      // module ne tape jamais au clavier si la fenêtre active n'est pas exactement la fenêtre de travail.
      case 'cliquer':
      case 'remplir': {
        const f = await fenetreDeTravail();
        if (!derniere || derniere !== String(f.app).toLowerCase())
          throw new Error(
            'Observe d’abord la fenêtre de travail (les repères viennent de la dernière observation).',
          );
        const cible = await envoyer({ action: 'cible', element: String(c.element || '') });
        if (cible.motDePasse)
          throw new Error('Champ de mot de passe : laisse la personne le remplir.');
        if (c.action === 'cliquer' && ENGAGEANT.test(cible.nom || ''))
          throw new Error(
            `Action engageante (« ${cible.nom} ») : laisse la personne cliquer elle-même.`,
          );
        return envoyer(
          c.action === 'cliquer'
            ? { action: 'cliquer', element: String(c.element), fenetre: f.fenetre }
            : {
                action: 'remplir',
                element: String(c.element),
                texte: String(c.texte ?? '').slice(0, 2000),
                fenetre: f.fenetre,
              },
        );
      }
      case 'taper': {
        const f = await fenetreDeTravail();
        const texte = String(c.texte ?? '').slice(0, 8000);
        // Le même texte, retapé dans la même fenêtre juste après : presque toujours une répétition (l'agent croit
        // que la frappe a échoué). On refuse et on lui dit de vérifier.
        const cle = `${f.fenetre}:${texte}`;
        if (
          texte.length > 20 &&
          derniereFrappe?.cle === cle &&
          Date.now() - derniereFrappe.quand < 5 * 60_000
        )
          throw new Error(
            'Ce texte vient déjà d’être tapé dans cette fenêtre. Observe la fenêtre pour vérifier au lieu de le retaper.',
          );
        // Délai selon la longueur : une frappe longue n'est pas un échec (sinon l'agent retape tout).
        const r = await envoyer(
          { action: 'taper', texte, fenetre: f.fenetre },
          Math.min(180_000, DELAI_MS + texte.length * 60),
        );
        derniereFrappe = { cle, quand: Date.now() };
        return { ...r, caracteres: texte.length };
      }
      case 'raccourci': {
        const touches = String(c.touches || '').trim();
        if (!touches || RACCOURCIS_INTERDITS.test(touches)) throw new Error('Raccourci refusé.');
        const f = await fenetreDeTravail();
        return envoyer({ action: 'raccourci', touches, fenetre: f.fenetre });
      }
      case 'ouvrir': {
        const choix = trouverApplication(await applications(), c.app);
        const nom = choix.nom;
        await exigerApplication(nom, '');
        const r = await envoyer({ action: 'ouvrir', appid: choix.id });
        // La nouvelle fenêtre est devant la personne ; elle devient la fenêtre de travail (même accord pour son
        // processus : la personne vient d'autoriser cette application).
        if (r.fenetre) {
          fenetreActive = String(r.fenetre);
          ouvertesParSix.add(String(r.fenetre));
          if (r.app && !INTERDITES.has(String(r.app).toLowerCase()) && !estSixLuiMeme(r.chemin))
            autorisees.add(String(r.app).toLowerCase());
        }
        // L'agent vérifie que c'est bien l'application demandée (sinon il ferme celle-ci et ouvre la bonne).
        return {
          fait: r.fait,
          demande: String(c.app),
          ouverte: nom,
          fenetre: r.fenetre,
          titre: r.titre,
        };
      }
      default:
        throw new Error('Action inconnue.');
    }
  }

  return {
    piloter,
    modeFocus,
    /** Réglages : autorisations permanentes, et leur retrait (sans arrêter une tâche en cours). */
    autorisations: () => ({
      global: permanentes.global,
      apps: [...permanentes.apps],
      active: permanentes.active,
    }),
    /** Réglage « Contrôle de l'ordinateur » (13/12) : activé (accords demandés comme d'habitude) ou désactivé. */
    activerControle: (oui) => {
      permanentes.active = oui === true;
      if (!permanentes.active) accordGlobal = false;
      garderPermanentes();
    },
    retirerAutorisations: () => {
      permanentes.global = false;
      permanentes.apps.clear();
      garderPermanentes();
      return { global: false, apps: [], active: permanentes.active };
    },
    arreter: () => {
      modeFocus(false);
      try {
        globalShortcut.unregister('CommandOrControl+Alt+Escape');
      } catch {
        /* rien */
      }
      if (aide) aide.kill();
    },
  };
}

module.exports = { creerOrdinateur, trouverApplication, ENGAGEANT, INTERDITES };
