export const FONDS_PERSONNELS = ['perso-1', 'perso-2', 'perso-3'] as const;
export type FondPersonnel = (typeof FONDS_PERSONNELS)[number];
export const FONDS_PERSONNELS_MODIFIES = 'six-fonds-personnels-modifies';

export function estFondPersonnel(id: string): id is FondPersonnel {
  return FONDS_PERSONNELS.some((emplacement) => emplacement === id);
}

function cle(id: FondPersonnel) {
  return `six-fond-image:${id}`;
}

export function lireFondPersonnel(id: FondPersonnel): string | null {
  try {
    const image = localStorage.getItem(cle(id));
    return image?.startsWith('data:image/jpeg;base64,') ? image : null;
  } catch {
    return null;
  }
}

export function ecrireFondPersonnel(id: FondPersonnel, image: string | null) {
  if (image) localStorage.setItem(cle(id), image);
  else localStorage.removeItem(cle(id));
  window.dispatchEvent(new Event(FONDS_PERSONNELS_MODIFIES));
}

export async function preparerFondPersonnel(fichier: File): Promise<string> {
  if (!fichier.type.startsWith('image/') || fichier.size > 20 * 1024 * 1024)
    throw new Error('Choisissez une image de 20 Mo maximum.');
  const url = URL.createObjectURL(fichier);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw new Error('Image illisible.');
    const echelle = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    for (const reduction of [1, 0.75, 0.5]) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * echelle * reduction));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * echelle * reduction));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const donnees = canvas.toDataURL('image/jpeg', 0.75);
      if (donnees.length <= 400_000) return donnees;
    }
    throw new Error('Cette image est trop lourde pour la galerie.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
