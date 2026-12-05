'use strict';
/** Pastille « Six utilise votre ordinateur » : affiche l'étape en cours, et Arrêter coupe tout (main.cjs). */
const pont = window.sixCompact;
const etape = document.getElementById('etape');
const bouton = document.getElementById('arreter');

pont.surEtat((e) => {
  if (e && typeof e.etape === 'string') etape.textContent = e.etape;
  if (e && e.theme) {
    for (const [k, v] of Object.entries(e.theme))
      if (typeof v === 'string') document.documentElement.style.setProperty(`--${k}`, v);
  }
});

bouton.addEventListener('click', () => {
  bouton.disabled = true;
  bouton.textContent = 'Arrêt…';
  void pont.arreter();
});
