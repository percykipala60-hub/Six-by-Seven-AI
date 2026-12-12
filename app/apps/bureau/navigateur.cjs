'use strict';
/**
 * Navigateur de Cosinus dans l'app de bureau : de vrais onglets Chromium (WebContentsView), posés sur la zone du
 * volet que l'app indique. Un seul onglet visible à la fois (l'onglet actif).
 *
 * Commandes reçues de l'app (preload.cjs → six:navigateur) : afficher / cacher (place du volet), ouvrir une adresse
 * dans l'onglet actif, précédent / suivant / recharger, onglets (nouveau, choisir, fermer), rechercher dans la page,
 * zoom, et le menu « ⋯ » (menu natif, au-dessus de la page).
 *
 * Chaque discussion (Chat ou Cosinus) a ses propres onglets et son propre profil (cookies, connexions aux sites) :
 * rien ne passe d'une discussion à l'autre. L'app indique la discussion affichée (commande « contexte »).
 * Une discussion sans message est un brouillon (« chat:nouvelle », « cosinus:nouvelle ») : au premier message, l'app
 * le transmet à la discussion (commande « contexte-adopter ») et un brouillon vierge repart.
 * Les onglets de chaque discussion sont mémorisés (six-navigateur.json) : ils se rouvrent au retour, même après un
 * redémarrage de l'app.
 *
 * Documents, comme dans Edge ou Chrome : les PDF s'affichent dans l'onglet (lecteur de Chromium), ainsi que les
 * images, vidéos, textes. Les fichiers de l'ordinateur s'ouvrent quand la personne les choisit (menu « Ouvrir un
 * fichier… », Ctrl+O, chemin tapé dans la barre d'adresse, fichier glissé sur la page). Ce que Chromium n'affiche pas
 * (Word, Excel, PowerPoint) va à l'afficheur de Six (l'app le montre à la place de la page), sans passer par Office. Un site ne peut pas ouvrir de fichier de l'ordinateur (Chromium l'interdit).
 *
 * Sécurité : profils séparés de l'app, ni Node ni accès aux fichiers pour les pages, aucune autorisation d'office,
 * téléchargements toujours demandés (fenêtre « Enregistrer sous »).
 */
const { createHash, randomBytes } = require('node:crypto');

/** Barres fines (6 px, sans flèches) injectées dans les pages du navigateur, à la place de celles du site. */
const BARRES_FINES = `
::-webkit-scrollbar { width: 6px !important; height: 6px !important; }
::-webkit-scrollbar-button { display: none !important; width: 0 !important; height: 0 !important; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent !important; }
::-webkit-scrollbar-thumb { border-radius: 6px !important; background: rgba(128, 128, 128, 0.45) !important; }
::-webkit-scrollbar-thumb:hover { background: rgba(128, 128, 128, 0.7) !important; }
`;
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { WebContentsView, Menu, shell, clipboard, dialog, session, app } = require('electron');

// Profil d'avant la séparation par discussion (et des pages ouvertes hors discussion).
const PARTITION = 'persist:cosinus';
const CONTEXTE = /^(chat|cosinus):[A-Za-z0-9_-]{1,80}$/;
// Discussions gardées ouvertes en même temps ; au-delà, les onglets de la plus ancienne se ferment (ses cookies
// restent dans son profil).
const GROUPES_MAX = 6;
// Discussions dont les onglets sont mémorisés (les plus anciennes sont oubliées au-delà).
const MEMOIRE_MAX = 300;

// Agent de Six (Six en ligne pilote ce navigateur, voir agir) : monde isolé propre, scripts fixes (jamais de code
// fourni par le modèle). Chaque observation pose des repères neufs sur les éléments visibles ; les champs secrets
// (mot de passe, carte, code à usage unique, fichier) ne sont jamais repérés.
const MONDE_AGENT = 1618;
const SCRIPT_OBSERVER = `(() => {
  document.querySelectorAll('[data-six-agent]').forEach((e) => e.removeAttribute('data-six-agent'));
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.disabled;
  };
  const elements = [];
  const sel = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]';
  for (const el of document.querySelectorAll(sel)) {
    if (elements.length >= 70) break;
    const type = (el.getAttribute('type') || el.tagName).toLowerCase();
    const secret = /password|hidden|file/.test(el.type || '') ||
      /password|one-time-code|cc-/.test(el.getAttribute('autocomplete') || '');
    if (secret || !visible(el)) continue;
    const nom = (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) ||
      el.getAttribute('placeholder') || el.innerText || el.getAttribute('title') || '').trim().replace(/\\s+/g, ' ').slice(0, 120);
    const id = Math.random().toString(36).slice(2, 10);
    el.setAttribute('data-six-agent', id);
    elements.push({ id, nom, type: el.isContentEditable && type === 'div' ? 'textarea' : type });
  }
  return { url: location.href, titre: document.title, elements,
    texte: ((document.body && document.body.innerText) || '').slice(0, 6500) };
})()`;
/** Élément repéré : amené à l'écran, centre renvoyé (et, pour un champ, son texte sélectionné pour être remplacé). */
const scriptViser = (id, champ) => `(() => {
  const el = document.querySelector('[data-six-agent="${id}"]');
  if (!el) return null;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  if (${champ}) {
    el.focus();
    if (typeof el.select === 'function') el.select();
    else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  const b = el.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
})()`;
const GESTES_AGENT = [
  'ouvrir',
  'observer',
  'cliquer',
  'remplir',
  'touche',
  'retour',
  'avant',
  'defiler',
];
// Touches que Six peut presser dans la page (noms reçus → codes Electron) ; jamais de raccourci (Ctrl, Alt).
const TOUCHES_AGENT = {
  Entree: 'Return',
  Echap: 'Escape',
  Tab: 'Tab',
  Haut: 'Up',
  Bas: 'Down',
  Gauche: 'Left',
  Droite: 'Right',
  PageSuivante: 'PageDown',
  PagePrecedente: 'PageUp',
};

