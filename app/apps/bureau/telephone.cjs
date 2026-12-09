'use strict';
/**
 * Pilotage d'un téléphone Android par Six (app de bureau), sur le modèle de ZEUS (zeuscore/tools/phone.py) :
 * - ADB, l'outil officiel d'Android, branché en USB ou en débogage sans fil ;
 * - lecture de l'écran par « uiautomator dump » : les éléments utiles sont numérotés, la page peut dire « touche le 4 » ;
 * - gestes par « input tap / swipe / keyevent », texte par « input text », ou par le clavier ADBKeyboard pour les accents ;
 * - ouverture d'une app par son nom, d'une adresse web.
 *
 * Sécurité : aucune commande shell libre (l'agent ne choisit que des gestes connus) ; une seule autorisation demandée
 * à la personne par lancement de l'app (ctx.demander) avant le premier geste ; l'écran sécurisé et les réglages de
 * sécurité ne sont pas lisibles. Les dépendances sont injectées (tests sans téléphone).
 */
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TEMPS_MAX = 30_000;
const ELEMENTS_MAX = 120;
const TOUCHES = {
  HOME: 3,
  BACK: 4,
  ENTER: 66,
  TAB: 61,
  ESCAPE: 111,
  RECENTS: 187,
  MENU: 82,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  POWER: 26,
  DELETE: 67,
  SPACE: 62,
  PAGE_UP: 92,
  PAGE_DOWN: 93,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
};
const ADBKEYBOARD = 'com.android.adbkeyboard';

/** Exécution réelle d'adb (remplaçable dans les tests). Renvoie la sortie texte, ou lève une erreur. */
function executerAdb(adb, args, { binaire = false, timeout = TEMPS_MAX } = {}) {
  return new Promise((resoudre, rejeter) => {
    execFile(
      adb,
      args,
      { timeout, encoding: binaire ? 'buffer' : 'utf8', maxBuffer: 20 * 1024 * 1024 },
      (erreur, sortie) => {
        if (erreur)
          rejeter(
            new Error(
              (erreur.stderr || erreur.message || 'échec adb').toString().trim().slice(0, 300),
            ),
          );
        else resoudre(sortie);
      },
    );
  });
}

