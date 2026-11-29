import { expect, it } from 'vitest';
import { documentApercu, extraireArtefacts } from '../lib/artefacts';
import { ajouterPhotoRestaurant, PHOTO_RESTAURANT_URL } from '../lib/photos-site';

it('ajoute une photo au site de restaurant sans dupliquer le visuel', () => {
  const html = '<!doctype html><html><body><header>Bistrot</header></body></html>';
  const reponse = ['```html filename="site.html"', html, '```'].join('\n');
  const resultat = ajouterPhotoRestaurant(reponse, 'une page web pour un restaurant');
  const [site] = extraireArtefacts(resultat).artefacts;
  expect(site.contenu).toContain(PHOTO_RESTAURANT_URL);
  expect(site.contenu).toContain('Photo d’illustration');
  expect(documentApercu(site.contenu)).toContain('img-src data: blob: ' + PHOTO_RESTAURANT_URL);
  expect(ajouterPhotoRestaurant(resultat, 'site de restaurant')).toBe(resultat);
  expect(ajouterPhotoRestaurant(reponse, 'site pour une école')).toBe(reponse);
});
