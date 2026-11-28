/**
 * Routeur de Six (le « chef ») : chaque demande est classée, puis confiée au spécialiste le plus fort pour ce
 * travail. En local (Ollama), chaque spécialité peut avoir son modèle :
 *   IA_LOCALE_MODELE_CONVERSATION, _RAPPORT, _ORDINATEUR, _WEB, _CULTURE
 * (à défaut : IA_LOCALE_MODELE_AGENT pour l'ordinateur et le web, IA_LOCALE_MODELE pour le reste).
 * En ligne (Claude, OpenAI), le même modèle fait tout : la spécialité sert alors seulement aux consignes.
 * Le chef est fait de règles : instantané, sans modèle à charger.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export { classer, formatsParDefaut, type Specialite } from './routeur-regles';
import type { Specialite } from './routeur-regles';

const stockage = new AsyncLocalStorage<Specialite>();

/** À appeler au début du traitement d'une demande : tout ce qui suit (y compris l'agent) suit cette spécialité. */
export function fixerSpecialite(s: Specialite): void {
  stockage.enterWith(s);
}
export function specialiteCourante(): Specialite | undefined {
  return stockage.getStore();
}

/** Modèle local (Ollama) du spécialiste de la demande en cours, ou '' (on garde le modèle par défaut). */
export function modeleLocalSpecialiste(env: (n: string) => string | undefined): string {
  const s = specialiteCourante();
  if (!s) return '';
  const propre = env(`IA_LOCALE_MODELE_${s.toUpperCase()}`);
  if (propre) return propre;
  if (s === 'ordinateur' || s === 'web') return env('IA_LOCALE_MODELE_AGENT') ?? '';
  return '';
}
