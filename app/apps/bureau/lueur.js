'use strict';
/** Lueur des bords de l'écran : prend la couleur du thème de Six (même pont que la pastille). */
window.sixCompact?.surEtat((e) => {
  if (e && e.theme && typeof e.theme.marque === 'string' && e.theme.marque)
    document.documentElement.style.setProperty('--marque', e.theme.marque);
});
