/**
 * Règles du routeur de Six (sans dépendance serveur) : utilisables aussi dans la page.
 * Voir lib/routeur.ts pour le choix du modèle.
 */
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
