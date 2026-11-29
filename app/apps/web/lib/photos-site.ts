export const PHOTO_RESTAURANT = '/photos/salle-restaurant.webp';
// Jason Leung, licence Unsplash : https://unsplash.com/photos/poI7DelFiVA
export const PHOTO_RESTAURANT_URL = 'https://app.sixbysevenai.com' + PHOTO_RESTAURANT;

export function consignePhotoRestaurant(question: string): string {
  if (
    !/\b(?:restaurants?|bistrots?|brasseries?)\b/i.test(question) ||
    /\bsans\s+(?:aucune?\s+)?(?:photos?|images?)\b/i.test(question)
  )
    return '';
  return `\nPour ce site de restaurant, privilégie les photos fournies. En leur absence, intègre <img src="${PHOTO_RESTAURANT_URL}" alt="Vue d’une salle de restaurant"> dans le visuel principal, avec une mention « Photo d’illustration · Jason Leung / Unsplash ». Ne remplace pas la photo par une icône ou du SVG.`;
}

export function ajouterPhotoRestaurant(texte: string, question: string): string {
  if (
    !consignePhotoRestaurant(question) ||
    !/<body\b[^>]*>/i.test(texte) ||
    !/<\/html\s*>/i.test(texte) ||
    texte.includes(PHOTO_RESTAURANT_URL) ||
    /<img\b[^>]*\bsrc\s*=\s*["']data:image\/(?:jpeg|png|webp|avif);base64,/i.test(texte)
  )
    return texte;
  const emplacement = /<\/header\s*>/i.exec(texte) ?? /<body\b[^>]*>/i.exec(texte);
  if (!emplacement) return texte;
  const fin = emplacement.index + emplacement[0].length;
  const photo = `<figure style="width:min(90%,70rem);margin:2rem auto;text-align:center"><img src="${PHOTO_RESTAURANT_URL}" alt="Vue d’une salle de restaurant" style="display:block;width:100%;max-height:32rem;object-fit:cover;border-radius:1rem"><figcaption>Photo d’illustration · Jason Leung / Unsplash</figcaption></figure>`;
  return texte.slice(0, fin) + '\n' + photo + '\n' + texte.slice(fin);
}
