/**
 * Commandes de l'ordinateur : Bash et PowerShell, plus TodoWrite (liste de tâches) et WebFetch (lire une page web).
 * Une commande dure 2 minutes au plus par défaut (10 au plus), sa sortie est coupée à 30 000 caractères, et
 * l'arrêt de la tâche tue tout l'arbre de processus.
 */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const SORTIE_MAX = 30_000;
const WINDOWS = process.platform === 'win32';

function tuer(p) {
  if (!p?.pid) return;
  try {
    if (WINDOWS)
      spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    else process.kill(-p.pid, 'SIGKILL');
  } catch {
    /* déjà fini */
  }
}

let bashTrouve;
/** Bash : celui du système, ou sur Windows celui de Git (Git Bash). */
export function trouverBash() {
  if (bashTrouve !== undefined) return bashTrouve;
  bashTrouve = null;
  if (!WINDOWS) return (bashTrouve = '/bin/bash');
  const candidats = [
    process.env.SIX_BASH,
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Programs\\Git\\bin\\bash.exe`,
  ].filter(Boolean);
  for (const c of candidats) if (existsSync(c)) return (bashTrouve = c);
  try {
    const git = execFileSync('where', ['git'], { encoding: 'utf8', windowsHide: true })
      .split(/\r?\n/)[0]
      .trim();
    const b = git.replace(/\\cmd\\git\.exe$/i, '\\bin\\bash.exe');
    if (existsSync(b)) bashTrouve = b;
  } catch {
    /* pas de Git */
  }
  return bashTrouve;
}

function lancer(programme, args, e, ctx) {
  const delai = Math.min(600_000, Math.max(1000, Number(e.timeout) || 120_000));
  return new Promise((resoudre) => {
    let sortie = '';
    let coupee = false;
    const ajouter = (b) => {
      if (sortie.length < SORTIE_MAX) sortie += b.toString('utf8');
      else coupee = true;
    };
    const p = spawn(programme, args, {
      cwd: ctx.cwd,
      env: ctx.env,
      windowsHide: true,
      detached: !WINDOWS,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const minuterie = setTimeout(() => {
      ajouter(Buffer.from(`\n[Commande arrêtée après ${Math.round(delai / 1000)} s]`));
      tuer(p);
    }, delai);
    const surArret = () => tuer(p);
    ctx.signal?.addEventListener('abort', surArret, { once: true });
    p.stdout.on('data', ajouter);
    p.stderr.on('data', ajouter);
    p.on('error', (err) => {
      clearTimeout(minuterie);
      resoudre({ contenu: `Impossible de lancer la commande : ${err.message}`, erreur: true });
    });
    p.on('close', (code) => {
      clearTimeout(minuterie);
      ctx.signal?.removeEventListener('abort', surArret);
      let texte = sortie.length > SORTIE_MAX ? sortie.slice(0, SORTIE_MAX) : sortie;
      if (coupee) texte += '\n[… sortie coupée]';
      texte = texte.trimEnd() || '(aucune sortie)';
      resoudre({
        contenu: code === 0 ? texte : `${texte}\n[code de sortie ${code}]`,
        erreur: code !== 0,
      });
    });
  });
}

const SCHEMA_COMMANDE = {
  type: 'object',
  properties: {
    command: { type: 'string', description: 'La commande à lancer' },
    description: { type: 'string', description: 'Ce que fait la commande, en quelques mots' },
    timeout: { type: 'number', description: 'Délai en millisecondes (600000 au plus)' },
  },
  required: ['command'],
};

export const Bash = {
  nom: 'Bash',
  lecture: false,
  description:
    'Lance une commande Bash dans le dossier de travail (sur Windows : Git Bash). Pour les commandes propres à Windows, utilise PowerShell.',
  schema: SCHEMA_COMMANDE,
  disponible: () => Boolean(trouverBash()),
  async executer(e, ctx) {
    const bash = trouverBash();
    if (!bash)
      return {
        contenu: 'Bash est introuvable sur cet ordinateur : utilise PowerShell.',
        erreur: true,
      };
    return lancer(bash, ['-lc', String(e.command ?? '')], e, ctx);
  },
};

export const PowerShell = {
  nom: 'PowerShell',
  lecture: false,
  description:
    'Lance une commande PowerShell dans le dossier de travail (Windows). Sortie en UTF-8.',
  schema: SCHEMA_COMMANDE,
  disponible: () => WINDOWS,
  async executer(e, ctx) {
    const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $OutputEncoding=[Text.Encoding]::UTF8; ${String(e.command ?? '')}`;
    return lancer(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      e,
      ctx,
    );
  },
};

