'use strict';
/**
 * Barre de saisie de Six par-dessus le site (flottant.html). Elle ne fait que transmettre à l'app : le texte à envoyer,
 * « voir la conversation », réduire / afficher ; elle reçoit l'état de l'app (thème, réduite, pièces jointes,
 * conversation ouverte). La hauteur de la barre est signalée pour que la couche épouse exactement sa taille.
 */
const pont = window.sixFlottant;
const corps = document.body;
const texte = document.getElementById('texte');
const envoyer = document.getElementById('envoyer');
const barre = document.getElementById('barre');
const pieces = document.getElementById('pieces');
const choix = document.getElementById('choix');

/** Fichiers collés, déposés ou choisis : transmis un par un à la barre de l'app, qui les prépare comme d'habitude. */
async function joindre(liste) {
  for (const f of Array.from(liste ?? [])) {
    if (!f || !f.size) continue;
    pont.action({
      type: 'fichier',
      nom: f.name || 'capture.png',
      mime: f.type,
      donnees: await f.arrayBuffer(),
    });
  }
}
const convTexte = document.getElementById('conversation-texte');

function signalerTaille() {
  if (corps.classList.contains('seulement-outils')) return; // taille fixée par l'app
  const h = corps.classList.contains('reduit')
    ? 40
    : Math.ceil(barre.getBoundingClientRect().height) + 2;
  pont.taille(h);
}

function ajuster() {
  texte.style.height = 'auto';
  texte.style.height = `${Math.min(160, texte.scrollHeight)}px`;
  envoyer.disabled = !texte.value.trim();
  signalerTaille();
}

texte.addEventListener('input', ajuster);
texte.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    document.getElementById('saisie').requestSubmit();
  }
});
document.getElementById('saisie').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = texte.value.trim();
  if (!t) return;
  pont.action({ type: 'envoyer', texte: t });
  texte.value = '';
  ajuster();
});
document
  .getElementById('conversation')
  .addEventListener('click', () => pont.action({ type: 'conversation' }));
document
  .getElementById('reduire')
  .addEventListener('click', () => pont.action({ type: 'reduire' }));
const reperes = document.getElementById('reperes');
for (const b of reperes.querySelectorAll('[data-outil]'))
  b.addEventListener('click', () => pont.action({ type: 'outil', outil: b.dataset.outil }));
document
  .getElementById('reperes-retirer')
  .addEventListener('click', () => pont.action({ type: 'masquer-outils' }));
document.getElementById('logo').addEventListener('click', () => pont.action({ type: 'agrandir' }));
document.getElementById('plus').addEventListener('click', () => choix.click());
choix.addEventListener('change', () => {
  void joindre(choix.files);
  choix.value = '';
});
// Ctrl+V : une capture d'écran, une image, une vidéo ou un fichier copié part dans la barre.
document.addEventListener('paste', (e) => {
  const fichiers = Array.from(e.clipboardData?.files ?? []);
  if (!fichiers.length) return;
  e.preventDefault();
  void joindre(fichiers);
});
document.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  void joindre(e.dataTransfer.files);
});

pont.surEtat((e) => {
  if (!e || typeof e !== 'object') return;
  const racine = document.documentElement.style;
  for (const [k, v] of Object.entries(e.couleurs ?? {})) {
    if (/^--[a-z0-9-]+$/.test(k) && typeof v === 'string' && v.length < 60)
      racine.setProperty(k, v);
  }
  corps.classList.toggle('reduit', Boolean(e.reduit));
  corps.classList.toggle('seulement-outils', Boolean(e.seulementOutils));
  reperes.hidden = !e.outils;
  for (const b of reperes.querySelectorAll('[data-outil]'))
    b.setAttribute('aria-pressed', String(Boolean(e.actifs) && b.dataset.outil === e.outil));
  // Pièces jointes : leur aperçu réel (capture, image, première image d'une vidéo), ou leur nom pour un document.
  const liste = Array.isArray(e.pieces) ? e.pieces : [];
  pieces.hidden = liste.length === 0;
  pieces.replaceChildren(
    ...liste.map((p, i) => {
      const carte = document.createElement('div');
      carte.className = 'piece';
      carte.title = String(p.nom ?? '');
      if (typeof p.apercu === 'string' && p.apercu.startsWith('data:image/')) {
        const img = document.createElement('img');
        img.src = p.apercu;
        img.alt = '';
        carte.append(img);
      } else {
        const nom = document.createElement('span');
        nom.textContent = String(p.nom ?? 'Fichier');
        carte.append(nom);
      }
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'retirer';
      x.setAttribute('aria-label', `Retirer ${String(p.nom ?? '')}`);
      x.textContent = '×';
      x.addEventListener('click', () => pont.action({ type: 'retirer', index: i }));
      carte.append(x);
      return carte;
    }),
  );
  convTexte.textContent = e.conversation ? 'Masquer la conversation' : 'Voir la conversation';
  // Conversation ouverte : les derniers messages, en texte simple, au-dessus de la barre (le site reste visible).
  const fil = document.getElementById('fil');
  const messages = Array.isArray(e.fil) ? e.fil : [];
  fil.hidden = !e.conversation;
  if (e.conversation) {
    const bas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 40;
    fil.replaceChildren(
      ...(messages.length
        ? messages.map((m) => {
            const p = document.createElement('p');
            p.className = m.role === 'user' ? 'moi' : 'six';
            p.textContent = String(m.texte ?? '');
            return p;
          })
        : [
            Object.assign(document.createElement('p'), {
              className: 'vide',
              textContent: 'Pas encore de message.',
            }),
          ]),
    );
    if (bas) fil.scrollTop = fil.scrollHeight;
  }
  if (!e.reduit && e.focus) texte.focus();
  signalerTaille();
});

new ResizeObserver(signalerTaille).observe(barre);
