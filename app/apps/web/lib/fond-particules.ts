// Boule de particules : une sphère très dense, faite de milliers de points, sur un ciel étoilé.
// Les valeurs sont fixes (pas de hasard) : même dessin d'une ouverture à l'autre.
const NOMBRE = 6400;
const ANGLE_OR = Math.PI * (3 - Math.sqrt(5));
const NIVEAUX = 12;

function graine(i: number, sel: number): number {
  const x = Math.sin(i * 12.9898 + sel * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Points répartis sur la sphère, avec une épaisseur : plus dense au centre, plus léger au bord.
const SPHERE = Array.from({ length: NOMBRE }, (_, i) => {
  const y = 1 - (i / (NOMBRE - 1)) * 2;
  const rayon = Math.sqrt(1 - y * y);
  const angle = ANGLE_OR * i;
  const epaisseur = Math.pow(graine(i, 1), 0.46);
  return {
    x: Math.cos(angle) * rayon * epaisseur,
    y: y * epaisseur,
    z: Math.sin(angle) * rayon * epaisseur,
    taille: 0.9 + graine(i, 2) * 0.9,
  };
});

// Ciel étoilé : quelques étoiles plus vives, qui scintillent doucement.
const ETOILES = Array.from({ length: 280 }, (_, i) => ({
  x: graine(i, 5),
  y: graine(i, 6),
  t: graine(i, 7) * Math.PI * 2,
  v: 0.6 + graine(i, 8) * 1.6,
  taille: graine(i, 9) < 0.14 ? 2 : 1.25,
}));

const lisser = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

function pointsSix() {
  const masque = document.createElement('canvas');
  masque.width = 220;
  masque.height = 80;
  const ctx = masque.getContext('2d');
  if (!ctx) return [];
  ctx.font = '900 72px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SIX', 110, 42);
  const pixels = ctx.getImageData(0, 0, 220, 80).data;
  // Chaque pixel de lettre devient trois points à des profondeurs différentes : la lettre a un volume.
  const points: { x: number; y: number; z: number }[] = [];
  for (let y = 0; y < 80; y += 2)
    for (let x = 0; x < 220; x += 2)
      if (pixels[(y * 220 + x) * 4 + 3] >= 128) {
        const px = (x - 110) / 130;
        const py = (y - 40) / 130;
        points.push({ x: px, y: py, z: -0.2 }, { x: px, y: py, z: 0 }, { x: px, y: py, z: 0.2 });
      }
  return points;
}

export function creerFondParticules() {
  let lettres: ReturnType<typeof pointsSix> | undefined;
  let debut: number | null = null;
  let dedans = false;
  let pointeur: { x: number; y: number } | null = null;
  // Grande boule, au centre droit sur ordinateur ; en haut de l'écran sur téléphone, pour laisser le texte lisible.
  const geometrie = (l: number, h: number) =>
    l >= 650
      ? { x: l * 0.72, y: h * 0.5, r: Math.min(l * 0.3, h * 0.42, 330) }
      : { x: l * 0.5, y: h * 0.34, r: Math.min(l * 0.4, h * 0.24, 230) };
  return {
    pointer(x: number, y: number, l: number, h: number, temps: number, appui = false) {
      const centre = geometrie(l, h);
      pointeur = { x, y };
      const proche = Math.hypot(x - centre.x, y - centre.y) < centre.r;
      if (proche && (appui || !dedans) && debut === null) debut = temps;
      dedans = proche;
    },
    quitter() {
      pointeur = null;
      dedans = false;
    },
    dessiner(
      ctx: CanvasRenderingContext2D,
      l: number,
      h: number,
      secondes: number,
      rgb: string,
      clair: boolean,
    ) {
      const alphaMax = clair ? 0.55 : 0.9;

      // Ciel étoilé, derrière la boule.
      ctx.save();
      ctx.fillStyle = `rgb(${rgb})`;
      for (const e of ETOILES) {
        const x = e.x * l;
        const y = ((e.y + secondes * e.v * 0.003) % 1) * h;
        const phase = secondes * e.v * 2.1 + e.t;
        const scintille = (0.5 + 0.5 * Math.sin(phase)) ** 2;
        const taille = e.taille * (0.8 + 0.55 * scintille);
        const intensite = (clair ? 0.65 : 1) * (0.15 + 0.85 * scintille);
        ctx.globalAlpha = intensite;
        ctx.fillRect(x - taille / 2, y - taille / 2, taille, taille);
        if (e.taille === 2) {
          const rayon = 2 + 3 * scintille;
          ctx.globalAlpha = intensite * scintille * 0.6;
          ctx.fillRect(x - rayon, y - 0.5, rayon * 2, 1);
          ctx.fillRect(x - 0.5, y - rayon, 1, rayon * 2);
        }
      }
      ctx.restore();

      const centre = geometrie(l, h);
      // Halo doux qui fait ressortir le cœur dense de la boule.
      const halo = ctx.createRadialGradient(
        centre.x,
        centre.y,
        0,
        centre.x,
        centre.y,
        centre.r * 1.3,
      );
      halo.addColorStop(0, `rgba(${rgb}, ${clair ? 0.1 : 0.16})`);
      halo.addColorStop(0.6, `rgba(${rgb}, ${clair ? 0.04 : 0.06})`);
      halo.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, l, h);

      const t = debut === null ? 0 : secondes - debut;
      const morphose =
        debut === null ? 0 : lisser((t - 0.28) / 0.8) * (1 - lisser((t - 2.3) / 0.9));
      const dispersion = debut === null ? 0 : Math.sin(Math.PI * lisser(t / 0.95)) * 0.33;
      if (t >= 3.2) debut = null;
      if (morphose > 0) lettres ??= pointsSix();

      // Niveaux de transparence précalculés : pas de chaîne créée à chaque point.
      const seaux = Array.from(
        { length: NIVEAUX + 1 },
        (_, k) => `rgba(${rgb}, ${((k / NIVEAUX) * alphaMax).toFixed(3)})`,
      );

      // La boule tourne ; pendant que le SIX se forme, la rotation revient de face, avec un léger balancement
      // pour que le volume des lettres reste visible.
      const angle = secondes * 0.22 * (1 - morphose) + Math.sin(secondes * 0.9) * 0.4 * morphose;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let i = 0; i < SPHERE.length; i++) {
        const p = SPHERE[i];
        const lettre = lettres?.[Math.floor((i * lettres.length) / NOMBRE)];
        // Position 3D : sphère ou lettre, puis éclatement léger pendant la transition.
        const eclat = 1 + dispersion * (0.75 + (i % 7) / 7);
        const sx = (p.x * (1 - morphose) + (lettre?.x ?? 0) * morphose) * eclat;
        const sy = (p.y * (1 - morphose) + (lettre?.y ?? 0) * morphose) * eclat;
        const sz = (p.z * (1 - morphose) + (lettre?.z ?? 0) * morphose) * eclat;
        // Rotation autour de l'axe vertical, puis projection en perspective légère.
        const profondeur = sz * cos - sx * sin;
        const projection = 1 + profondeur * 0.2;
        let x = centre.x + centre.r * (sx * cos + sz * sin) * projection;
        let y = centre.y + centre.r * sy * projection;
        if (pointeur) {
          const dx = x - pointeur.x;
          const dy = y - pointeur.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const effet = Math.max(0, 1 - distance / 72) * 24 * (1 - morphose);
          if (distance > 0.1) {
            x += (dx / distance) * effet;
            y += (dy / distance) * effet;
          }
        }
        // Les points du devant brillent plus que ceux du fond.
        const alpha = alphaMax * (0.2 + 0.8 * ((profondeur + 1) / 2)) + morphose * 0.2;
        const k = Math.max(0, Math.min(NIVEAUX, Math.round((alpha / alphaMax) * NIVEAUX)));
        ctx.fillStyle = seaux[k];
        ctx.fillRect(x, y, p.taille, p.taille);
      }
    },
  };
}
