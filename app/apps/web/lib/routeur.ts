/**
 * Routeur de Six (le « chef ») : chaque demande est classée, puis confiée au spécialiste le plus fort pour ce
 * travail. En local (Ollama), chaque spécialité peut avoir son modèle :
 *   IA_LOCALE_MODELE_CONVERSATION, _RAPPORT, _ORDINATEUR, _WEB, _CULTURE
 * (à défaut : IA_LOCALE_MODELE_AGENT pour l'ordinateur et le web, IA_LOCALE_MODELE pour le reste).
 * En ligne (Claude, OpenAI), le même modèle fait tout : la spécialité sert alors seulement aux consignes.
 * Le chef est fait de règles : instantané, sans modèle à charger.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { styleSiteDemande } from './styles-site';

export type Specialite = 'conversation' | 'rapport' | 'ordinateur' | 'web' | 'culture';

const ORDINATEUR =
  /(?<![\wÀ-ÿ])(ouvre|ouvrir|lance|lancer|clique|cliquer|tape|taper|ferme|fermer|va sur|vas sur|aller sur)\s+(le |la |l'|l’|les |sur )?(word|excel|powerpoint|solidworks|ltspice|bloc-notes|notepad|paint|explorateur|application|appli|logiciel|fenêtre|dossier|fichier)|(?<![\wÀ-ÿ])(sur (mon|l'|l’)\s*(ordinateur|pc)|contrôle de l'ordinateur|dans (word|excel|powerpoint|solidworks))(?![\wÀ-ÿ])/i;
const WEB =
  /(?<![\wÀ-ÿ])(navigue|naviguer|site web|sur internet|sur le web|page web|https?:\/\/|www\.|google|youtube|wikip[ée]dia|cherche en ligne|recherche en ligne)(?![\wÀ-ÿ])/i;
const RAPPORT =
  /(?<![\wÀ-ÿ])(rapport|m[ée]moire|tfc|th[eè]se|synth[eè]se|plan d[eu]|r[ée]dige|r[ée]diger|dissertation|expos[ée]|pr[ée]sentation|diaporama|powerpoint|cahier des charges|compte rendu|compte-rendu|article)(?![\wÀ-ÿ])/i;
const CULTURE =
  /^(qui|quand|o[uù]|pourquoi|comment|combien|quel(le)?s?|qu'est-ce|qu’est-ce|c'est quoi|c’est quoi|explique|d[ée]finis|d[ée]finition|raconte|histoire de|parle-moi de)(?![\wÀ-ÿ])/i;

/** Le chef : quelle spécialité pour cette demande ? */
export function classer(question: string): Specialite {
  const q = question.trim();
  if (styleSiteDemande(q)) return 'web';
  if (ORDINATEUR.test(q)) return 'ordinateur';
  if (RAPPORT.test(q)) return 'rapport';
  if (WEB.test(q)) return 'web';
  if (CULTURE.test(q) && q.length > 12) return 'culture';
  return 'conversation';
}

/** Rapport demandé sans format : un document Word, envoyé dans la discussion. « Va sur Word… » = l'ordinateur. */
export function formatsParDefaut(
  question: string,
  demandes: ('docx' | 'pdf')[],
): ('docx' | 'pdf')[] {
  if (demandes.length) return demandes;
  return classer(question) === 'rapport' ? ['docx'] : [];
}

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
