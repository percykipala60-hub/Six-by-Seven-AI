// Aurore boréale : des rideaux de lumière striés, avec une arête vive et un voile qui s'éteint vers le haut.
// Calculée pixel par pixel dans un tampon à basse résolution, puis agrandie en lissant : doux, sans coût excessif.

const RIDEAUX = [
  { y: 0.34, amp: 0.1, freq: 1.2, vitesse: 0.16, decalage: 0, hauteur: 0.34 },
  { y: 0.42, amp: 0.08, freq: 2.0, vitesse: 0.22, decalage: 2.0, hauteur: 0.26 },
  { y: 0.3, amp: 0.12, freq: 0.8, vitesse: 0.12, decalage: 4.1, hauteur: 0.3 },
];

export function creerFondAurore() {
  let tampon: HTMLCanvasElement | null = null;
  let contexte: CanvasRenderingContext2D | null = null;
  let image: ImageData | null = null;

  return {
    dessiner(
      ctx: CanvasRenderingContext2D,
      l: number,
      h: number,
      secondes: number,
      rgb: string,
      rgb2: string,
      clair: boolean,
    ) {
      // Grille fine sur ordinateur (arêtes nettes), plus large sur téléphone (moins de calcul).
      const pas = l < 650 ? 4 : 3;
      const w = Math.max(1, Math.ceil(l / pas));
      const hauteur = Math.max(1, Math.ceil(h / pas));
      if (!tampon || !contexte) {
        tampon = document.createElement('canvas');
        contexte = tampon.getContext('2d');
        if (!contexte) return;
      }
      if (tampon.width !== w || tampon.height !== hauteur || !image) {
        tampon.width = w;
        tampon.height = hauteur;
        image = contexte.createImageData(w, hauteur);
      }
      const a = rgb.split(', ').map(Number);
      const b = rgb2.split(', ').map(Number);
      const force = clair ? 0.45 : 0.75;
      const donnees = image.data;

      for (let y = 0; y < hauteur; y++) {
        const v = y / hauteur;
        for (let x = 0; x < w; x++) {
          const u = x / w;
          let intensite = 0;
          let r = 0;
          let g = 0;
          let bl = 0;
          for (const c of RIDEAUX) {
            // Arête basse du rideau : elle ondule dans le temps et d'un bout à l'autre de l'écran.
            const bas =
              c.y +
              c.amp * Math.sin(u * Math.PI * 2 * c.freq + c.decalage + secondes * c.vitesse) +
              0.03 * Math.sin(u * 23 - secondes * c.vitesse * 2 + c.decalage);
            const dist = bas - v; // > 0 au-dessus de l'arête
            const epaisseur =
              c.hauteur * (0.75 + 0.25 * Math.sin(u * 3.1 + c.decalage * 2 + secondes * 0.05));
            if (dist < -0.02 || dist > epaisseur) continue;
            // Fondu doux sous l'arête : pas de coupure nette, donc pas de crénelage.
            const fondu = Math.min(1, Math.max(0, (dist + 0.02) / 0.03));
            const d = Math.max(0, dist) / epaisseur; // 0 à l'arête, 1 au sommet du voile
            // Corps du voile : plus lumineux vers le bas, qui s'éteint vers le haut.
            const corps =
              Math.pow(1 - d, 1.7) * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, d * 3)));
            // Arête vive, fine et lumineuse.
            const bord = Math.exp(-((dist / 0.022) ** 2)) * 0.7;
            // Stries verticales : des rayons larges et fondus, puis un grain fin qui fait la texture.
            const rayons =
              0.6 +
              0.3 *
                Math.sin(
                  u * Math.PI * 2 * (22 + c.freq * 6) +
                    Math.sin(v * 5 + secondes * c.vitesse) * 2.2 +
                    c.decalage,
                ) +
              0.1 *
                Math.sin(u * Math.PI * 2 * (90 + c.freq * 20) - secondes * c.vitesse * 4 + v * 3);
            // Plis le long du rideau, qui se déplacent lentement vers le haut.
            const plis =
              0.7 + 0.3 * Math.sin(v * 16 - secondes * c.vitesse * 3 + u * 9 + c.decalage);
            const force_rideau =
              (corps * 0.85 + bord * 0.6) * (0.25 + 0.75 * rayons) * plis * fondu;
            if (force_rideau <= 0) continue;
            // Du vert-bleu (teinte principale) vers le violet (teinte secondaire) en montant.
            intensite += force_rideau;
            r += (a[0] * (1 - d) + b[0] * d) * force_rideau;
            g += (a[1] * (1 - d) + b[1] * d) * force_rideau;
            bl += (a[2] * (1 - d) + b[2] * d) * force_rideau;
          }
          const i = (y * w + x) * 4;
          if (intensite > 0) {
            donnees[i] = r / intensite;
            donnees[i + 1] = g / intensite;
            donnees[i + 2] = bl / intensite;
            donnees[i + 3] = Math.min(1, intensite) * force * 255;
          } else {
            donnees[i + 3] = 0;
          }
        }
      }
      if (!contexte || !tampon || !image) return;
      contexte.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tampon, 0, 0, l, h);
    },
  };
}
