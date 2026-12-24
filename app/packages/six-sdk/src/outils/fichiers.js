/**
 * Outils de fichiers : Read, Write, Edit, Glob, Grep.
 * Chemins absolus seulement (comme le SDK de Claude). Une modification exige d'avoir lu le fichier dans la session,
 * pour ne jamais écraser à l'aveugle ce que la personne a changé entre-temps.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const LIGNES_MAX = 2000;
const LONGUEUR_LIGNE_MAX = 2000;
const IMAGES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};
const IGNORES = new Set(['node_modules', '.git', '.next', 'dist', '__pycache__', '.venv', 'venv']);

function absolu(chemin) {
  if (typeof chemin !== 'string' || !chemin) throw new Error('Chemin manquant.');
  if (!path.isAbsolute(chemin)) throw new Error(`Le chemin doit être absolu : ${chemin}`);
  return path.normalize(chemin);
}

async function empreinte(f) {
  const s = await fs.stat(f);
  return `${s.size}:${s.mtimeMs}`;
}

export const Read = {
  nom: 'Read',
  lecture: true,
  description:
    'Lit un fichier (chemin absolu). Texte : lignes numérotées, 2000 au plus (offset et limit pour la suite). Images (png, jpg, gif, webp) : renvoyées pour être vues.',
  schema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Chemin absolu du fichier' },
      offset: { type: 'number', description: 'Première ligne à lire (1 = début)' },
      limit: { type: 'number', description: 'Nombre de lignes à lire' },
    },
    required: ['file_path'],
  },
  async executer(e, ctx) {
    const f = absolu(e.file_path);
    const s = await fs.stat(f).catch(() => null);
    if (!s) return { contenu: `Fichier introuvable : ${f}`, erreur: true };
    if (s.isDirectory())
      return {
        contenu: `C'est un dossier : ${f}. Utilise Glob ou une commande pour le lister.`,
        erreur: true,
      };
    const ext = path.extname(f).toLowerCase();
    if (IMAGES[ext]) {
      if (s.size > 5 * 1024 * 1024)
        return { contenu: 'Image trop lourde (plus de 5 Mo).', erreur: true };
      const donnees = (await fs.readFile(f)).toString('base64');
      ctx.etat.lus.set(f, await empreinte(f));
      return {
        contenu: [
          { type: 'image', source: { type: 'base64', media_type: IMAGES[ext], data: donnees } },
        ],
      };
    }
    if (s.size > 50 * 1024 * 1024)
      return {
        contenu: 'Fichier trop lourd pour être lu en entier : utilise Grep ou une commande.',
        erreur: true,
      };
    const texte = await fs.readFile(f, 'utf8');
    if (texte.includes('\u0000'))
      return { contenu: 'Fichier binaire : il ne se lit pas comme du texte.', erreur: true };
    const lignes = texte.split(/\r?\n/);
    const debut = Math.max(1, Math.floor(Number(e.offset) || 1));
    const nombre = Math.min(LIGNES_MAX, Math.max(1, Math.floor(Number(e.limit) || LIGNES_MAX)));
    const extrait = lignes.slice(debut - 1, debut - 1 + nombre);
    ctx.etat.lus.set(f, await empreinte(f));
    if (!texte.length) return { contenu: '(fichier vide)' };
    const sortie = extrait
      .map(
        (l, i) =>
          `${String(debut + i).padStart(6)}\t${l.length > LONGUEUR_LIGNE_MAX ? `${l.slice(0, LONGUEUR_LIGNE_MAX)}…` : l}`,
      )
      .join('\n');
    const reste = lignes.length - (debut - 1 + extrait.length);
    return {
      contenu:
        reste > 0
          ? `${sortie}\n… ${reste} lignes de plus (offset ${debut + extrait.length}).`
          : sortie,
    };
  },
};

/** Vérifie qu'on peut écrire : fichier lu avant (s'il existe) et pas changé depuis. */
async function verifierEcriture(f, ctx) {
  if (!existsSync(f)) return null;
  const lu = ctx.etat.lus.get(f);
  if (!lu) return `Lis d'abord le fichier avec Read avant de le modifier : ${f}`;
  if (lu !== (await empreinte(f)))
    return `Le fichier a changé depuis ta lecture : relis-le avec Read avant de le modifier.`;
  return null;
}

