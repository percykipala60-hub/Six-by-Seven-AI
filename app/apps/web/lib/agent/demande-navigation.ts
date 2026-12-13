import { demandeApplication } from './langage-oral';

/**
 * Chat de l'app de bureau : la demande passe-t-elle par le web (ouvrir un site, chercher en ligne, cliquer,
 * remplir) ? Alors Six pilote le navigateur interne ; sinon il répond directement, plus vite.
 */
const NAVIGATION =
  /\b(ouvre|ouvrir|va sur|aller sur|rends-toi sur|navigue|naviguer|clique|cliquer|remplis|remplir|connecte-toi sur|cherche sur (le )?(web|internet|net|google)|recherche sur (le )?(web|internet|net|google)|sur le site|site web|page web|dans le navigateur|onglet)\b|https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|net|fr|cd|io|gov|edu)\b/i;

export function demandeNavigation(question: string): boolean {
  return NAVIGATION.test(question);
}

/**
 * Cosinus : le navigateur interne seulement À LA DEMANDE de la personne (aller sur un site, ouvrir une page ou un
 * onglet, cliquer, remplir, se connecter, « c'est quoi ce bouton ? », « dans le navigateur »). Une simple recherche
 * (« cherche le prix… ») se fait en coulisses, comme sur le web et le téléphone qui n'ont pas de navigateur interne.
 */
const NAVIGATEUR_DEMANDE =
  /(?<![\wÀ-ÿ])(va sur|aller sur|allons sur|rends-toi sur|entre sur|ouvre (?:le site|la page|l['’]onglet|un onglet|github|google|youtube|le lien)|navigue|naviguer|clique|cliquer|appuie sur|remplis|remplir|(?:d[ée])?connecte-(?:toi|moi)|dans le navigateur|navigateur interne|sur le site|ce bouton|cette page|ce menu|(?:les )?(?:param[eè]tres|r[ée]glages) (?:de )?(?:github|google|mon compte)|onglet)(?![\wÀ-ÿ])|https?:\/\/|www\./i;
/** Un site précis où agir (« sur GitHub », « depuis GitHub », « mon compte Google », « mot de passe GitHub »). */
const SITE_PRECIS =
  /(?<![\wÀ-ÿ])(?:(?:sur|dans|depuis) (?:mon compte )?(?:github|gitlab|youtube|gmail|facebook|linkedin|instagram|amazon)|(?:mon|de mon|sur mon) compte (?:github|gitlab|google|youtube|facebook|linkedin|instagram|amazon)|mot de passe (?:github|google|gmail|facebook))(?![\wÀ-ÿ])/i;

/** « Va sur solide », « mets-toi sur exel » : une application de l'ordinateur, pas un site. */
const SITE_NOMME =
  /https?:\/\/|www\.|\.(?:com|org|net|fr|cd)\b|\b(?:site|page web|navigateur|internet|le net|le web|github|google|youtube)\b/i;

export function demandeNavigateurInterne(...textes: (string | undefined)[]): boolean {
  return textes.some(
    (t) =>
      Boolean(t) &&
      !(demandeApplication(t as string) && !SITE_NOMME.test(t as string)) &&
      (NAVIGATEUR_DEMANDE.test(t as string) ||
        SITE_PRECIS.test(t as string) ||
        /\b(?:ouvre|ouvrir) (?:internet|le net|le web|le navigateur)\b/i.test(t as string)),
  );
}
