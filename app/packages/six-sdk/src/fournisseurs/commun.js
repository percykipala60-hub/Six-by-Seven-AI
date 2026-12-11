/** Erreur d'un fournisseur, avec son statut HTTP (pour savoir s'il faut réessayer). */
export class ErreurFournisseur extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

const REESSAYABLES = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

/** Réessaie les pannes passagères (surcharge, limite de débit, réseau) : 4 essais, attente croissante. */
export async function avecReessais(f, signal, essais = 4) {
  let derniere;
  for (let i = 0; i < essais; i++) {
    if (signal?.aborted) throw new Error('Tâche arrêtée.');
    try {
      return await f();
    } catch (e) {
      derniere = e;
      if (signal?.aborted) throw e;
      const passagere =
        e instanceof ErreurFournisseur ? REESSAYABLES.has(e.statut) : e?.name === 'TypeError';
      if (!passagere || i === essais - 1) throw e;
      await new Promise((r) =>
        setTimeout(r, Math.min(20_000, 1000 * 2 ** i + Math.random() * 500)),
      );
    }
  }
  throw derniere;
}