export const Write = {
  nom: 'Write',
  lecture: false,
  description:
    'Écrit un fichier (chemin absolu), en le créant ou en le remplaçant. Un fichier existant doit avoir été lu avant.',
  schema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Chemin absolu du fichier' },
      content: { type: 'string', description: 'Contenu complet' },
    },
    required: ['file_path', 'content'],
  },
  async executer(e, ctx) {
    const f = absolu(e.file_path);
    const refus = await verifierEcriture(f, ctx);
    if (refus) return { contenu: refus, erreur: true };
    const nouveau = !existsSync(f);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, String(e.content ?? ''), 'utf8');
    ctx.etat.lus.set(f, await empreinte(f));
    return { contenu: nouveau ? `Fichier créé : ${f}` : `Fichier remplacé : ${f}` };
  },
};

export const Edit = {
  nom: 'Edit',
  lecture: false,
  description:
    'Remplace un texte exact dans un fichier déjà lu. old_string doit y être une seule fois (sinon donne plus de contexte, ou replace_all pour tout remplacer).',
  schema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Chemin absolu du fichier' },
      old_string: { type: 'string', description: 'Texte exact à remplacer' },
      new_string: { type: 'string', description: 'Nouveau texte' },
      replace_all: { type: 'boolean', description: 'Remplacer toutes les occurrences' },
    },
    required: ['file_path', 'old_string', 'new_string'],
  },
  async executer(e, ctx) {
    const f = absolu(e.file_path);
    if (!existsSync(f)) return { contenu: `Fichier introuvable : ${f}`, erreur: true };
    const refus = await verifierEcriture(f, ctx);
    if (refus) return { contenu: refus, erreur: true };
    const texte = await fs.readFile(f, 'utf8');
    // Read montre des lignes sans \r : dans un fichier Windows (tout en CRLF), les textes reçus reprennent ses fins de ligne.
    const crlf = texte.includes('\r\n') && !/(?<!\r)\n/.test(texte);
    const adapter = (t) => (crlf ? t.replace(/\r?\n/g, '\r\n') : t);
    const ancien = adapter(String(e.old_string ?? ''));
    const nouveau = adapter(String(e.new_string ?? ''));
    if (!ancien) return { contenu: 'old_string est vide.', erreur: true };
    if (ancien === nouveau)
      return { contenu: 'old_string et new_string sont identiques.', erreur: true };
    const fois = texte.split(ancien).length - 1;
    if (fois === 0)
      return {
        contenu:
          'old_string introuvable dans le fichier (vérifie les espaces et retours à la ligne).',
        erreur: true,
      };
    if (fois > 1 && !e.replace_all)
      return {
        contenu: `old_string apparaît ${fois} fois : ajoute du contexte pour qu'il soit unique, ou replace_all.`,
        erreur: true,
      };
    const resultat = e.replace_all
      ? texte.split(ancien).join(nouveau)
      : texte.replace(ancien, () => nouveau);
    await fs.writeFile(f, resultat, 'utf8');
    ctx.etat.lus.set(f, await empreinte(f));
    return {
      contenu: `${f} modifié (${e.replace_all ? fois : 1} remplacement${(e.replace_all ? fois : 1) > 1 ? 's' : ''}).`,
    };
  },
};

