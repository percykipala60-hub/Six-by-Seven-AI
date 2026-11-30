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
const convTexte = document.getElementById('conversation-texte');

function signalerTaille() {
  const h = corps.classList.contains('reduit')
    ? 56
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
document.getElementById('logo').addEventListener('click', () => pont.action({ type: 'agrandir' }));

pont.surEtat((e) => {
  if (!e || typeof e !== 'object') return;
  const racine = document.documentElement.style;
  for (const [k, v] of Object.entries(e.couleurs ?? {})) {
    if (/^--[a-z0-9-]+$/.test(k) && typeof v === 'string' && v.length < 60)
      racine.setProperty(k, v);
  }
  corps.classList.toggle('reduit', Boolean(e.reduit));
  const n = Number(e.pieces) || 0;
  pieces.hidden = n === 0;
  pieces.textContent = `${n} pièce${n > 1 ? 's' : ''} jointe${n > 1 ? 's' : ''}`;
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
