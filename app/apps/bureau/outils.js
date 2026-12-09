'use strict';
/* Menu « + » de la barre (outils.html) : main.cjs envoie les éléments proposés ; un choix ferme le menu. */
(() => {
  const m = window.sixOutils;
  const ICONES = {
    'nouvel-onglet': 'M12 5v14M5 12h14',
    navigateur:
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.7 5.7 3.7 9s-1.2 6.3-3.7 9c-2.5-2.7-3.7-5.7-3.7-9S9.5 5.7 12 3z',
    fichiers: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    terminal: 'M4 17l6-5-6-5M12 19h8',
    session: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    vscode: 'M16 3l5 2.5v13L16 21 6 12l10-9zM16 3v18M6 12l-3-2.5v5z',
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (d, classe) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    if (classe) s.setAttribute('class', classe);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
    return s;
  };
  const menu = document.getElementById('menu');
  let boutons = [];
  m.surEtat((e) => {
    if (e.theme) {
      const st = document.documentElement.style;
      for (const [cle, valeur] of Object.entries(e.theme))
        if (valeur) st.setProperty(`--${cle}`, valeur);
    }
    menu.replaceChildren();
    for (const el of e.elements ?? []) {
      if (el.separateur) {
        const sep = document.createElement('div');
        sep.className = 'separateur';
        sep.setAttribute('role', 'separator');
        menu.append(sep);
        continue;
      }
      const b = document.createElement('button');
      b.className = 'element';
      b.setAttribute('role', el.coche === undefined ? 'menuitem' : 'menuitemcheckbox');
      if (el.coche !== undefined) b.setAttribute('aria-checked', String(el.coche));
      const texte = document.createElement('span');
      texte.className = 'texte';
      texte.textContent = el.label;
      b.append(svg(ICONES[el.id] ?? ICONES['nouvel-onglet']), texte);
      if (el.coche) b.append(svg('M5 12.5l4.5 4.5L19 7.5', 'coche'));
      b.addEventListener('click', () => m.choisir(el.id));
      menu.append(b);
    }
    boutons = [...menu.querySelectorAll('.element')];
    boutons[0]?.focus();
  });
  document.addEventListener('keydown', (e) => {
    const i = boutons.indexOf(document.activeElement);
    if (e.key === 'Escape') m.choisir(null);
    else if (e.key === 'ArrowDown') boutons[(i + 1) % boutons.length]?.focus();
    else if (e.key === 'ArrowUp') boutons[(i - 1 + boutons.length) % boutons.length]?.focus();
  });
})();
