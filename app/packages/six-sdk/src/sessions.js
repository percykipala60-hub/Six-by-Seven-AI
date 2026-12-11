/** Sessions : la conversation est gardée sur l'ordinateur pour être reprise (options.resume). */
import fs from 'node:fs/promises';
import path from 'node:path';

const ID = /^[A-Za-z0-9_-]{1,80}$/;

function fichier(dossier, id) {
  if (!ID.test(id)) throw new Error('Identifiant de session invalide.');
  return path.join(dossier, 'sessions-six', `${id}.json`);
}

export async function lireSession(dossier, id) {
  try {
    const d = JSON.parse(await fs.readFile(fichier(dossier, id), 'utf8'));
    return d && Array.isArray(d.messages) ? d : null;
  } catch {
    return null;
  }
}

export async function ecrireSession(dossier, s) {
  const f = fichier(dossier, s.id);
  await fs.mkdir(path.dirname(f), { recursive: true });
  const temporaire = `${f}.${process.pid}.tmp`;
  await fs.writeFile(temporaire, JSON.stringify({ ...s, maj: new Date().toISOString() }), 'utf8');
  await fs.rename(temporaire, f);
}