/** Une vraie touche du clavier dans la page (comme la personne l'appuierait). */
function presser(w, code) {
  w.sendInputEvent({ type: 'keyDown', keyCode: code });
  if (code === 'Return') w.sendInputEvent({ type: 'char', keyCode: '\r' });
  w.sendInputEvent({ type: 'keyUp', keyCode: code });
}

// Sélection en direct (voir selectionner) : monde isolé propre à Six, et ses scripts.
const MONDE_SELECTION = 1617;
const SCRIPT_SELECTION = `(() => new Promise((fini) => {
  const S = window.__sixSel || (window.__sixSel = { n: 0, badges: [] });
  if (S.stop) S.stop();
  const cadre = document.createElement('div');
  cadre.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #4f7cff;' +
    'background:rgba(79,124,255,.12);border-radius:4px;transition:all .06s;display:none';
  document.documentElement.appendChild(cadre);
  const curseur = document.createElement('style');
  curseur.textContent = '*{cursor:crosshair!important}';
  document.documentElement.appendChild(curseur);
  const viser = (e) => {
    const el = e.target;
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    Object.assign(cadre.style, { display: 'block', left: r.left + 'px', top: r.top + 'px',
      width: r.width + 'px', height: r.height + 'px' });
  };
  const bloquer = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
  const chemin = (el) => {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && parts.length < 5; n = n.parentElement) {
      if (n.id) { parts.unshift('#' + CSS.escape(n.id)); break; }
      let i = 1; for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
      parts.unshift(n.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
    }
    return parts.join(' > ');
  };
  const choisir = (e) => {
    bloquer(e);
    const el = e.target;
    const r = el.getBoundingClientRect();
    S.n += 1;
    const b = document.createElement('div');
    b.textContent = String(S.n);
    b.style.cssText = 'position:absolute;z-index:2147483647;pointer-events:none;min-width:20px;height:20px;padding:0 5px;' +
      'border-radius:10px;background:#4f7cff;color:#fff;font:700 12px/20px system-ui,sans-serif;text-align:center;' +
      'box-shadow:0 2px 6px rgba(0,0,0,.35);left:' + (r.left + scrollX - 8) + 'px;top:' + (r.top + scrollY - 8) + 'px';
    document.documentElement.appendChild(b);
    S.badges.push(b);
    const lien = el.closest && el.closest('a');
    const texte = (el.innerText || el.value || el.alt || el.title || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
    arreter({ n: S.n, balise: el.tagName.toLowerCase(), texte: texte.slice(0, 300), lien: lien ? lien.href : '',
      selecteur: chemin(el), x: r.left, y: r.top, largeur: r.width, hauteur: r.height,
      page: { largeur: innerWidth, hauteur: innerHeight } });
  };
  const touche = (e) => { if (e.key === 'Escape') { bloquer(e); arreter(null); } };
  const evts = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick', 'dblclick', 'contextmenu'];
  function arreter(res) {
    removeEventListener('mousemove', viser, true);
    removeEventListener('click', choisir, true);
    removeEventListener('keydown', touche, true);
    evts.forEach((t) => removeEventListener(t, bloquer, true));
    cadre.remove(); curseur.remove(); S.stop = null;
    fini(res);
  }
  S.stop = () => arreter(null);
  addEventListener('mousemove', viser, true);
  addEventListener('click', choisir, true);
  addEventListener('keydown', touche, true);
  evts.forEach((t) => addEventListener(t, bloquer, true));
}))()`;
const SCRIPT_FIN_SELECTION = `(() => { const S = window.__sixSel; if (S) { if (S.stop) S.stop();
  S.badges.forEach((b) => b.remove()); } window.__sixSel = null; return true; })()`;

/** Mémoire du navigateur : profil et onglets (adresses) de chaque discussion. */
const fichierMemoire = () => path.join(app.getPath('userData'), 'six-navigateur.json');
function lireMemoire() {
  try {
    const d = JSON.parse(fs.readFileSync(fichierMemoire(), 'utf8'));
    return {
      partitions: d && typeof d.partitions === 'object' ? d.partitions : {},
      onglets: d && typeof d.onglets === 'object' ? d.onglets : {},
      verifs: d && Array.isArray(d.verifs) ? d.verifs : [],
    };
  } catch {
    return { partitions: {}, onglets: {}, verifs: [] };
  }
}
/**
 * Marques « vérification réussie » des sites (« Je ne suis pas un robot » de Google, contrôle de Cloudflare) : retenues
 * une fois pour toutes et données à tous les profils (12/12 : chaque nouvelle discussion a un profil neuf, et la
 * vérification revenait à chaque onglet). Le reste du profil de chaque discussion reste séparé.
 */
const MARQUE_VERIF = /^(GOOGLE_ABUSE_EXEMPTION|cf_clearance)$/;
const ONGLETS_MAX = 12;
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

const web = (u) => {
  try {
    const p = new URL(u).protocol;
    return p === 'https:' || p === 'http:';
  } catch {
    return false;
  }
};
/**
 * Adresse que l'agent peut ouvrir : page web publique (le serveur l'a déjà vérifié ; refait ici pour ne jamais
 * laisser l'agent atteindre cet ordinateur ou son réseau local par une adresse écrite en clair).
 */
