'use strict';
/* Demande d'accord (accord.html) : affiche la question, renvoie la réponse de la personne (window.sixAccord). */
(() => {
  const a = window.sixAccord;
  const $ = (id) => document.getElementById(id);
  a.surDemande((d) => {
    $('titre').textContent = d.titre || '';
    $('texte').textContent = d.texte || '';
    $('garanties').hidden = !d.garanties;
    const el = d.element;
    $('element').hidden = !el;
    if (el) {
      $('element-nom').textContent = el.nom || '';
      $('element-badge').textContent = el.badge || '';
      $('element-badge').hidden = !el.badge;
      $('element-detail').textContent = el.detail || '';
      $('element-detail').hidden = !el.detail;
    }
    if (d.theme) {
      const s = document.documentElement.style;
      for (const [cle, valeur] of Object.entries(d.theme))
        if (valeur) s.setProperty(`--${cle}`, valeur);
    }
    // Par sécurité, le focus va sur « Refuser » : Entrée seule ne donne jamais l'accord ; il faut Ctrl+Entrée.
    $('refuser').focus();
  });
  $('toujours').addEventListener('click', () => a.repondre('toujours'));
  $('autoriser').addEventListener('click', () => a.repondre('une-fois'));
  $('refuser').addEventListener('click', () => a.repondre('non'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') a.repondre('non');
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) a.repondre('une-fois');
  });
})();
