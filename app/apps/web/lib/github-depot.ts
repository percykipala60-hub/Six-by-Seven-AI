/**
 * Environnement cloud relié à un dépôt GitHub : ce que Six a créé ou modifié repart dans le dépôt, en un commit
 * sur la branche de l'environnement (API Git de GitHub : blobs → arbre → commit → branche). Jeton d'installation
 * de l'application GitHub « Six by Seven » (droit « Contents : lecture et écriture » nécessaire).
 */
const GH = 'https://api.github.com';
const ENTETES = { accept: 'application/vnd.github+json', 'user-agent': 'Six-Cosinus' };

export class ErreurGithub extends Error {}

async function appel<T>(jeton: string, chemin: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GH}${chemin}`, {
    ...init,
    headers: { ...ENTETES, authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 403 || res.status === 404)
    throw new ErreurGithub(
      'GitHub refuse l’écriture : autorisez « Contents : lecture et écriture » pour l’application Six by Seven sur ce dépôt.',
    );
  if (!res.ok) throw new ErreurGithub('GitHub ne répond pas pour le moment.');
  return (await res.json()) as T;
}

/** Publie les fichiers dans le dépôt. Renvoie l'adresse du commit, ou '' s'il n'y avait rien à publier. */
export async function publierSurGithub(
  jeton: string,
  depot: string,
  branche: string,
  fichiers: { chemin: string; octets: Buffer }[],
  message: string,
): Promise<string> {
  if (!fichiers.length) return '';
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(depot))
    throw new ErreurGithub('Dépôt GitHub invalide.');
  if (!branche)
    branche =
      (await appel<{ default_branch?: string }>(jeton, `/repos/${depot}`)).default_branch || 'main';
  const ref = await appel<{ object: { sha: string } }>(
    jeton,
    `/repos/${depot}/git/ref/heads/${encodeURIComponent(branche)}`,
  );
  const parent = ref.object.sha;
  const commitParent = await appel<{ tree: { sha: string } }>(
    jeton,
    `/repos/${depot}/git/commits/${parent}`,
  );
  const arbre = [];
  for (const f of fichiers.slice(0, 500)) {
    const blob = await appel<{ sha: string }>(jeton, `/repos/${depot}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: f.octets.toString('base64'), encoding: 'base64' }),
    });
    arbre.push({ path: f.chemin, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const tree = await appel<{ sha: string }>(jeton, `/repos/${depot}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: commitParent.tree.sha, tree: arbre }),
  });
  const commit = await appel<{ sha: string; html_url: string }>(
    jeton,
    `/repos/${depot}/git/commits`,
    {
      method: 'POST',
      body: JSON.stringify({ message: message.slice(0, 2000), tree: tree.sha, parents: [parent] }),
    },
  );
  await appel(jeton, `/repos/${depot}/git/refs/heads/${encodeURIComponent(branche)}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: commit.sha }),
  });
  return commit.html_url;
}