/** Motif glob → expression régulière : **, *, ?, {a,b}. Séparateurs / ou \. */
export function globVersRegex(motif) {
  let r = '';
  const m = motif.replace(/\\/g, '/');
  for (let i = 0; i < m.length; i++) {
    const c = m[i];
    if (c === '*') {
      if (m[i + 1] === '*') {
        i++;
        if (m[i + 1] === '/') {
          i++;
          r += '(?:.*/)?';
        } else r += '.*';
      } else r += '[^/]*';
    } else if (c === '?') r += '[^/]';
    else if (c === '{') {
      const fin = m.indexOf('}', i);
      if (fin < 0) r += '\\{';
      else {
        r += `(?:${m
          .slice(i + 1, fin)
          .split(',')
          .map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*'))
          .join('|')})`;
        i = fin;
      }
    } else r += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${r}$`, process.platform === 'win32' ? 'i' : '');
}

async function* parcourir(dossier, base = dossier, signal) {
  let entrees;
  try {
    entrees = await fs.readdir(dossier, { withFileTypes: true });
  } catch {
    return;
  }
  for (const d of entrees) {
    if (signal?.aborted) return;
    const plein = path.join(dossier, d.name);
    if (d.isDirectory()) {
      if (IGNORES.has(d.name)) continue;
      yield* parcourir(plein, base, signal);
    } else if (d.isFile()) yield { plein, relatif: path.relative(base, plein).replace(/\\/g, '/') };
  }
}

export const Glob = {
  nom: 'Glob',
  lecture: true,
  description:
    'Trouve des fichiers par motif (ex. « **/*.docx », « src/**/*.{js,ts} »), du plus récent au plus ancien.',
  schema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Motif glob' },
      path: {
        type: 'string',
        description: 'Dossier où chercher (absolu ; par défaut le dossier de travail)',
      },
    },
    required: ['pattern'],
  },
  async executer(e, ctx) {
    const dossier = e.path ? absolu(e.path) : ctx.cwd;
    const re = globVersRegex(String(e.pattern ?? '**/*'));
    const trouves = [];
    for await (const f of parcourir(dossier, dossier, ctx.signal)) {
      if (re.test(f.relatif)) {
        const s = await fs.stat(f.plein).catch(() => null);
        trouves.push({ f: f.plein, t: s?.mtimeMs ?? 0 });
        if (trouves.length >= 5000) break;
      }
    }
    trouves.sort((a, b) => b.t - a.t);
    if (!trouves.length) return { contenu: 'Aucun fichier trouvé.' };
    const liste = trouves.slice(0, 200).map((x) => x.f);
    return {
      contenu:
        liste.join('\n') + (trouves.length > 200 ? `\n… ${trouves.length - 200} de plus.` : ''),
    };
  },
};

export const Grep = {
  nom: 'Grep',
  lecture: true,
  description:
    'Cherche une expression régulière dans les fichiers. output_mode : « files_with_matches » (défaut), « content » (lignes trouvées) ou « count ».',
  schema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Expression régulière' },
      path: {
        type: 'string',
        description: 'Fichier ou dossier (absolu ; par défaut le dossier de travail)',
      },
      glob: { type: 'string', description: 'Filtre de fichiers, ex. « *.py »' },
      output_mode: { type: 'string', enum: ['files_with_matches', 'content', 'count'] },
      '-i': { type: 'boolean', description: 'Sans tenir compte des majuscules' },
      head_limit: { type: 'number', description: 'Nombre de résultats au plus' },
    },
    required: ['pattern'],
  },
  async executer(e, ctx) {
    let re;
    try {
      re = new RegExp(String(e.pattern), e['-i'] ? 'i' : '');
    } catch (err) {
      return { contenu: `Expression invalide : ${err.message}`, erreur: true };
    }
    const cible = e.path ? absolu(e.path) : ctx.cwd;
    const filtre = e.glob
      ? globVersRegex(String(e.glob).includes('/') ? e.glob : `**/${e.glob}`)
      : null;
    const mode = e.output_mode || 'files_with_matches';
    const limite = Math.max(1, Math.min(1000, Number(e.head_limit) || 250));
    const s = await fs.stat(cible).catch(() => null);
    if (!s) return { contenu: `Introuvable : ${cible}`, erreur: true };
    const fichiers = s.isFile()
      ? [{ plein: cible, relatif: path.basename(cible) }]
      : parcourir(cible, cible, ctx.signal);
    const sortie = [];
    for await (const f of fichiers) {
      if (filtre && !filtre.test(f.relatif)) continue;
      const st = await fs.stat(f.plein).catch(() => null);
      if (!st || st.size > 10 * 1024 * 1024) continue;
      const texte = await fs.readFile(f.plein, 'utf8').catch(() => '');
      if (!texte || texte.includes('\u0000')) continue;
      if (mode === 'files_with_matches') {
        if (re.test(texte)) sortie.push(f.plein);
      } else {
        let n = 0;
        texte.split(/\r?\n/).forEach((l, i) => {
          if (re.test(l)) {
            n++;
            if (mode === 'content') sortie.push(`${f.plein}:${i + 1}:${l.slice(0, 500)}`);
          }
        });
        if (mode === 'count' && n) sortie.push(`${f.plein}:${n}`);
      }
      if (sortie.length >= limite) break;
    }
    return { contenu: sortie.length ? sortie.slice(0, limite).join('\n') : 'Aucun résultat.' };
  },
};
