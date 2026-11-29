/**
 * Espace Code (volet) : le code HTML/CSS/JS gardé sur l'appareil, partagé entre l'éditeur et la discussion.
 * Quand l'espace Code est ouvert, la demande envoyée à Six contient ce code ; Six répond avec des blocs
 * ```six-html / ```six-css / ```six-js (contenu complet de la partie changée), appliqués aussitôt dans l'éditeur.
 */
export type LangueCode = 'html' | 'css' | 'js';
export type SourcesCode = Record<LangueCode, string>;

/** Début de la demande quand l'espace Code est ouvert (le serveur s'en sert pour ne pas la traiter en question de lieu). */
export const ENTETE_ESPACE_CODE = 'Espace Code ouvert à côté de la discussion';
export const estDemandeEspaceCode = (texte: string) => texte.startsWith(ENTETE_ESPACE_CODE);

export const CLE_CODE = 'six-espace-code';
export const EVENEMENT_CODE = 'six-code-maj';
export const CODE_PARTIE_MAX = 60_000;

export const CODE_DEPART: SourcesCode = {
  html: '<main class="carte">\n  <h1>Bonjour !</h1>\n  <p>Modifiez le code ou demandez à Six : l’aperçu change aussitôt.</p>\n  <button id="b">Cliquez</button>\n</main>\n',
  css: 'body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  font-family: system-ui, sans-serif;\n  background: linear-gradient(135deg, #eef2ff, #fdf2f8);\n}\n.carte {\n  padding: 32px 40px;\n  border-radius: 20px;\n  background: white;\n  box-shadow: 0 20px 50px rgb(0 0 0 / 0.08);\n  text-align: center;\n}\nh1 {\n  color: #4f7cff;\n}\nbutton {\n  padding: 10px 18px;\n  border: 0;\n  border-radius: 999px;\n  background: #4f7cff;\n  color: white;\n  font-weight: 600;\n  cursor: pointer;\n}\n',
  js: "document.getElementById('b').onclick = () => {\n  document.querySelector('p').textContent = 'Ça marche !';\n};\n",
};

export function lireCode(): SourcesCode {
  try {
    const s = JSON.parse(localStorage.getItem(CLE_CODE) ?? '') as Partial<SourcesCode>;
    return { ...CODE_DEPART, ...s };
  } catch {
    return CODE_DEPART;
  }
}

export function garderCode(s: SourcesCode): void {
  try {
    localStorage.setItem(CLE_CODE, JSON.stringify(s));
  } catch {
    /* stockage plein : le code reste à l'écran */
  }
}

/** Code envoyé avec la demande (chaque partie tronquée à la limite du serveur). */
export function codePourSix(): SourcesCode {
  const s = lireCode();
  return {
    html: s.html.slice(0, CODE_PARTIE_MAX),
    css: s.css.slice(0, CODE_PARTIE_MAX),
    js: s.js.slice(0, CODE_PARTIE_MAX),
  };
}

const NOMS: Record<LangueCode, string> = { html: 'HTML', css: 'CSS', js: 'JavaScript' };
const BLOC = /```six-(html|css|js)[^\n]*\n([\s\S]*?)```/g;

/**
 * Applique dans l'éditeur les blocs ```six-… de la réponse de Six ; renvoie la réponse où chaque bloc appliqué
 * devient une courte mention (le code complet est dans l'éditeur).
 */
export function appliquerCodeDeSix(reponse: string): string {
  const parties: Partial<SourcesCode> = {};
  const texte = reponse.replace(BLOC, (_, l: LangueCode, contenu: string) => {
    parties[l] = contenu.replace(/\n$/, '');
    return `*${NOMS[l]} mis à jour dans l’espace Code.*`;
  });
  if (!Object.keys(parties).length) return reponse;
  const suivant = { ...lireCode(), ...parties };
  garderCode(suivant);
  window.dispatchEvent(new CustomEvent(EVENEMENT_CODE, { detail: suivant }));
  return texte;
}
