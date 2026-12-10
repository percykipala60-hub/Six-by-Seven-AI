'use strict';
/**
 * Six garde la page du site chargée tant qu'elle reste ouverte : une nouvelle version mise en ligne n'y arrivait
 * qu'après un rechargement à la main (↻). Au retour dans l'app, la version en ligne (/api/version) est comparée à
 * celle de la page ; si elle a changé, la page se recharge, mais seulement si rien ne serait perdu : aucune tâche de
 * Cosinus en cours, aucun terminal ouvert, rien d'écrit dans un champ, aucune réponse, lecture ou dictée en cours
 * (bouton « Arrêter… » visible), aucune fenêtre de dialogue ouverte. Sinon, on réessaiera au prochain retour.
 */

/** État de la page, lu dans la page elle-même : vrai si un rechargement ne ferait rien perdre. */
const SCRIPT_CALME = `(() => {
  const champs = document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url], [contenteditable=""], [contenteditable=true]');
  for (const c of champs) if (String(c.value ?? c.textContent ?? '').trim()) return false;
  for (const b of document.querySelectorAll('button'))
    if (/^Arrêter/.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')) return false;
  if (document.querySelector('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]')) return false;
  return true;
})()`;

/** Recharger ? Seulement avec deux versions connues et différentes, et rien en cours. */
function doitRecharger({ page, enLigne, occupe, calme }) {
  return Boolean(page && enLigne && page !== enLigne && !occupe && calme);
}

function creerSiteAJour({
  origine,
  chercher = fetch,
  intervalle = 2 * 60_000,
  maintenant = Date.now,
}) {
  let page = null; // version du site que la page affichée a chargée
  let derniere = 0;
  let encours = false;

  async function versionEnLigne() {
    try {
      const r = await chercher(`${origine}/api/version`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return null;
      const j = await r.json();
      return typeof j?.commit === 'string' && j.commit ? j.commit : null;
    } catch {
      return null;
    }
  }

  return {
    /** La page de l'app vient de se charger : on retient la version en ligne à ce moment-là. */
    async pageChargee() {
      page = await versionEnLigne();
    },
    /**
     * Retour dans l'app : recharge si le site a changé et que rien n'est en cours. `occupe()` et `calme()` sont lus au
     * dernier moment ; `recharger()` fait le rechargement. Renvoie vrai si la page a été rechargée.
     */
    async auRetour({ occupe, calme, recharger }) {
      if (encours || maintenant() - derniere < intervalle) return false;
      encours = true;
      derniere = maintenant();
      try {
        const enLigne = await versionEnLigne();
        if (!doitRecharger({ page, enLigne, occupe: false, calme: true })) return false;
        const ok = doitRecharger({
          page,
          enLigne,
          occupe: Boolean(occupe()),
          calme: Boolean(await calme()),
        });
        if (ok) recharger();
        return ok;
      } finally {
        encours = false;
      }
    },
    version: () => page,
  };
}

module.exports = { SCRIPT_CALME, doitRecharger, creerSiteAJour };