/** Cherche adb : SIX_ADB, puis le PATH, puis les emplacements de l'outil Android de Six (platform-tools). */
function trouverAdb(env = process.env) {
  if (env.SIX_ADB && fs.existsSync(env.SIX_ADB)) return env.SIX_ADB;
  const nom = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const dossiers = (env.PATH || '').split(path.delimiter).filter(Boolean);
  const dossierSix = path.join(
    env.LOCALAPPDATA || os.homedir(),
    'Six',
    'android-tools',
    'platform-tools',
  );
  for (const d of [dossierSix, ...dossiers]) {
    const p = path.join(d, nom);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** Une seule ligne de texte, sans caractère qui casserait la commande du téléphone. */
function nettoyer(texte, max = 200) {
  const propre = Array.from(String(texte ?? ''), (c) =>
    c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c,
  );
  return propre.join('').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Décode les entités XML d'un attribut uiautomator. */
function entites(s) {
  return String(s ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Attributs d'un nœud <node ...> de uiautomator. */
function attributs(balise) {
  const out = {};
  for (const m of balise.matchAll(/([\w-]+)="([^"]*)"/g)) out[m[1]] = entites(m[2]);
  return out;
}

/** Centre d'un élément à partir de « [x1,y1][x2,y2] ». */
function centre(bounds) {
  const m = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(bounds || '');
  if (!m) return null;
  const [x1, y1, x2, y2] = m.slice(1).map(Number);
  if (x2 <= x1 || y2 <= y1) return null;
  return {
    x: Math.round((x1 + x2) / 2),
    y: Math.round((y1 + y2) / 2),
    largeur: x2 - x1,
    hauteur: y2 - y1,
  };
}

/**
 * Arbre uiautomator → éléments utiles, numérotés dans l'ordre de lecture (comme ZEUS). Un élément est retenu s'il
 * est cliquable ou s'il porte un texte ou une description ; les champs de mot de passe ne sont jamais lus.
 */
function analyserEcran(xml) {
  const elements = [];
  let pkg = '';
  for (const [balise] of String(xml).matchAll(/<node\b[^>]*>/g)) {
    const a = attributs(balise);
    if (!pkg && a.package) pkg = a.package;
    if (a.password === 'true') continue;
    const texte = nettoyer(a.text);
    const description = nettoyer(a['content-desc']);
    const cliquable = a.clickable === 'true';
    if (!cliquable && !texte && !description) continue;
    if (a.enabled === 'false' && !texte) continue;
    const c = centre(a.bounds);
    if (!c) continue;
    elements.push({
      n: elements.length + 1,
      type: a.class ? a.class.split('.').pop() : '',
      texte: texte || description,
      cliquable,
      x: c.x,
      y: c.y,
      id: a['resource-id'] ? a['resource-id'].split('/').pop() : '',
    });
    if (elements.length >= ELEMENTS_MAX) break;
  }
  return { pkg, elements };
}

function formaterEcran(ecran) {
  return ecran.elements
    .map(
      (e) =>
        `${e.n}. ${e.type ? `[${e.type}] ` : ''}${e.texte || '(sans nom)'}${e.cliquable ? ' (touchable)' : ''}`,
    )
    .join('\n');
}

/**
 * @param {{
 *   adb?: string | null,
 *   executer?: (adb: string, args: string[], opts?: object) => Promise<string | Buffer>,
 *   demander?: (d: { titre: string, texte: string }) => Promise<boolean | string>,
 *   dossierTemp?: string,
 * }} [options]
 */
function creerTelephone(options = {}) {
  const executer = options.executer || executerAdb;
  const dossierTemp = options.dossierTemp || os.tmpdir();
  let adb = options.adb === undefined ? trouverAdb() : options.adb;
  let autorise = false;
  let serie = null;
  let ecranCourant = null; // dernier écran lu : les numéros ne valent que pour lui

  function adbDisponible() {
    if (!adb)
      throw new Error(
        "L'outil ADB (Android) n'est pas installé : installe platform-tools ou indique SIX_ADB.",
      );
  }

  async function adbSur(args, opts) {
    adbDisponible();
    const prefixe = serie ? ['-s', serie] : [];
    return executer(adb, [...prefixe, ...args], opts);
  }

  async function shell(commande, opts) {
    return String((await adbSur(['shell', commande], opts)) ?? '');
  }

  /** Premier téléphone en « device » (autorisé) ; sinon une erreur qui dit quoi faire. */
  async function connecter() {
    adbDisponible();
    const sortie = String((await executer(adb, ['devices'])) ?? '');
    const appareils = sortie
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((p) => p.length >= 2)
      .map(([s, etat]) => ({ serie: s, etat }));
    const pret = appareils.find((a) => a.etat === 'device');
    if (pret) {
      serie = pret.serie;
      return serie;
    }
    if (appareils.some((a) => a.etat === 'unauthorized'))
      throw new Error(
        'Téléphone branché mais pas autorisé : accepte le débogage USB sur le téléphone, puis réessaie.',
      );
    throw new Error(
      'Aucun téléphone prêt : branche-le en USB avec le débogage USB activé (ou associe-le en débogage sans fil).',
    );
  }

  async function verifierAcces() {
    if (autorise) return;
    const reponse = options.demander
      ? await options.demander({
          titre: 'Six veut piloter le téléphone',
          texte:
            "Six peut lire l'écran du téléphone et le toucher, taper du texte et ouvrir des applis, jusqu'à la fin de cette session. Vous pouvez arrêter à tout moment.",
        })
      : false;
    if (reponse !== true && reponse !== 'oui')
      throw new Error('Accès au téléphone refusé par la personne.');
    autorise = true;
  }

  async function prepare() {
    await verifierAcces();
    if (!serie) await connecter();
  }

  /** Lit l'écran : nombre d'éléments, numérotés pour les gestes suivants. */
  async function lireEcran() {
    await prepare();
    let xml = '';
    for (let essai = 0; essai < 3 && !xml; essai++) {
      const brut = await shell(
        `rm -f /sdcard/six_ui.xml; uiautomator dump /sdcard/six_ui.xml >/dev/null 2>&1; cat /sdcard/six_ui.xml`,
      );
      const i = brut.indexOf('<?xml');
      const j = brut.lastIndexOf('</hierarchy>');
      if (i >= 0 && j > i) xml = brut.slice(i, j + '</hierarchy>'.length);
      else await new Promise((r) => setTimeout(r, 700 * (essai + 1)));
    }
    if (!xml)
      throw new Error("Impossible de lire l'écran (animation en cours, écran sécurisé ou éteint).");
    const ecran = analyserEcran(xml);
    ecranCourant = ecran;
    return { app: ecran.pkg, elements: ecran.elements, texte: formaterEcran(ecran) };
  }

  /** Point touché : soit un numéro de l'écran lu, soit des coordonnées. */
  function pointDe(cible) {
    if (cible && typeof cible === 'object' && 'n' in cible) {
      if (!ecranCourant)
        throw new Error(
          "Lis d'abord l'écran (lire) : les numéros ne valent que pour l'écran affiché.",
        );
      const e = ecranCourant.elements.find((x) => x.n === Number(cible.n));
      if (!e) throw new Error("Numéro inconnu sur l'écran : relis l'écran.");
      return { x: e.x, y: e.y };
    }
    const x = Math.round(Number(cible?.x)),
      y = Math.round(Number(cible?.y));
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0)
      throw new Error('Coordonnées invalides.');
    return { x, y };
  }

  async function geste(commande) {
    await prepare();
    switch (commande.action) {
      case 'lire':
        return lireEcran();
      case 'toucher': {
        const p = pointDe(commande);
        await shell(`input tap ${p.x} ${p.y}`);
        ecranCourant = null;
        return { touche: p };
      }
      case 'appui-long': {
        const p = pointDe(commande);
        await shell(`input swipe ${p.x} ${p.y} ${p.x} ${p.y} 900`);
        ecranCourant = null;
        return { appui: p };
      }
      case 'glisser': {
        const a = pointDe(commande.depart || commande),
          b = pointDe(commande.arrivee || {});
        const ms = Math.min(Math.max(Math.round(Number(commande.duree) || 350), 100), 3000);
        await shell(`input swipe ${a.x} ${a.y} ${b.x} ${b.y} ${ms}`);
        ecranCourant = null;
        return { glisse: [a, b] };
      }
      case 'touche': {
        const nom = String(commande.touche || '').toUpperCase();
        if (!(nom in TOUCHES))
          throw new Error(`Touche non autorisée (${Object.keys(TOUCHES).join(', ')}).`);
        await shell(`input keyevent ${TOUCHES[nom]}`);
        ecranCourant = null;
        return { touche: nom };
      }
      case 'taper':
        return taper(String(commande.texte ?? '').slice(0, 500));
      case 'ouvrir-app':
        return ouvrirApp(String(commande.nom ?? ''));
      case 'ouvrir-adresse':
        return ouvrirAdresse(String(commande.url ?? ''));
      case 'statut':
        return statut();
      default:
        throw new Error('Geste de téléphone inconnu.');
    }
  }

  /** Texte : ADBKeyboard si installé (accents, emoji), sinon « input text » pour l'ASCII. */
  async function taper(texte) {
    if (!texte) return { tape: 0 };
    const clavier = await shell(`pm list packages ${ADBKEYBOARD}`);
    if (clavier.includes(ADBKEYBOARD)) {
      const b64 = Buffer.from(texte, 'utf8').toString('base64');
      await shell(`am broadcast -a ADB_INPUT_B64 --es msg ${b64}`);
      return { tape: texte.length, clavier: 'adbkeyboard' };
    }
    if (!/^[\x20-\x7e]*$/.test(texte))
      throw new Error(
        'Texte avec accents : installe le clavier ADBKeyboard sur le téléphone pour le taper.',
      );
    const echappe = texte.replace(/[^A-Za-z0-9]/g, (c) => (c === ' ' ? '%s' : `\\${c}`));
    await shell(`input text ${echappe}`);
    return { tape: texte.length, clavier: 'input' };
  }

  /** App par nom ou par identifiant de paquet (com.exemple.app), comme ZEUS. */
  async function ouvrirApp(nom) {
    const cherche = nettoyer(nom, 80).toLowerCase();
    if (!cherche) throw new Error("Nom d'application manquant.");
    let paquet = cherche;
    if (!cherche.includes('.')) {
      const liste = (await shell('pm list packages'))
        .split('\n')
        .map((l) => l.replace('package:', '').trim());
      const trouve = liste.filter(
        (p) => p && p.toLowerCase().includes(cherche.replace(/\s+/g, '')),
      );
      if (trouve.length === 0)
        throw new Error(`Application « ${nom} » introuvable sur le téléphone.`);
      paquet = trouve[0];
    }
    if (!/^[a-z0-9_.]+$/i.test(paquet)) throw new Error("Identifiant d'application invalide.");
    await shell(`monkey -p ${paquet} -c android.intent.category.LAUNCHER 1`);
    ecranCourant = null;
    return { ouvert: paquet };
  }

  async function ouvrirAdresse(url) {
    let u;
    try {
      u = new URL(url);
    } catch {
      throw new Error('Adresse invalide.');
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:')
      throw new Error('Seules les adresses web (http/https) sont ouvertes.');
    await shell(`am start -a android.intent.action.VIEW -d '${u.href.replace(/'/g, '')}'`);
    ecranCourant = null;
    return { ouvert: u.href };
  }

  async function statut() {
    await prepare();
    const batterie = await shell('dumpsys battery');
    const niveau = /level:\s*(\d+)/.exec(batterie);
    const focus = await shell('dumpsys window | grep -m1 mCurrentFocus');
    return {
      appareil: serie,
      batterie: niveau ? Number(niveau[1]) : null,
      premierPlan: nettoyer(focus, 160),
    };
  }

  /** Capture de l'écran du téléphone (PNG en data URL), pour une question du type « que vois-tu ». */
  async function capture() {
    await prepare();
    await shell('screencap -p /sdcard/six_capture.png');
    const dossier = fs.mkdtempSync(path.join(dossierTemp, 'six-tel-'));
    const local = path.join(dossier, 'capture.png');
    try {
      await adbSur(['pull', '/sdcard/six_capture.png', local]);
      const octets = fs.readFileSync(local);
      return `data:image/png;base64,${octets.toString('base64')}`;
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
      await shell('rm -f /sdcard/six_capture.png').catch(() => {});
    }
  }

  return {
    /** Commandes venues de l'agent (une par geste) ; renvoie le résultat ou lève une erreur lisible. */
    piloter: (commande) => {
      if (!commande || typeof commande !== 'object')
        throw new Error('Commande de téléphone invalide.');
      if (commande.action === 'capture') return capture();
      return geste(commande);
    },
    /** Vrai si adb est trouvé (pour afficher l'outil seulement quand il peut marcher). */
    disponible: () => Boolean(adb),
    /** Oublie l'autorisation et le téléphone choisi (fin de session). */
    arreter: () => {
      autorise = false;
      serie = null;
      ecranCourant = null;
    },
  };
}

module.exports = { creerTelephone, analyserEcran, centre, trouverAdb, TOUCHES };
