import { setTimeout as attendre } from 'node:timers/promises';

/** Erreur d'un fournisseur, avec son statut HTTP (pour savoir s'il faut réessayer). */
export class ErreurFournisseur extends Error {
  constructor(statut, message, retryAfter) {
    super(message);
    this.statut = statut;
    if (retryAfter?.trim()) {
      const secondes = Number(retryAfter);
      this.attenteMs = Number.isFinite(secondes)
        ? secondes * 1000
        : Date.parse(retryAfter) - Date.now();
    }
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
      const recul = 1000 * 2 ** i + Math.random() * 500;
      const delai = Math.min(20_000, Math.max(recul, e.attenteMs || 0));
      await attendre(delai, undefined, { signal });
    }
  }
  throw derniere;
}