const webPublique = (u) => {
  if (!web(u)) return false;
  const { hostname, username, password } = new URL(u);
  if (username || password) return false;
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!h || h === 'localhost' || /\.(localhost|local|internal|lan|home)$/.test(h)) return false;
  if (require('node:net').isIP(h) === 4) {
    const [a, b] = h.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  // IPv6 écrite en clair : le serveur ne propose que des noms de sites ; par prudence, aucune n'est ouverte.
  return !h.includes(':');
};
const fichier = (u) => {
  try {
    return new URL(u).protocol === 'file:';
  } catch {
    return false;
  }
};
/** Page web ou fichier de l'ordinateur : ce qu'un onglet peut afficher. */
const ouvrable = (u) => web(u) || fichier(u);
// Documents de bureautique : Chromium ne les affiche pas, l'afficheur de Six s'en charge.
const BUREAUTIQUE = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$/i;
// Ouverts dans l'onglet quand ils viennent d'être téléchargés (comme Edge pour les PDF).
const A_AFFICHER = /\.(pdf|png|jpe?g|gif|webp|svg|txt|mp4|webm|mp3)$/i;

/** Adresse reçue : un chemin Windows (« C:\\…\\x.pdf », guillemets de « Copier en tant que chemin » compris) devient file://. */
function versAdresse(texte) {
  if (typeof texte !== 'string' || texte.length > 4000) return '';
  const t = texte.trim().replace(/^"(.*)"$/, '$1');
  if (/^[a-z]:[\\/]/i.test(t) || /^\\\\[^\\]/.test(t)) return pathToFileURL(t).href;
  return ouvrable(t) ? t : '';
}
const cheminDe = (u) => {
  try {
    return fileURLToPath(u);
  } catch {
    return '';
  }
};
const sans = (objet, cle) => Object.fromEntries(Object.entries(objet).filter(([c]) => c !== cle));
const borne = (v, min, max) => Math.round(Math.min(max, Math.max(min, Number(v) || 0)));

/**
 * @param {{ fenetre: () => import('electron').BrowserWindow | null,
 *           appli: () => import('electron').WebContentsView | null,
 *           barre: number,
 *           depuisApp: (e: import('electron').IpcMainInvokeEvent) => boolean }} ctx
 */
