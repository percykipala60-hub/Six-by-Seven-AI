/**
 * Nom d'appareil déjà enregistré, sans l'ancien suffixe « · App de bureau Six » / « · App Six » (12/12 : on sait déjà
 * que c'est Six ; « Windows » ou « iPhone » suffit). Sans 'use client' : servi aussi aux e-mails, côté serveur.
 */
export function nomPropre(nom: string): string {
  return nom.replace(/\s*·\s*App(?: de bureau)? Six\b/g, '').trim() || nom;
}
