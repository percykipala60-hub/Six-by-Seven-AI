/**
 * Mémoire du chercheur de Six : ce qu'il apprend en cherchant sur internet, il le retient (sujet, notes, sources),
 * et le retrouve la fois suivante pour un sujet proche, au lieu de tout rechercher. Fichier local de l'ordinateur
 * (~/.six/memoire-recherche.jsonl), jamais envoyé ailleurs. 2 000 notes au plus (les plus anciennes partent).
 */
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export type NoteRecherche = { date: string; sujet: string; notes: string; sources: string[] };

const NOTES_MAX = 2000;
const fichier = () =>
  process.env.SIX_MEMOIRE_RECHERCHE || path.join(homedir(), '.six', 'memoire-recherche.jsonl');

const VIDES = new Set(
  'le la les un une des de du d l et ou a au aux en sur pour par avec dans que qui quoi est sont fais moi me mon ma mes ton ta tes stp svp the of and'.split(
    ' ',
  ),
);

/** Mots utiles d'un texte (sans accents ni petits mots), pour retrouver un sujet proche. */
export function motsCles(texte: string): string[] {
  return [
    ...new Set(
      texte
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .split(/[^a-z0-9]+/)
        .filter((m) => m.length > 2 && !VIDES.has(m)),
    ),
  ];
}

async function lire(): Promise<NoteRecherche[]> {
  try {
    return (await readFile(fichier(), 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as NoteRecherche);
  } catch {
    return [];
  }
}

/** Retient ce qu'une recherche a appris. */
export async function retenir(sujet: string, notes: string, sources: string[]): Promise<void> {
  const n: NoteRecherche = {
    date: new Date().toISOString(),
    sujet: sujet.slice(0, 300),
    notes: notes.slice(0, 1500),
    sources: sources.slice(0, 6),
  };
  try {
    await mkdir(path.dirname(fichier()), { recursive: true });
    await appendFile(fichier(), JSON.stringify(n) + '\n', 'utf8');
    const toutes = await lire();
    if (toutes.length > NOTES_MAX)
      await writeFile(
        fichier(),
        toutes
          .slice(-NOTES_MAX)
          .map((x) => JSON.stringify(x))
          .join('\n') + '\n',
        'utf8',
      );
  } catch {
    /* mémoire indisponible : la recherche reste valable */
  }
}

/** Les notes les plus proches d'une question (au moins deux mots en commun), les plus récentes d'abord. */
export async function rappeler(question: string, n = 3): Promise<NoteRecherche[]> {
  const q = new Set(motsCles(question));
  if (!q.size) return [];
  return (await lire())
    .map((note, i) => ({
      note,
      i,
      score: motsCles(`${note.sujet} ${note.notes}`).filter((m) => q.has(m)).length,
    }))
    .filter((x) => x.score >= Math.min(2, q.size))
    .sort((a, b) => b.score - a.score || b.i - a.i)
    .slice(0, n)
    .map((x) => x.note);
}

/** Bloc de consignes : ce que le chercheur sait déjà sur ce sujet. */
export function consigneSouvenirs(notes: NoteRecherche[]): string {
  if (!notes.length) return '';
  return (
    "\n\n## Ce que tu as déjà appris en cherchant (à réutiliser, à vérifier si c'est ancien)\n" +
    notes
      .map(
        (x) =>
          `- ${x.sujet} (${x.date.slice(0, 10)}) : ${x.notes.replace(/\s+/g, ' ').slice(0, 500)}${x.sources.length ? ` Sources : ${x.sources.join(' · ')}` : ''}`,
      )
      .join('\n')
  );
}
