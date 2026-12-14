// Aurore boréale : des rideaux de lumière striés, avec une arête vive et un voile qui s'éteint vers le haut.
// Calculée pixel par pixel dans un tampon à basse résolution, puis agrandie en lissant : doux, sans coût excessif.

const RIDEAUX = [
  { y: 0.34, amp: 0.1, freq: 1.2, vitesse: 0.16, decalage: 0, hauteur: 0.34 },
  { y: 0.42, amp: 0.08, freq: 2.0, vitesse: 0.22, decalage: 2.0, hauteur: 0.26 },
  { y: 0.3, amp: 0.12, freq: 0.8, vitesse: 0.12, decalage: 4.1, hauteur: 0.3 },
];

export function creerFondAurore() {
  // Profils de lumière indépendants du temps, échantillonnés une seule fois.
  const n = 4096;
  const corps = new Float32Array(n + 1);
  const bord = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const d = i / n;
    corps[i] = (1 - d) ** 1.7 * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, d * 3))) * 0.85;
    bord[i] = Math.exp(-(((d * 0.34) / 0.022) ** 2)) * 0.42;
  }
  let intensites = new Float32Array(0);
  let teintes = new Float32Array(0);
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
      const pas = Math.max(l < 650 ? 4 : 3, l / 360, h / 203);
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
        intensites = new Float32Array(hauteur);
        teintes = new Float32Array(hauteur);
      }
      const a = rgb.split(', ').map(Number);
      const b = rgb2.split(', ').map(Number);
      const force = clair ? 0.45 : 0.75;
      const donnees = image.data;

      // Calculer chaque courbe une fois par colonne et parcourir seulement sa partie visible.
      for (let x = 0; x < w; x++) {
        const u = x / w;
        intensites.fill(0);
        teintes.fill(0);
        for (const c of RIDEAUX) {
          const t = secondes * c.vitesse;
          const bas =
            c.y +
            c.amp * Math.sin(u * Math.PI * 2 * c.freq + c.decalage + t) +
            0.03 * Math.sin(u * 23 - t * 2 + c.decalage);
          const epaisseur =
            c.hauteur * (0.75 + 0.25 * Math.sin(u * 3.1 + c.decalage * 2 + secondes * 0.05));
          const large = u * Math.PI * 2 * (22 + c.freq * 6) + c.decalage;
          const fin = u * Math.PI * 2 * (90 + c.freq * 20) - t * 4;
          const debut = Math.max(0, Math.ceil((bas - epaisseur) * hauteur));
          const finY = Math.min(hauteur - 1, Math.floor((bas + 0.02) * hauteur));
          for (let y = debut; y <= finY; y++) {
            const v = y / hauteur;
            const dist = bas - v;
            const d = Math.min(1, Math.max(0, dist / epaisseur));
            const fondu = Math.min(1, Math.max(0, (dist + 0.02) / 0.03));
            const lumiere =
              corps[Math.round(d * n)] + bord[Math.round((Math.abs(dist) * n) / 0.34)];
            const rayons =
              0.6 + 0.3 * Math.sin(large + Math.sin(v * 5 + t) * 2.2) + 0.1 * Math.sin(fin + v * 3);
            const plis = 0.7 + 0.3 * Math.sin(v * 16 - t * 3 + u * 9 + c.decalage);
            const poids = lumiere * (0.25 + 0.75 * rayons) * plis * fondu;
            intensites[y] += poids;
            teintes[y] += d * poids;
          }
        }
        for (let y = 0; y < hauteur; y++) {
          const i = (y * w + x) * 4;
          const intensite = intensites[y];
          donnees[i + 3] = Math.min(1, intensite) * force * 255;
          if (!intensite) continue;
          const mix = teintes[y] / intensite;
          donnees[i] = a[0] + (b[0] - a[0]) * mix;
          donnees[i + 1] = a[1] + (b[1] - a[1]) * mix;
          donnees[i + 2] = a[2] + (b[2] - a[2]) * mix;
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