export const TodoWrite = {
  nom: 'TodoWrite',
  lecture: true,
  description:
    'Tient la liste des étapes de la tâche (à faire, en cours, faite). Envoie chaque fois la liste complète ; une seule étape « in_progress » à la fois.',
  schema: {
    type: 'object',
    properties: {
      todos: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            content: { type: 'string' },
            status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
            activeForm: { type: 'string' },
          },
          required: ['content', 'status'],
        },
      },
    },
    required: ['todos'],
  },
  async executer(e, ctx) {
    ctx.etat.todos = Array.isArray(e.todos) ? e.todos : [];
    return { contenu: 'Liste des étapes mise à jour.' };
  },
};

/** HTML → texte lisible (titres, paragraphes, liens), sans scripts ni styles. */
export function htmlVersTexte(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

export const WebFetch = {
  nom: 'WebFetch',
  lecture: true,
  description:
    'Lit une page web (adresse https) et renvoie son texte, pour répondre à la question donnée dans prompt.',
  schema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'Adresse de la page' },
      prompt: { type: 'string', description: 'Ce que tu cherches dans la page' },
    },
    required: ['url'],
  },
  async executer(e, ctx) {
    let adresse;
    try {
      adresse = new URL(String(e.url));
    } catch {
      return { contenu: 'Adresse invalide.', erreur: true };
    }
    if (adresse.protocol === 'http:') adresse.protocol = 'https:';
    if (adresse.protocol !== 'https:')
      return { contenu: 'Seules les adresses https sont lues.', erreur: true };
    try {
      const r = await fetch(adresse, {
        redirect: 'follow',
        signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(ctx.signal ? [ctx.signal] : [])]),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; SixAgent/0.1)' },
      });
      if (!r.ok) return { contenu: `La page a répondu ${r.status}.`, erreur: true };
      const type = r.headers.get('content-type') ?? '';
      const brut = await r.text();
      const texte = type.includes('html') ? htmlVersTexte(brut) : brut;
      const coupe = texte.length > 50_000 ? `${texte.slice(0, 50_000)}\n[… page coupée]` : texte;
      return {
        contenu: `${e.prompt ? `Question : ${e.prompt}\n\n` : ''}Contenu de ${adresse.href} :\n\n${coupe}`,
      };
    } catch (err) {
      return { contenu: `Page illisible : ${err.message}`, erreur: true };
    }
  },
};

/** Résultats de la page HTML de DuckDuckGo → [{ titre, adresse, extrait }]. */
export function lireResultatsDdg(html) {
  const sortie = [];
  const morceaux = String(html).split('class="result__a"').slice(1);
  for (const m of morceaux) {
    if (sortie.length >= 10) break;
    const lien = /href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(m);
    if (!lien) continue;
    let adresse = lien[1].replace(/&amp;/g, '&');
    const cible = /[?&]uddg=([^&]+)/.exec(adresse);
    if (cible) adresse = decodeURIComponent(cible[1]);
    if (adresse.startsWith('//')) adresse = `https:${adresse}`;
    if (/duckduckgo\.com\/y\.js/.test(adresse)) continue; // publicités
    const extrait = /class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/.exec(m);
    sortie.push({
      titre: htmlVersTexte(lien[2]),
      adresse,
      extrait: htmlVersTexte(extrait?.[1] ?? ''),
    });
  }
  return sortie;
}

export const WebSearch = {
  nom: 'WebSearch',
  lecture: true,
  description:
    'Cherche sur le web et renvoie les meilleurs résultats (titre, adresse, extrait). Pour lire une page en entier, utilise ensuite WebFetch.',
  schema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'La recherche' } },
    required: ['query'],
  },
  async executer(e, ctx) {
    const q = String(e.query ?? '').trim();
    if (!q) return { contenu: 'Recherche vide.', erreur: true };
    try {
      const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
        signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(ctx.signal ? [ctx.signal] : [])]),
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          'accept-language': 'fr,en;q=0.8',
        },
      });
      if (!r.ok) return { contenu: `La recherche a répondu ${r.status}.`, erreur: true };
      const res = lireResultatsDdg(await r.text());
      if (!res.length) return { contenu: `Aucun résultat pour « ${q} ».` };
      return {
        contenu: res
          .map((x, i) => `${i + 1}. ${x.titre}\n   ${x.adresse}\n   ${x.extrait}`)
          .join('\n\n'),
      };
    } catch (err) {
      return { contenu: `Recherche impossible : ${err.message}`, erreur: true };
    }
  },
};
