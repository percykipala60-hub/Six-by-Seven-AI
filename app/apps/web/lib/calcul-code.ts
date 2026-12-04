/**
 * Spécialiste des calculs (plan du 29/11) : il ne calcule pas « de tête » (aucun petit modèle n'y est fiable,
 * examen dur : 6,7/10 au mieux). Il écrit un court programme Python, que Six exécute, puis la réponse s'appuie
 * sur le résultat exact. Seulement en local (IA_LOCALE_MODELE_CALCUL), avec Python installé (IA_LOCALE_PYTHON,
 * « python » par défaut).
 *
 * Sécurité du programme écrit par le modèle : vérifié avant exécution (seuls les modules de calcul sont permis ;
 * pas de fichiers, de réseau, d'exec/eval, ni d'attributs « _… ») puis exécuté isolé (python -I, sans
 * variables d'environnement, dossier temporaire vide, 10 s au plus, sortie limitée).
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

type Env = (n: string) => string | undefined;

const GARDIEN = String.raw`
import ast, sys, io, contextlib
PERMIS = {"math", "cmath", "fractions", "decimal", "statistics", "itertools", "functools", "datetime", "json"}
INTERDITS = {"open", "exec", "eval", "compile", "__import__", "input", "globals", "locals", "vars", "getattr",
             "setattr", "delattr", "breakpoint", "help", "exit", "quit", "memoryview", "type", "object"}
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
source = sys.stdin.buffer.read().decode("utf-8", "replace")
arbre = ast.parse(source)
for n in ast.walk(arbre):
    if isinstance(n, ast.Import):
        if any(a.name.split(".")[0] not in PERMIS for a in n.names): raise SystemExit("module refuse")
    elif isinstance(n, ast.ImportFrom):
        if (n.module or "").split(".")[0] not in PERMIS: raise SystemExit("module refuse")
    elif isinstance(n, ast.Name) and n.id in INTERDITS: raise SystemExit("fonction refusee")
    elif isinstance(n, ast.Attribute) and n.attr.startswith("_"): raise SystemExit("attribut refuse")
import builtins
surs = {k: getattr(builtins, k) for k in dir(builtins) if not k.startswith("_") and k not in INTERDITS}
def importer(nom, *a, **k):
    if nom.split(".")[0] not in PERMIS: raise ImportError(nom)
    return __import__(nom, *a, **k)
surs["__import__"] = importer
exec(compile(arbre, "<calcul>", "exec"), {"__builtins__": surs, "__name__": "__main__"})
`;

/** Exécute le programme (vérifié) ; renvoie sa sortie, ou null en cas de refus, d'erreur ou de délai dépassé. */
export async function executerPython(code: string, env: Env): Promise<string | null> {
  const r = await executerPythonDetaille(code, env);
  return r.ok ? r.sortie.slice(0, 2000) : null;
}

export type SortiePython = { ok: boolean; sortie: string; erreur: string };

/**
 * Même exécution isolée, avec l'erreur de Python (pour que l'auteur du programme la corrige) et des limites
 * réglables : les programmes de pièces SolidWorks impriment un JSON de plusieurs dizaines de Ko.
 */
export async function executerPythonDetaille(
  code: string,
  env: Env,
  { delaiMs = 10_000, sortieMax = 4000 }: { delaiMs?: number; sortieMax?: number } = {},
): Promise<SortiePython> {
  const dossier = await mkdtemp(path.join(tmpdir(), 'six-calcul-'));
  try {
    return await new Promise<SortiePython>((resolve) => {
      const p: ChildProcessWithoutNullStreams = spawn(
        env('IA_LOCALE_PYTHON') || (process.platform === 'win32' ? 'python' : 'python3'),
        ['-I', '-c', GARDIEN],
        {
          stdio: 'pipe',
          cwd: dossier,
          // Seulement de quoi trouver et démarrer Python : aucune clé ni variable de l'app.
          env: {
            PATH: process.env.PATH ?? '',
            SYSTEMROOT: process.env.SYSTEMROOT ?? '',
          } as unknown as NodeJS.ProcessEnv,
          windowsHide: true,
        },
      );
      let sortie = '';
      let erreur = '';
      let trop = false;
      const minuterie = setTimeout(() => {
        p.kill();
        resolve({ ok: false, sortie: '', erreur: `délai dépassé (${delaiMs / 1000} s)` });
      }, delaiMs);
      p.stdout.on('data', (d: Buffer) => {
        sortie += d.toString();
        if (sortie.length > sortieMax) {
          trop = true;
          p.kill();
        }
      });
      p.stderr.on('data', (d: Buffer) => {
        if (erreur.length < 4000) erreur += d.toString();
      });
      p.on('error', (e) => {
        clearTimeout(minuterie);
        resolve({ ok: false, sortie: '', erreur: `Python introuvable (${e.message})` });
      });
      p.on('close', (statut: number | null) => {
        clearTimeout(minuterie);
        if (trop)
          resolve({
            ok: false,
            sortie: '',
            erreur: `sortie trop longue (${sortieMax} caractères au plus)`,
          });
        else
          resolve({
            ok: statut === 0 && Boolean(sortie.trim()),
            sortie: sortie.trim(),
            erreur:
              erreur.trim().split(/\r?\n/).slice(-6).join('\n') ||
              (sortie.trim() ? '' : 'aucune sortie'),
          });
      });
      p.stdin.end(code);
    });
  } finally {
    await rm(dossier, { recursive: true, force: true }).catch(() => {});
  }
}

/** Le programme Python de la réponse du modèle (bloc ``` ou texte brut). */
export function extraireCode(texte: string): string {
  const bloc = /```(?:python|py)?\s*\n([\s\S]*?)```/i.exec(texte);
  return (bloc ? bloc[1] : texte).trim();
}

/**
 * Fait écrire puis exécuter le calcul de la question. Renvoie { code, resultat } ou null (pas de modèle de calcul,
 * Python absent, programme refusé ou faux).
 */
export async function calculerParCode(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<{ code: string; resultat: string } | null> {
  const modele = env('IA_LOCALE_MODELE_CALCUL');
  if (!modele || env('IA_LOCALE_CALCUL_CODE') === '0') return null;
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const r = await appeler(`${base}/api/chat`, {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: modele,
        stream: false,
        think: false,
        keep_alive: env('IA_LOCALE_GARDER') || '30m',
        options: { num_predict: 700, temperature: 0 },
        messages: [
          {
            role: 'system',
            content:
              'Tu es le spécialiste des calculs de Six. Écris seulement un programme Python 3 court qui calcule la ' +
              'réponse à la demande et l’affiche avec print (avec son unité si utile). Modules permis : math, ' +
              'fractions, decimal, statistics, itertools, functools, datetime. Aucun texte hors du code.',
          },
          { role: 'user', content: question.slice(0, 3000) },
        ],
      }),
    });
    if (!r.ok) return null;
    const texte = ((await r.json()) as { message?: { content?: string } }).message?.content ?? '';
    const code = extraireCode(texte);
    if (!code || code.length > 6000) return null;
    const resultat = await executerPython(code, env);
    return resultat ? { code, resultat } : null;
  } catch {
    return null;
  }
}

/** Ce que la réponse doit utiliser : le résultat exact, calculé par la machine. */
export function consigneCalcul(c: { code: string; resultat: string }): string {
  return (
    'Résultat exact calculé par Python (fiable, à utiliser tel quel) :\n' +
    c.resultat +
    '\n\nCalcul effectué :\n```python\n' +
    c.code +
    '\n```\nDonne ce résultat à la personne et explique brièvement la démarche. Ne refais pas le calcul de tête.'
  );
}