function creerNavigateur(ctx) {
  /** Onglets de la discussion affichée. @type {Map<number, WebContentsView>} */
  let onglets = new Map();
  let actif = 0;
  let contexte = 'defaut';
  let partition = PARTITION;
  /** Discussions mises de côté (les plus anciennes d'abord). @type {Map<string, { onglets: Map<number, WebContentsView>, actif: number }>} */
  const groupes = new Map();
  const preparees = new Set();
  /** Adresse demandée à un onglet, gardée tant que sa page n'a pas encore d'adresse (chargement en cours). */
  const voulues = new WeakMap();
  const adresseDe = (v) => v.webContents.getURL() || voulues.get(v) || '';
  /** @type {{ partitions: Record<string, string>, onglets: Record<string, { urls: string[], actif: number }>, verifs: Record<string, unknown>[] }} */
  let memoire = null;
  let minuterieMemoire = null;
  const lireMem = () => (memoire ??= lireMemoire());
  function sauverMemoire() {
    clearTimeout(minuterieMemoire);
    minuterieMemoire = setTimeout(() => {
      const m = lireMem();
      // Les plus anciennes d'abord (ordre d'insertion) : on ne garde que les dernières.
      m.onglets = Object.fromEntries(Object.entries(m.onglets).slice(-MEMOIRE_MAX));
      try {
        fs.writeFileSync(fichierMemoire(), JSON.stringify(m));
      } catch {
        /* disque plein ou dossier en lecture seule : la mémoire reste pour cette session */
      }
    }, 600);
  }
  const partitionDe = (c) =>
    c === 'defaut'
      ? PARTITION
      : (lireMem().partitions[c] ??
        `persist:six-${createHash('sha256').update(c).digest('hex').slice(0, 24)}`);
  /** Garde les adresses des onglets de la discussion affichée (rouverts au retour). */
  function noterOnglets() {
    if (contexte === 'defaut') return;
    const m = lireMem();
    const ids = [...onglets.keys()];
    const urls = ids.map((id) => adresseDe(onglets.get(id)));
    const gardes = urls.filter(ouvrable);
    // Retirée puis remise : la discussion passe en dernier (la plus récente).
    m.onglets = sans(m.onglets, contexte);
    if (gardes.length)
      m.onglets[contexte] = {
        urls: gardes.slice(0, ONGLETS_MAX),
        actif: Math.max(0, gardes.indexOf(urls[ids.indexOf(actif)])),
      };
    sauverMemoire();
  }
  let suivant = 1;
  let visible = false;
  let bornes = { x: 0, y: 0, width: 0, height: 0 };

  const versApp = (canal, donnees) => ctx.appli()?.webContents.send(canal, donnees);
  const vueActive = () => onglets.get(actif) ?? null;

  function envoyerEtat() {
    const v = vueActive();
    if (!v) return;
    const w = v.webContents;
    versApp('six:navigateur-etat', {
      url: w.getURL(),
      titre: w.getTitle(),
      charge: w.isLoading(),
      retour: w.navigationHistory.canGoBack(),
      avant: w.navigationHistory.canGoForward(),
      zoom: Math.round(w.getZoomFactor() * 100),
    });
  }

  function envoyerOnglets() {
    noterOnglets();
    const etat = {
      actif,
      onglets: [...onglets].map(([id, v]) => ({
        id,
        titre: v.webContents.getTitle() || v.webContents.getURL() || 'Nouvel onglet',
        url: v.webContents.getURL(),
        charge: v.webContents.isLoading(),
      })),
    };
    versApp('six:navigateur-onglets', etat);
    // Les mêmes onglets dans la barre du haut (au-dessus du volet, comme dans Claude).
    ctx.surOnglets?.(etat);
  }

  function placer() {
    for (const [id, v] of onglets) {
      const montrer = visible && id === actif;
      if (montrer) v.setBounds(bornes);
      v.setVisible(montrer);
    }
    placerCouche();
  }

  /*
   * Couche de la barre de saisie (flottant.html) : petite vue transparente posée PAR-DESSUS le site, à la place et à la
   * taille exactes de la barre (ou du logo rond quand la discussion est réduite). Le reste du site reste cliquable.
   * L'app indique sa place et son état (commande « flottant ») ; la couche renvoie ses actions à l'app.
   */
  let couche = null;
  let coucheBornes = null;
  let coucheVisible = false;
  let coucheEtat = null;
  function vueCouche() {
    if (couche) return couche;
    const f = ctx.fenetre();
    if (!f) return null;
    couche = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, 'flottant-preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });
    couche.setBackgroundColor('#00000000');
    couche.webContents.on('will-navigate', (e) => e.preventDefault());
    couche.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    void couche.webContents.loadFile(path.join(__dirname, 'flottant.html'));
    couche.setVisible(false);
    f.contentView.addChildView(couche);
    return couche;
  }
  function placerCouche() {
    if (!couche) return;
    const f = ctx.fenetre();
    const montrer = Boolean(f && visible && coucheVisible && coucheBornes);
    if (montrer) {
      // Re-posée au-dessus de tout (un nouvel onglet s'ajoute par-dessus les vues existantes).
      f.contentView.addChildView(couche);
      couche.setBounds(coucheBornes);
    }
    couche.setVisible(montrer);
  }
  /** Message de la couche (flottant-preload.cjs) : état demandé, ou action transmise à l'app. */
  function depuisCouche(evenement, m) {
    if (!couche || evenement.sender !== couche.webContents || !m || typeof m !== 'object')
      return false;
    if (m.type === 'pret') {
      if (coucheEtat) couche.webContents.send('six:flottant-etat', coucheEtat);
      return true;
    }
    const permis = [
      'envoyer',
      'conversation',
      'reduire',
      'agrandir',
      'taille',
      'fichier',
      'retirer',
      'outil',
      'masquer-outils',
    ];
    if (!permis.includes(m.type)) return false;
    if (m.type === 'fichier') {
      // Fichier collé (Ctrl+V), déposé ou choisi dans la barre : transmis tel quel à la barre de l'app (40 Mo au plus).
      const d = m.donnees;
      const taille = d?.byteLength ?? 0;
      if (
        !(d instanceof ArrayBuffer || ArrayBuffer.isView(d)) ||
        !taille ||
        taille > 40 * 1024 * 1024
      )
        return false;
      ctx.appli()?.webContents.send('six:flottant-message', {
        type: 'fichier',
        nom: String(m.nom ?? 'fichier').slice(0, 200),
        mime: String(m.mime ?? '').slice(0, 100),
        donnees: d,
      });
      return true;
    }
    if (m.type === 'retirer') {
      ctx.appli()?.webContents.send('six:flottant-message', {
        type: 'retirer',
        index: borne(m.index, 0, 50),
      });
      return true;
    }
    if (m.type === 'outil') {
      // Petite barre des repères : seulement l'un des quatre outils.
      if (!['pointeur', 'crayon', 'cadre', 'texte'].includes(m.outil)) return false;
      ctx.appli()?.webContents.send('six:flottant-message', { type: 'outil', outil: m.outil });
      return true;
    }
    const message =
      m.type === 'envoyer'
        ? { type: 'envoyer', texte: String(m.texte ?? '').slice(0, 20000) }
        : m.type === 'taille'
          ? { type: 'taille', hauteur: borne(m.hauteur, 40, 620) }
          : { type: m.type };
    ctx.appli()?.webContents.send('six:flottant-message', message);
    return true;
  }

  /** Pose une marque de vérification dans un profil (sans effet si elle y est déjà). */
  function poserVerif(s, c) {
    const hote = String(c.domain || '').replace(/^\./, '');
    if (!hote) return;
    if (!s.cookies?.set) return;
    void s.cookies
      .set({
        url: `https://${hote}${c.path || '/'}`,
        name: c.name,
        value: c.value,
        ...(c.domain?.startsWith('.') ? { domain: c.domain } : {}),
        path: c.path || '/',
        secure: true,
        httpOnly: Boolean(c.httpOnly),
        ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
        ...(c.sameSite ? { sameSite: c.sameSite } : {}),
      })
      .catch(() => {});
  }

  function preparerSession(nom = PARTITION) {
    if (preparees.has(nom)) return;
    preparees.add(nom);
    const s = session.fromPartition(nom);
    // Vérifications déjà réussies ailleurs : ce profil les reçoit (encore valables seulement).
    const maintenant = Date.now() / 1000;
    for (const c of lireMem().verifs ?? [])
      if (!c.expirationDate || c.expirationDate > maintenant) poserVerif(s, c);
    // Nouvelle vérification réussie dans ce profil : retenue, et donnée aux autres profils ouverts.
    s.cookies?.on?.('changed', (_e, c, _cause, retire) => {
      if (retire || !MARQUE_VERIF.test(c.name)) return;
      const m = lireMem();
      const avant = (m.verifs ?? []).find((v) => v.name === c.name && v.domain === c.domain);
      if (avant?.value === c.value) return;
      const marque = {
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
        httpOnly: c.httpOnly,
        expirationDate: c.expirationDate,
        sameSite: c.sameSite,
      };
      m.verifs = [
        ...(m.verifs ?? []).filter((v) => !(v.name === c.name && v.domain === c.domain)),
        marque,
      ].slice(-50);
      sauverMemoire();
      for (const autre of preparees)
        if (autre !== nom) poserVerif(session.fromPartition(autre), marque);
    });
    // Aucune autorisation accordée d'office (caméra, micro, position, notifications…).
    const permis = (p) => p === 'fullscreen' || p === 'clipboard-sanitized-write';
    s.setPermissionRequestHandler((_wc, p, rappel) => rappel(permis(p)));
    s.setPermissionCheckHandler((_wc, p) => permis(p));
    // Pas de téléchargement silencieux : la fenêtre « Enregistrer sous » demande toujours où enregistrer.
    s.on('will-download', (_e, item) => {
      item.setSaveDialogOptions({
        title: 'Enregistrer le fichier',
        defaultPath: path.join(app.getPath('downloads'), item.getFilename()),
      });
      item.once('done', (_ev, etat) => {
        const chemin = item.getSavePath();
        // PDF, image, texte : affiché dans un nouvel onglet, comme dans Edge.
        if (etat === 'completed' && chemin && A_AFFICHER.test(chemin) && nom === partition)
          choisirOnglet(nouvelOnglet(pathToFileURL(chemin).href));
      });
    });
  }

  function nouvelOnglet(url) {
    const f = ctx.fenetre();
    if (!f) return 0;
    if (onglets.size >= ONGLETS_MAX) fermerOnglet([...onglets.keys()][0]);
    const v = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false,
        // Lecteur de PDF de Chromium (les PDF s'affichent dans l'onglet au lieu d'être téléchargés).
        plugins: true,
      },
    });
    v.setBackgroundColor('#15171c'); // sombre comme l'app : pas de bande blanche pendant un redimensionnement
    v.setVisible(false);
    f.contentView.addChildView(v);
    const id = suivant++;
    onglets.set(id, v);
    const w = v.webContents;
    // Pages web, et fichiers de l'ordinateur (glissés sur la page, ou liens entre fichiers locaux) : un site, lui,
    // ne peut pas aller vers un fichier, Chromium le bloque.
    w.on('will-navigate', (e, u) => {
      if (!ouvrable(u)) e.preventDefault();
      else if (fichier(u) && BUREAUTIQUE.test(cheminDe(u))) {
        e.preventDefault();
        void montrerDocument(cheminDe(u));
      }
    });
    // Barres de défilement fines, comme dans le reste de Six, sur tous les sites ouverts dans Cosinus.
    w.on('dom-ready', () => void w.insertCSS(BARRES_FINES, { cssOrigin: 'user' }).catch(() => {}));
    // Un lien qui ouvre une fenêtre ouvre un nouvel onglet, comme dans un navigateur.
    w.setWindowOpenHandler(({ url: cible }) => {
      if (web(cible)) choisirOnglet(nouvelOnglet(cible));
      return { action: 'deny' };
    });
    const maj = () => {
      if (id === actif) envoyerEtat();
      envoyerOnglets();
    };
    for (const ev of [
      'did-navigate',
      'did-navigate-in-page',
      'page-title-updated',
      'did-start-loading',
      'did-stop-loading',
      'zoom-changed',
    ])
      w.on(ev, maj);
    // Chromium envoie des résultats partiels pendant la recherche : seul le résultat final compte.
    w.on('found-in-page', (_e, r) => {
      if (id === actif && r.finalUpdate)
        versApp('six:navigateur-recherche', { trouves: r.matches, position: r.activeMatchOrdinal });
    });
    // Raccourcis habituels quand la page a le clavier.
    w.on('before-input-event', (e, entree) => {
      if (entree.type !== 'keyDown' || !(entree.control || entree.meta)) return;
      const k = entree.key.toLowerCase();
      if (k === 't') choisirOnglet(nouvelOnglet());
      else if (k === 'o') void choisirFichier();
      else if (k === 'w') fermerOnglet(id);
      else if (k === 'f') versApp('six:navigateur-commande', { type: 'rechercher' });
      else if (k === 'p') w.print();
      else if (k === '=' || k === '+') zoomer(1);
      else if (k === '-') zoomer(-1);
      else if (k === '0') w.setZoomFactor(1);
      else return;
      e.preventDefault();
      maj();
    });
    if (url && ouvrable(url)) {
      voulues.set(v, url);
      void w.loadURL(url).catch(() => {});
    }
    envoyerOnglets();
    return id;
  }

  function fermerVues(liste) {
    for (const v of liste.values()) {
      ctx.fenetre()?.contentView.removeChildView(v);
      v.webContents.close();
    }
  }

  /** Discussion affichée : ses onglets et son profil remplacent ceux de la précédente (mise de côté). */
  function changerContexte(nouveau) {
    if (nouveau === contexte) return;
    vueActive()?.webContents.stopFindInPage('clearSelection');
    for (const v of onglets.values()) v.setVisible(false);
    groupes.delete(contexte);
    groupes.set(contexte, { onglets, actif });
    const g = groupes.get(nouveau) ?? { onglets: new Map(), actif: 0 };
    groupes.delete(nouveau);
    onglets = g.onglets;
    actif = g.actif;
    contexte = nouveau;
    partition = partitionDe(nouveau);
    preparerSession(partition);
    // Au-delà, les onglets de la plus ancienne se ferment ; leurs adresses restent mémorisées (rouverts au retour).
    while (groupes.size > GROUPES_MAX) {
      const [plusAncien, vieux] = groupes.entries().next().value;
      groupes.delete(plusAncien);
      fermerVues(vieux.onglets);
    }
    if (!onglets.size) {
      // Retour sur une discussion : ses onglets mémorisés se rouvrent.
      const m = lireMem().onglets[nouveau];
      // Fichiers de l'ordinateur : rouverts seulement s'ils existent encore.
      const urls = (m?.urls ?? [])
        .filter((u) => web(u) || (fichier(u) && fs.existsSync(cheminDe(u))))
        .slice(0, ONGLETS_MAX);
      const ids = urls.map((u) => nouvelOnglet(u));
      actif = ids[Math.min(Math.max(0, Number(m?.actif) || 0), ids.length - 1)] ?? nouvelOnglet();
    }
    placer();
    envoyerEtat();
    envoyerOnglets();
  }

  /**
   * Premier message d'une discussion : son brouillon (onglets, profil, adresses mémorisées) devient le sien ; le
   * brouillon repart vierge, avec un profil neuf.
   */
  function adopter(de, vers) {
    const m = lireMem();
    m.partitions[vers] = partitionDe(de);
    m.partitions[de] = `persist:six-${randomBytes(12).toString('hex')}`;
    if (m.onglets[de]) m.onglets[vers] = m.onglets[de];
    m.onglets = sans(m.onglets, de);
    if (contexte === de) contexte = vers;
    else if (groupes.has(de)) {
      groupes.set(vers, groupes.get(de));
      groupes.delete(de);
    }
    sauverMemoire();
  }

  function choisirOnglet(id) {
    if (!onglets.has(id)) return;
    vueActive()?.webContents.stopFindInPage('clearSelection');
    actif = id;
    placer();
    envoyerEtat();
    envoyerOnglets();
  }

  function fermerOnglet(id) {
    const v = onglets.get(id);
    if (!v) return;
    const ids = [...onglets.keys()];
    const i = ids.indexOf(id);
    onglets.delete(id);
    ctx.fenetre()?.contentView.removeChildView(v);
    v.webContents.close();
    if (id === actif) {
      const reste = [...onglets.keys()];
      actif = reste[Math.min(i, reste.length - 1)] ?? 0;
      if (!actif) actif = nouvelOnglet();
      placer();
      envoyerEtat();
    }
    envoyerOnglets();
  }

  /**
   * Word, Excel, PowerPoint : le fichier (choisi par la personne) est lu et confié à l'afficheur de Six, que l'app pose
   * à la place de la page. Trop gros (plus de 60 Mo) : il s'ouvre dans son application.
   */
  async function montrerDocument(chemin) {
    try {
      const { size } = await fs.promises.stat(chemin);
      if (size > 60 * 1024 * 1024) throw new Error('trop gros');
      const donnees = await fs.promises.readFile(chemin);
      versApp('six:navigateur-commande', {
        type: 'document',
        nom: path.basename(chemin),
        donnees: donnees.buffer.slice(donnees.byteOffset, donnees.byteOffset + donnees.byteLength),
      });
    } catch {
      void shell.openPath(chemin);
    }
  }

  /** Ouvre l'adresse dans l'onglet actif ; Word, Excel, PowerPoint vont à l'afficheur de Six. */
  function ouvrirDans(v, url) {
    if (fichier(url) && BUREAUTIQUE.test(cheminDe(url))) {
      void montrerDocument(cheminDe(url));
      return;
    }
    if (v.webContents.getURL() === url) return;
    voulues.set(v, url);
    void v.webContents.loadURL(url).catch(() => {});
  }

  /** « Ouvrir un fichier… » : la personne choisit un ou plusieurs fichiers, chacun dans un nouvel onglet. */
  async function choisirFichier() {
    const f = ctx.fenetre();
    if (!f) return;
    const r = await dialog.showOpenDialog(f, {
      title: 'Ouvrir un fichier',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Documents',
          extensions: [
            'pdf',
            'txt',
            'md',
            'csv',
            'json',
            'xml',
            'html',
            'htm',
            'svg',
            'docx',
            'doc',
            'xlsx',
            'xls',
            'pptx',
            'ppt',
            'odt',
            'rtf',
          ],
        },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'] },
        { name: 'Vidéos et sons', extensions: ['mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a'] },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (r.canceled) return;
    for (const chemin of r.filePaths.slice(0, ONGLETS_MAX)) {
      const url = pathToFileURL(chemin).href;
      if (BUREAUTIQUE.test(chemin)) void montrerDocument(chemin);
      else choisirOnglet(nouvelOnglet(url));
    }
  }

  function zoomer(sens) {
    const w = vueActive()?.webContents;
    if (!w) return;
    const z = w.getZoomFactor();
    const i = ZOOMS.findIndex((x) => x >= z - 0.001);
    const j = Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? ZOOMS.indexOf(1) : i) + sens));
    w.setZoomFactor(ZOOMS[j]);
    envoyerEtat();
  }

  async function effacerDonnees() {
    const f = ctx.fenetre();
    if (!f) return;
    const { response } = await dialog.showMessageBox(f, {
      type: 'warning',
      buttons: ['Effacer', 'Annuler'],
      defaultId: 1,
      cancelId: 1,
      title: 'Effacer les données de navigation',
      message: 'Effacer les données de navigation de cette discussion ?',
      detail:
        'Les cookies, connexions aux sites, fichiers en cache et données des sites de cette discussion seront effacés. Les autres discussions ne changent pas.',
    });
    if (response !== 0) return;
    const s = session.fromPartition(partition);
    await s.clearStorageData();
    await s.clearCache();
    for (const v of onglets.values()) v.webContents.reload();
  }

  function ouvrirMenu(x, y) {
    const f = ctx.fenetre();
    const v = vueActive();
    if (!f || !v) return;
    const w = v.webContents;
    const url = w.getURL();
    const zoom = Math.round(w.getZoomFactor() * 100);
    Menu.buildFromTemplate([
      {
        label: 'Nouvel onglet',
        accelerator: 'CmdOrCtrl+T',
        click: () => choisirOnglet(nouvelOnglet()),
      },
      {
        label: 'Ouvrir un fichier…',
        accelerator: 'CmdOrCtrl+O',
        click: () => void choisirFichier(),
      },
      { type: 'separator' },
      {
        label: 'Rechercher dans la page…',
        accelerator: 'CmdOrCtrl+F',
        click: () => versApp('six:navigateur-commande', { type: 'rechercher' }),
      },
      { label: 'Imprimer…', accelerator: 'CmdOrCtrl+P', click: () => w.print() },
      {
        label: 'Capture de la page',
        sublabel: 'Copiée dans le presse-papiers',
        click: async () => clipboard.writeImage(await w.capturePage()),
      },
      { type: 'separator' },
      { label: `Zoom : ${zoom} %`, enabled: false },
      { label: 'Zoom avant', accelerator: 'CmdOrCtrl+=', click: () => zoomer(1) },
      { label: 'Zoom arrière', accelerator: 'CmdOrCtrl+-', click: () => zoomer(-1) },
      {
        label: 'Taille normale',
        accelerator: 'CmdOrCtrl+0',
        enabled: zoom !== 100,
        click: () => {
          w.setZoomFactor(1);
          envoyerEtat();
        },
      },
      { type: 'separator' },
      {
        label: 'Copier le lien',
        enabled: web(url),
        click: () => clipboard.writeText(url),
      },
      {
        label: "Ouvrir dans le navigateur de l'ordinateur",
        enabled: web(url),
        click: () => void shell.openExternal(url),
      },
      {
        label: 'Afficher dans le dossier',
        visible: fichier(url),
        click: () => shell.showItemInFolder(cheminDe(url)),
      },
      {
        label: 'Téléchargements',
        click: () => void shell.openPath(app.getPath('downloads')),
      },
      {
        label: 'Historique',
        click: () => versApp('six:navigateur-commande', { type: 'historique' }),
      },
      { type: 'separator' },
      { label: 'Effacer les données de navigation…', click: () => void effacerDonnees() },
    ]).popup({ window: f, x: borne(x, 0, 8000), y: borne(y + ctx.barre, 0, 8000) });
  }

  /**
   * Sélection en direct dans la vraie page (bouton « modificateur » du volet) : l'élément sous la souris est entouré,
   * un clic le choisit (sans déclencher le site) et reçoit un numéro. Renvoie ce qu'il est (balise, texte, lien,
   * position) et une petite image de lui seul ; null si la personne a appuyé sur Échap, terminé, ou changé de page.
   * Le script tourne dans un monde isolé : la page ne voit ni ne modifie ses variables.
   */
  async function selectionner(w) {
    const page = new Promise((ok) => w.once('did-start-navigation', () => ok(null)));
    const r = await Promise.race([
      w
        .executeJavaScriptInIsolatedWorld(MONDE_SELECTION, [{ code: SCRIPT_SELECTION }], true)
        .catch(() => null),
      page,
    ]);
    if (!r || typeof r !== 'object') return null;
    let image = null;
    try {
      const z = w.getZoomFactor();
      const rect = {
        x: Math.max(0, Math.round(r.x * z)),
        y: Math.max(0, Math.round(r.y * z)),
        width: Math.max(1, Math.round(r.largeur * z)),
        height: Math.max(1, Math.round(r.hauteur * z)),
      };
      if (bornes) {
        rect.width = Math.min(rect.width, Math.max(1, bornes.width - rect.x));
        rect.height = Math.min(rect.height, Math.max(1, bornes.height - rect.y));
      }
      let img = await w.capturePage(rect);
      if (!img.isEmpty()) {
        const t = img.getSize();
        if (t.width > 900) img = img.resize({ width: 900 });
        image = img.toDataURL();
      }
    } catch {
      image = null;
    }
    return { ...r, image };
  }

  /** Laisse la page réagir (chargement, animation) avant d'observer, sans attendre indéfiniment. */
  function attendrePage(w, ms) {
    return new Promise((fini) => {
      setTimeout(() => {
        if (!w.isLoading()) return fini();
        const fin = setTimeout(fini, ms);
        w.once('did-stop-loading', () => {
          clearTimeout(fin);
          setTimeout(fini, 300);
        });
      }, 450);
    });
  }

  /**
   * Six en ligne pilote l'onglet affiché (outil « naviguer » de l'agent) : les vérifications (adresse publique, clic
   * engageant, champ permis) sont faites par le serveur avant d'arriver ici ; l'app les refait pour l'adresse et les
   * repères. Les clics et la saisie sont de vrais gestes (souris, clavier), comme ceux de la personne.
   */
  async function agir(c) {
    const geste = String(c.geste || 'observer');
    if (!GESTES_AGENT.includes(geste)) throw new Error('Action navigateur inconnue.');
    if (!onglets.size) actif = nouvelOnglet();
    const vue = vueActive();
    const w = vue?.webContents;
    if (!w) throw new Error('Navigateur indisponible.');
    const executer = (code) => w.executeJavaScriptInIsolatedWorld(MONDE_AGENT, [{ code }], true);
    const viser = async (champ) => {
      const id = String(c.element || '');
      if (!/^[a-z0-9]{1,12}$/.test(id))
        throw new Error('Repère périmé ou inconnu : observe de nouveau la page.');
      const p = await executer(scriptViser(id, champ));
      if (!p) throw new Error('Repère périmé ou inconnu : observe de nouveau la page.');
      const z = w.getZoomFactor();
      return { x: Math.round(p.x * z), y: Math.round(p.y * z) };
    };
    if (geste === 'ouvrir') {
      if (!webPublique(c.url)) throw new Error('Adresse refusée : page web publique requise.');
      ouvrirDans(vue, c.url);
    } else if (geste === 'cliquer') {
      const { x, y } = await viser(false);
      w.sendInputEvent({ type: 'mouseMove', x, y });
      w.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      w.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } else if (geste === 'remplir') {
      await viser(true);
      await w.insertText(String(c.texte ?? '').slice(0, 500));
      if (c.valider === true) presser(w, 'Return');
    } else if (geste === 'touche') {
      const code = TOUCHES_AGENT[c.touche];
      if (!code) throw new Error('Touche non autorisée.');
      presser(w, code);
    } else if (geste === 'retour') {
      if (w.navigationHistory.canGoBack()) w.navigationHistory.goBack();
    } else if (geste === 'avant') {
      if (w.navigationHistory.canGoForward()) w.navigationHistory.goForward();
    } else if (geste === 'defiler')
      await executer(`window.scrollBy({ top: ${c.direction === 'haut' ? -650 : 650} })`);
    if (geste !== 'observer') await attendrePage(w, geste === 'ouvrir' ? 20_000 : 8000);
    const obs = await executer(SCRIPT_OBSERVER);
    envoyerEtat();
    envoyerOnglets();
    return obs;
  }

  /** Commande venue de l'app (six:navigateur). */
  function piloter(evenement, c) {
    const f = ctx.fenetre();
    if (!ctx.depuisApp(evenement) || !f || !c || typeof c !== 'object') return false;
    if (c.action === 'contexte') {
      if (typeof c.contexte !== 'string' || !CONTEXTE.test(c.contexte)) return false;
      changerContexte(c.contexte);
      return true;
    }
    if (c.action === 'contexte-adopter') {
      if (typeof c.de !== 'string' || typeof c.vers !== 'string') return false;
      if (!CONTEXTE.test(c.de) || !CONTEXTE.test(c.vers) || c.de === c.vers) return false;
      adopter(c.de, c.vers);
      return true;
    }
    if (!onglets.size) actif = nouvelOnglet();
    const w = vueActive()?.webContents;
    if (!w) return false;
    switch (c.action) {
      case 'afficher': {
        // Position donnée dans la page de l'app, qui commence sous la barre du haut.
        const [lw, lh] = f.getContentSize();
        const b = c.bornes ?? {};
        const x = borne(b.x, 0, lw);
        const y = borne(Number(b.y) + ctx.barre, ctx.barre, lh);
        bornes = {
          x,
          y,
          width: borne(b.largeur, 0, lw - x),
          height: borne(b.hauteur, 0, lh - y),
        };
        visible = true;
        placer();
        return true;
      }
      case 'capture': {
        // Image de l'onglet affiché (pour les repères) : la vue native est cachée pendant qu'on dessine dessus.
        return w.capturePage().then((image) => (image.isEmpty() ? null : image.toDataURL()));
      }
      case 'cacher':
        visible = false;
        placer();
        return true;
      case 'ouvrir': {
        const url = versAdresse(c.url);
        const vue = vueActive();
        if (!url || !vue) return false;
        ouvrirDans(vue, url);
        return true;
      }
      case 'ouvrir-fichier':
        void choisirFichier();
        return true;
      case 'retour':
        if (w.navigationHistory.canGoBack()) w.navigationHistory.goBack();
        return true;
      case 'avant':
        if (w.navigationHistory.canGoForward()) w.navigationHistory.goForward();
        return true;
      case 'recharger':
        w.reload();
        return true;
      case 'onglet-nouveau':
        choisirOnglet(nouvelOnglet(versAdresse(c.url) || undefined));
        return true;
      case 'onglet-choisir':
        choisirOnglet(Number(c.id));
        return true;
      case 'onglet-fermer':
        fermerOnglet(Number(c.id));
        return true;
      case 'rechercher':
        if (typeof c.texte !== 'string' || !c.texte) {
          w.stopFindInPage('clearSelection');
          versApp('six:navigateur-recherche', { trouves: 0, position: 0 });
        } else
          w.findInPage(c.texte.slice(0, 200), {
            forward: c.precedent !== true,
            findNext: c.suite === true,
          });
        return true;
      case 'arreter-recherche':
        w.stopFindInPage('clearSelection');
        return true;
      case 'flottant': {
        // Place de la barre de saisie (dans la page de l'app, sous la barre du haut) et état à afficher.
        const [lw, lh] = f.getContentSize();
        const b = c.bornes ?? {};
        const x = borne(b.x, 0, lw);
        const y = borne(Number(b.y) + ctx.barre, ctx.barre, lh);
        coucheBornes = {
          x,
          y,
          width: borne(b.largeur, 0, lw - x),
          height: borne(b.hauteur, 0, lh - y),
        };
        coucheEtat = c.etat && typeof c.etat === 'object' ? c.etat : {};
        coucheVisible = true;
        const v = vueCouche();
        v?.webContents.send('six:flottant-etat', coucheEtat);
        placerCouche();
        return true;
      }
      case 'flottant-cacher':
        coucheVisible = false;
        placerCouche();
        return true;
      case 'selectionner':
        return selectionner(w);
      case 'selection-fin':
        return w
          .executeJavaScriptInIsolatedWorld(MONDE_SELECTION, [{ code: SCRIPT_FIN_SELECTION }])
          .then(() => true)
          .catch(() => false);
      case 'zoom':
        if (c.sens === 0) w.setZoomFactor(1);
        else zoomer(c.sens > 0 ? 1 : -1);
        return true;
      case 'menu':
        ouvrirMenu(Number(c.x), Number(c.y));
        return true;
      case 'etat':
        envoyerEtat();
        envoyerOnglets();
        return true;
      case 'agent':
        return agir(c).then(
          (resultat) => ({ ok: true, resultat }),
          (e) => ({ ok: false, erreur: e instanceof Error ? e.message : 'échec' }),
        );
      default:
        return false;
    }
  }

  return {
    preparerSession,
    piloter,
    depuisCouche,
    /** Onglets choisis, fermés ou ajoutés depuis la barre du haut (main.cjs vérifie que c'est bien la barre). */
    ongletBarre: (c) => {
      if (!onglets.size && c.action !== 'onglet-nouveau') return false;
      if (c.action === 'onglet-nouveau') choisirOnglet(nouvelOnglet());
      else if (c.action === 'onglet-choisir' && onglets.has(Number(c.id)))
        choisirOnglet(Number(c.id));
      else if (c.action === 'onglet-fermer' && onglets.has(Number(c.id)))
        fermerOnglet(Number(c.id));
      else return false;
      return true;
    },
    /** Onglets actuels (barre du haut qui vient de se charger). */
    renvoyerOnglets: () => {
      if (onglets.size) envoyerOnglets();
    },
    /** Nouvelle page de l'app : le navigateur se cache jusqu'à ce que le volet le replace. */
    cacher: () => {
      visible = false;
      placer();
    },
    oublier: () => {
      onglets.clear();
      groupes.clear();
      actif = 0;
    },
  };
}

module.exports = { creerNavigateur };
