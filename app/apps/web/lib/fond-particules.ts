const NOMBRE = 360;
const ANGLE_OR = Math.PI * (3 - Math.sqrt(5));
const SPHERE = Array.from({ length: NOMBRE }, (_, i) => {
  const y = (i / (NOMBRE - 1)) * 2 - 1;
  const rayon = Math.sqrt(1 - y * y);
  const angle = ANGLE_OR * i;
  return { x: Math.cos(angle) * rayon, y, z: Math.sin(angle) * rayon };
});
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
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < 80; y += 2)
    for (let x = 0; x < 220; x += 2)
      if (pixels[(y * 220 + x) * 4 + 3] >= 128)
        points.push({ x: (x - 110) / 85, y: (y - 40) / 85 });
  return points;
}

export function creerFondParticules() {
  let lettres: ReturnType<typeof pointsSix> | undefined;
  let debut: number | null = null;
  let dedans = false;
  let pointeur: { x: number; y: number } | null = null;
  const geometrie = (l: number, h: number) => ({
    x: l * (l < 650 ? 0.5 : 0.73),
    y: h * 0.48,
    r: Math.min(l * 0.24, h * 0.22, 205),
  });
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
      const centre = geometrie(l, h);
      const t = debut === null ? 0 : secondes - debut;
      const morphose =
        debut === null ? 0 : lisser((t - 0.28) / 0.8) * (1 - lisser((t - 2.3) / 0.9));
      const dispersion = debut === null ? 0 : Math.sin(Math.PI * lisser(t / 0.95)) * 0.33;
      if (t >= 3.2) debut = null;
      if (morphose > 0) lettres ??= pointsSix();
      const cos = Math.cos(secondes * 0.32);
      const sin = Math.sin(secondes * 0.32);
      for (let i = 0; i < SPHERE.length; i++) {
        const p = SPHERE[i];
        const profondeur = p.z * cos - p.x * sin;
        const lettre = lettres?.[Math.floor((i * lettres.length) / NOMBRE)];
        const projection = 1 + profondeur * 0.17 + dispersion * (0.75 + (i % 7) / 7);
        let x =
          centre.x +
          centre.r *
            ((p.x * cos + p.z * sin) * projection * (1 - morphose) + (lettre?.x ?? 0) * morphose);
        let y =
          centre.y + centre.r * (p.y * projection * (1 - morphose) + (lettre?.y ?? 0) * morphose);
        if (pointeur) {
          const dx = x - pointeur.x;
          const dy = y - pointeur.y;
          const distance = Math.hypot(dx, dy);
          const effet = Math.max(0, 1 - distance / 72) * 24 * (1 - morphose);
          if (distance > 0.1) {
            x += (dx / distance) * effet;
            y += (dy / distance) * effet;
          }
        }
        const alpha = (clair ? 0.58 : 0.75) * (0.46 + (profondeur + 1) * 0.24 + morphose * 0.25);
        ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, 1 + (profondeur + 1) * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}
