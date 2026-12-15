(() => {
  const couleurs = [
    ['Glacier', '#00E5FF', '#030C10'],
    ['Améthyste', '#A78BFA', '#0C0814'],
    ['Saphir', '#528BFF', '#050B18'],
    ['Émeraude', '#00E5A0', '#03110D'],
    ['Sakura', '#FF85B3', '#140810'],
    ['Ambre', '#FFB347', '#120C05'],
    ['Rubis', '#FF5268', '#140608'],
    ['Argent', '#DCE3ED', '#090A0C'],
    ['Champagne', '#E8CB91', '#100E09'],
    ['Obsidienne', '#FFFFFF', '#000000'],
  ];
  const id = i => 'six-win-' + i;
  document.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement;
    const style = document.createElement('style');
    style.textContent = couleurs.map(([, a, b], i) => `
      html:root[data-accent="${id(i)}"] {
        color-scheme:dark; --brand:${a}; --accent-a:${a}; --accent-b:${a};
        --bg:${b}; --card:color-mix(in srgb,${b},white 6%); --panel2:color-mix(in srgb,${b},white 10%);
        --ink:#f5f6fa; --muted:#adb4c1; --line:#ffffff26; --on-accent:#06080b;
        --icon-bg:${b}; --icon-ink:#fff; --icon-accent:${a};
      }
    `).join('') + `
      .lg-titre:has(.six-plus){display:flex;align-items:center;justify-content:space-between}
      .six-plus{font:500 13px "Segoe UI",sans-serif;color:var(--brand);background:none;border:0;cursor:pointer}
      .six-plus:hover{text-decoration:underline}
      #six-palette{margin:auto;width:min(420px,90vw);max-height:85vh;overflow:auto;padding:20px;
        border:1px solid var(--line);border-radius:22px;background:var(--card);color:var(--ink);box-shadow:0 18px 60px #0005}
      #six-palette::backdrop{background:#0007;backdrop-filter:blur(5px)}
      #six-palette header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;font-weight:600}
      #six-palette main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
      #six-palette button{font:500 14px "Segoe UI",sans-serif;border:1px solid transparent;border-radius:14px;
        display:flex;align-items:center;gap:10px;padding:14px 10px;background:var(--b,transparent);color:white;cursor:pointer}
      #six-palette header button{padding:4px 9px;color:inherit;font-size:20px}
      #six-palette main button:before{content:"";width:18px;height:18px;border-radius:50%;background:var(--a);box-shadow:0 0 15px color-mix(in srgb,var(--a) 50%,transparent)}
      #six-palette main button:is(:hover,[aria-pressed=true]){border-color:var(--a);color:var(--a)}
      html[data-accent^="six-win-"] .pastille-rond svg{display:none}
    `;
    document.head.append(style);
    const ouvrir = () => {
      const d = document.createElement('dialog');
      d.id = 'six-palette';
      d.setAttribute('aria-label', 'Palette de couleurs');
      d.innerHTML = '<header>Palette de couleurs<button type="button" aria-label="Fermer">×</button></header><main></main>';
      d.querySelector('button').onclick = () => d.close();
      d.addEventListener('close', () => d.remove(), {once:true});
      couleurs.forEach(([nom, a, b], i) => {
        const choix = document.createElement('button');
        choix.type = 'button';
        choix.textContent = nom;
        choix.style.cssText = '--a:' + a + ';--b:' + b;
        choix.setAttribute('aria-pressed', String(root.dataset.accent === id(i)));
        choix.onclick = () => {
          localStorage.setItem('six-accent', id(i));
          root.dataset.accent = id(i);
          d.close();
        };
        d.querySelector('main').append(choix);
      });
      document.body.append(d);
      d.showModal();
    };
    // Même un clic sur la dernière pastille standard déjà cochée doit rétablir sa couleur.
    document.addEventListener('click', e => {
      if (!root.dataset.accent?.startsWith('six-win-')) return;
      const bouton = e.target.closest?.('.pastilles .pastille[aria-checked=true]');
      if (!bouton) return;
      const ancien = bouton.dataset.ancienAccent;
      if (ancien) root.dataset.accent = ancien;
      else delete root.dataset.accent;
      if (ancien) localStorage.setItem('six-accent', ancien);
      else localStorage.removeItem('six-accent');
    }, true);
    const installer = () => {
      const titre = document.querySelector('.lg:has(.pastilles) .lg-titre');
      if (!titre || titre.querySelector('.six-plus')) return;
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'six-plus';
      plus.textContent = 'Voir plus';
      plus.setAttribute('aria-haspopup','dialog');
      plus.onclick = () => {
        if (!root.dataset.accent?.startsWith('six-win-')) {
          const coche = document.querySelector('.pastilles .pastille[aria-checked=true]');
          if (coche) coche.dataset.ancienAccent = root.dataset.accent || '';
        }
        ouvrir();
      };
      titre.append(plus);
    };
    installer();
    new MutationObserver(installer).observe(document.body, {childList:true, subtree:true});
  }, {once:true});
})();
