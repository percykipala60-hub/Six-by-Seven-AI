/**
 * Format réel d'une image, lu dans ses premiers octets (base64) : l'IA refuse toute la demande (400) quand le format
 * annoncé n'est pas le bon. Les captures du navigateur sont en PNG alors que l'app les annonçait toutes en JPEG
 * (12/12 : « le service d'IA ne répond pas » juste après une capture). On ne se fie donc jamais au format annoncé.
 */
export function formatReel(i: {
  type: string;
  data: string;
}): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' {
  if (i.data.startsWith('iVBORw0KGgo')) return 'image/png';
  if (i.data.startsWith('/9j/')) return 'image/jpeg';
  if (i.data.startsWith('R0lGOD')) return 'image/gif';
  if (i.data.startsWith('UklGR')) return 'image/webp';
  return i.type === 'image/png' ? 'image/png' : 'image/jpeg';
}

/** Image de l'app (adresse data:) prête à partir : son format réel, jamais « JPEG » d'office. */
export function imagePourEnvoi(d: string): { type: 'image/jpeg' | 'image/png'; data: string } {
  const data = d.slice(d.indexOf(',') + 1);
  return {
    type: formatReel({ type: '', data }) === 'image/png' ? 'image/png' : 'image/jpeg',
    data,
  };
}
