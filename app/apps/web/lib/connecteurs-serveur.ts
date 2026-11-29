export type ServiceConnecteur = 'netlify' | 'vercel' | 'drive';

export async function ressourcesConnecteur(service: ServiceConnecteur, jeton: string) {
  const adresses = {
    netlify: 'https://api.netlify.com/api/v1/sites?per_page=20',
    vercel: 'https://api.vercel.com/v9/projects?limit=20',
    drive:
      'https://www.googleapis.com/drive/v3/files?pageSize=20&q=trashed%20%3D%20false&fields=files(id,name)',
  };
  const res = await fetch(adresses[service], {
    headers: { authorization: 'Bearer ' + jeton },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw Error('Service temporairement indisponible.');
  const data = await res.json();
  const lignes = service === 'netlify' ? data : service === 'drive' ? data.files : data.projects;
  if (!Array.isArray(lignes)) throw Error('Réponse du service invalide.');
  return lignes
    .slice(0, 20)
    .flatMap((item) =>
      typeof item?.id === 'string' && typeof item?.name === 'string'
        ? [{ id: item.id, nom: item.name }]
        : [],
    );
}
