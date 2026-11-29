/**
 * Qui peut retirer qui (Réglages → Appareils connectés). Tous les appareils sont égaux (demande du 29/11) :
 * - chaque appareil connecté et reconnu (sa session est bien la sienne) peut retirer n'importe quel AUTRE appareil
 *   du compte, après avoir prouvé que c'est bien le titulaire (code à 6 chiffres par e-mail, plus le mot de passe
 *   du compte s'il en a un : voir lib/retrait-appareils.ts) ;
 * - un appareil ne se retire jamais lui-même de la liste : il peut seulement se déconnecter du compte.
 */

export type LigneAppareil = {
  appareil: string;
  methode: string;
  derniere_connexion: string;
  connecte: boolean;
};

/** Cet appareil (reconnu) peut-il retirer cet autre appareil ? */
export function peutRetirer(liste: LigneAppareil[], moi: string | null, cible: string): boolean {
  if (!moi || cible === moi) return false;
  const ici = liste.find((a) => a.appareil === moi);
  return Boolean(ici?.connecte) && liste.some((a) => a.appareil === cible && a.connecte);
}

/** Les autres appareils connectés que cet appareil peut retirer. */
export function appareilsRetirables(liste: LigneAppareil[], moi: string | null): string[] {
  return liste.filter((a) => peutRetirer(liste, moi, a.appareil)).map((a) => a.appareil);
}
