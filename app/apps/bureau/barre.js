'use strict';
/* Barre du haut de l'app de bureau : boutons vers l'app (par window.sixBarre, voir barre-preload.cjs). */
(() => {
  const b = window.sixBarre;
  const $ = (id) => document.getElementById(id);
  const ESPACES = {
    '/chat': 'Chat',
    '/cosinus': 'Cosinus',
    '/responsive': 'Responsive',
    '/reglages': 'Réglages',
  };
  // Largeur des trois boutons de la fenêtre (réduire, agrandir, fermer : 3 × 46 px, barre.css).
  const CONTROLES = 138;
  /** Bord droit de « Six · Cosinus » (gardé quand il est caché). */
  let finEspace = 330;
  /** Volet ouvert : son bord est connu (0 compris : volet en plein écran). */
  const voletOuvert = () => typeof etat.voletX === 'number' && etat.voletX >= 0;

  $('retour').addEventListener('click', () => b.commande({ action: 'retour' }));
  $('avant').addEventListener('click', () => b.commande({ action: 'avant' }));
  $('recharger').addEventListener('click', () => b.commande({ action: 'recharger' }));
  // « + » après les onglets : son menu s'ouvre sous lui, aligné à gauche (comme dans Claude).
  $('outils').addEventListener('click', () => {
    const r = $('outils').getBoundingClientRect();
    b.commande({ action: 'menu-outils', x: Math.round(r.left), y: Math.round(r.bottom + 4) });
  });
  $('session').addEventListener('click', () => b.commande({ action: 'session' }));
  // Bouton du volet : le replier s'il est ouvert, sinon le rouvrir (ou proposer les panneaux).
  $('panneau').addEventListener('click', () => {
    const r = $('panneau').getBoundingClientRect();
    b.commande({
      action: voletOuvert() ? 'replier' : 'deplier',
      x: Math.round(r.right),
      y: Math.round(r.bottom + 4),
    });
  });
  // Bord du volet, tiré dans la barre : la largeur suit la souris (la page la garde au lâcher).
  $('poignee').addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = $('poignee');
    p.setPointerCapture(e.pointerId);
    let image = 0;
    const bouger = (ev) => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() =>
        b.commande({ action: 'volet-largeur', x: Math.round(ev.clientX) }),
      );
    };
    const finir = (ev) => {
      cancelAnimationFrame(image);
      p.removeEventListener('pointermove', bouger);
      p.removeEventListener('pointerup', finir);
      p.removeEventListener('pointercancel', finir);
      b.commande({ action: 'volet-largeur', x: Math.round(ev.clientX), fin: true });
    };
    p.addEventListener('pointermove', bouger);
    p.addEventListener('pointerup', finir);
    p.addEventListener('pointercancel', finir);
  });

  // Bulle de Six au survol (comme dans Claude) au lieu de celle de Windows : le texte du title passe dans
  // data-bulle, l'app l'affiche sous le bouton, par-dessus la page (fenêtre bulle.html, main.cjs).
  let minuterie = 0;
  const cacherBulle = () => {
    clearTimeout(minuterie);
    b.commande({ action: 'bulle' });
  };
  function avecBulle(el, texte) {
    el.dataset.bulle = texte;
    el.removeAttribute('title');
    el.addEventListener('mouseenter', () => {
      clearTimeout(minuterie);
      minuterie = setTimeout(() => {
        const r = el.getBoundingClientRect();
        b.commande({
          action: 'bulle',
          texte: el.dataset.bulle,
          x: Math.round(r.left + r.width / 2),
          y: Math.round(r.bottom),
        });
      }, 450);
    });
    el.addEventListener('mouseleave', cacherBulle);
    el.addEventListener('mousedown', cacherBulle);
  }
  for (const el of document.querySelectorAll('[title]')) avecBulle(el, el.getAttribute('title'));
  window.addEventListener('blur', cacherBulle);

  $('reduire').addEventListener('click', () => b.commande({ action: 'reduire' }));
  $('agrandir').addEventListener('click', () => b.commande({ action: 'agrandir' }));
  $('fermer').addEventListener('click', () => b.commande({ action: 'fermer' }));
  $('espace').addEventListener('click', () => {
    const r = $('espace').getBoundingClientRect();
    b.commande({ action: 'menu-espaces', x: Math.round(r.left), y: Math.round(r.bottom + 4) });
  });

  // ---------- Onglets du volet de droite, posés dans la barre ----------
  let etat = {};
  let onglets = { actif: 0, onglets: [] };
  const NS = 'http://www.w3.org/2000/svg';
  const icone = (d) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
    return s;
  };
  const ICONE_PANNEAU = {
    navigateur:
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.7 5.7 3.7 9s-1.2 6.3-3.7 9c-2.5-2.7-3.7-5.7-3.7-9S9.5 5.7 12 3z',
    fichiers: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    terminal: 'M4 17l6-5-6-5M12 19h8',
  };
  const NOMS_PANNEAU = { navigateur: 'Navigateur', fichiers: 'Fichiers', terminal: 'Terminal' };
  const CROIX = 'M6 6l12 12M18 6L6 18';
  function libelle(o) {
    if (o.titre && o.titre !== o.url) return o.titre;
    try {
      return new URL(o.url).hostname.replace(/^www\./, '') || 'Nouvel onglet';
    } catch {
      return 'Nouvel onglet';
    }
  }
  /** Un onglet : son nom (clic : l'afficher) et sa croix (le fermer). */
  function onglet({ texte, actif, charge, icone: d, choisir, fermer, nomFermer }) {
    const el = document.createElement('div');
    el.className = `onglet${actif ? ' actif' : ''}`;
    const nom = document.createElement('button');
    nom.className = 'onglet-nom';
    nom.setAttribute('role', 'tab');
    nom.setAttribute('aria-selected', String(actif));
    if (charge) {
      const c = document.createElement('span');
      c.className = 'charge';
      nom.append(c);
    } else if (d) nom.append(icone(d));
    const t = document.createElement('span');
    t.className = 'onglet-texte';
    t.textContent = texte;
    nom.append(t);
    nom.addEventListener('click', choisir);
    const x = document.createElement('button');
    x.className = 'onglet-fermer';
    x.setAttribute('aria-label', nomFermer);
    x.append(icone(CROIX));
    x.addEventListener('click', fermer);
    avecBulle(nom, texte);
    el.append(nom, x);
    return el;
  }
  /** Un onglet par panneau ouvert, dans l'ordre d'ouverture : les pages du navigateur, Fichiers, Terminal. */
  function dessinerOnglets() {
    const zone = $('onglets');
    zone.replaceChildren();
    if (!voletOuvert()) return;
    for (const p of etat.panneaux ?? []) {
      if (p === 'navigateur' && onglets.onglets.length) {
        const dernier = onglets.onglets.length === 1;
        for (const o of onglets.onglets) {
          const texte = libelle(o);
          zone.append(
            onglet({
              texte,
              actif: etat.volet === 'navigateur' && o.id === onglets.actif,
              charge: o.charge,
              icone: ICONE_PANNEAU.navigateur,
              choisir: () => {
                if (etat.volet !== 'navigateur')
                  b.commande({ action: 'panneau-afficher', onglet: 'navigateur' });
                b.commande({ action: 'onglet-choisir', id: o.id });
              },
              // Dernière page fermée : le navigateur quitte les onglets.
              fermer: () =>
                dernier
                  ? b.commande({ action: 'panneau-fermer', onglet: 'navigateur' })
                  : b.commande({ action: 'onglet-fermer', id: o.id }),
              nomFermer: `Fermer l'onglet ${texte}`,
            }),
          );
        }
        continue;
      }
      // Terminaux : un onglet chacun (Six, Terminal 1, Terminal 2…).
      const terminaux = etat.terminaux?.liste ?? [];
      if (p === 'terminal' && terminaux.length) {
        for (const t of terminaux) {
          zone.append(
            onglet({
              texte: t.nom,
              actif: etat.volet === 'terminal' && t.id === etat.terminaux.actif,
              icone: ICONE_PANNEAU.terminal,
              choisir: () => {
                if (etat.volet !== 'terminal')
                  b.commande({ action: 'panneau-afficher', onglet: 'terminal' });
                b.commande({ action: 'terminal-choisir', id: t.id });
              },
              fermer: () =>
                terminaux.length === 1
                  ? b.commande({ action: 'panneau-fermer', onglet: 'terminal' })
                  : b.commande({ action: 'terminal-fermer', id: t.id }),
              nomFermer: `Fermer ${t.nom}`,
            }),
          );
        }
        continue;
      }
      const texte = NOMS_PANNEAU[p];
      if (!texte) continue;
      zone.append(
        onglet({
          texte,
          actif: etat.volet === p,
          icone: ICONE_PANNEAU[p],
          choisir: () => b.commande({ action: 'panneau-afficher', onglet: p }),
          fermer: () => b.commande({ action: 'panneau-fermer', onglet: p }),
          nomFermer: `Fermer ${texte}`,
        }),
      );
    }
  }
  /** Volet ouvert : la partie droite de la barre commence à son bord gauche, à sa couleur. */
  function placerVoletHaut() {
    const haut = $('volet-haut');
    const x = voletOuvert() ? etat.voletX : null;
    // Volet agrandi ou plein écran (12/12) : il passerait sous « Six · Cosinus ». La barre lui laisse alors toute la
    // place après précédent, suivant et recharger : ses onglets montent tout en haut, « Six · Cosinus » s'efface.
    const groupe = document.querySelector('.groupe').getBoundingClientRect().right;
    if (!document.body.classList.contains('volet-large'))
      finEspace = $('espace').getBoundingClientRect().right || finEspace;
    const large = x !== null && x < finEspace + 8;
    document.body.classList.toggle('volet-large', large);
    const debut = large ? groupe + 4 : x;
    const largeur = x !== null ? window.innerWidth - debut - CONTROLES : 0;
    haut.classList.toggle('ouvert', largeur > 120);
    document.body.classList.toggle('volet-ouvert', largeur > 120);
    haut.style.width = largeur > 120 ? `${largeur}px` : '';
  }
  window.addEventListener('resize', placerVoletHaut);

  b.surOnglets((o) => {
    if (!o || !Array.isArray(o.onglets)) return;
    onglets = o;
    dessinerOnglets();
  });
  b.surEtat((e) => {
    etat = e;
    // Fenêtre agrandie : le bouton devient « Niveau inférieur » (même icône que Windows).
    $('agrandir').textContent = e.agrandie ? '' : '';
    $('agrandir').dataset.bulle = e.agrandie ? 'Niveau inférieur' : 'Agrandir';
    $('agrandir').setAttribute('aria-label', $('agrandir').dataset.bulle);
    $('retour').disabled = !e.retour;
    $('avant').disabled = !e.avant;
    $('nom-espace').textContent = ESPACES[e.chemin] ?? '';
    // Cosinus ou Chat, connecté : volet ouvert, ses onglets et « + » ; replié, Session (panneau par défaut) et le
    // bouton qui rouvre le volet.
    const outils = Boolean(e.connecte && (e.cosinus || e.chat));
    const ouvert = voletOuvert();
    $('outils').hidden = !outils || !ouvert;
    $('session').hidden = !outils || ouvert;
    $('session').setAttribute('aria-pressed', String(e.session === true));
    $('panneau').hidden = !outils;
    $('panneau').setAttribute('aria-pressed', String(ouvert));
    $('panneau').dataset.bulle = ouvert ? 'Replier le volet' : 'Ouvrir le volet';
    $('panneau').setAttribute('aria-label', $('panneau').dataset.bulle);
    placerVoletHaut();
    dessinerOnglets();
    if (e.logo) $('logo').src = e.logo;
    if (e.theme) {
      const s = document.documentElement.style;
      for (const [cle, valeur] of Object.entries(e.theme))
        if (valeur) s.setProperty(`--${cle}`, valeur);
    }
  });
})();
