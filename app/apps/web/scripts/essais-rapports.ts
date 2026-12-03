import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { versWord, versPdf } from '../lib/agent/documents';

// Lancer avec tsx depuis app/apps/web. Ce serveur privé est indépendant du site déployé.
const port = 18765;
const ia = path.resolve('../../../ia');
const resultats = path.join(ia, 'espace-sixtouch/resultats');
const essais = path.join(resultats, 'essais-locaux');
const origines = new Set(['localhost', '127.0.0.1'].map((h) => 'http://' + h + ':' + port));
const archives = [
  ['six-perso-v5-rapport-2', 'citations-2026-11-29-0114.json'],
  ['six-perso-v5-rapport-3', 'citations-2026-11-29-0203.json'],
];
const types: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pdf': 'application/pdf',
  '.md': 'text/plain; charset=utf-8',
};

async function modeles() {
  const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw Error('Ollama ne répond pas.');
  const data = await r.json();
  return (data.models as { name: string }[])
    .map((m) => m.name.replace(/:latest$/, ''))
    .filter((n) => /^six-perso(?:-v\d+)?(?:-rapport(?:-\d+)?)?$/.test(n));
}

async function fichiers() {
  await fs.mkdir(essais, { recursive: true });
  const liste: string[] = [];
  for (const entree of await fs.readdir(essais, { withFileTypes: true })) {
    if (!entree.isDirectory() || !/^\d{4}-[\w-]+$/.test(entree.name)) continue;
    for (const ext of Object.keys(types)) liste.push(entree.name + '/rapport' + ext);
  }
  liste.sort().reverse();
  for (const entree of await fs.readdir(resultats, { withFileTypes: true })) {
    if (entree.isFile() && types[path.extname(entree.name)]) liste.push(entree.name);
  }
  return liste;
}

async function demande(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 64000) throw Error('Consigne trop longue.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function generer(modele: string, consigne: string) {
  if (!(await modeles()).includes(modele)) throw Error('Ce modèle est indisponible dans Ollama.');
  const r = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(600000),
    body: JSON.stringify({
      model: modele,
      stream: false,
      think: false,
      options: { seed: 7, num_predict: 4096 },
      messages: [
        {
          role: 'user',
          content:
            consigne +
            '\n\nRédige le rapport directement en Markdown, avec un titre. Indique les informations manquantes et cite uniquement les sources fournies.',
        },
      ],
    }),
  });
  if (!r.ok) throw Error('Ollama a refusé la génération.');
  const data = await r.json();
  const contenu = data.message?.content?.trim();
  if (!contenu) throw Error('Le modèle a rendu une réponse vide.');
  const id =
    new Date().toISOString().replace(/[:.]/g, '-') + '-' + modele + '-' + randomUUID().slice(0, 8);
  const options = { nomFichier: 'rapport.md' };
  const word = versWord(contenu, options);
  const pdf = await versPdf(contenu, options);
  await fs.mkdir(essais, { recursive: true });
  const temp = await fs.mkdtemp(path.join(essais, '.en-cours-'));
  try {
    await fs.writeFile(path.join(temp, 'rapport.md'), contenu);
    await fs.writeFile(path.join(temp, 'rapport.docx'), word);
    await fs.writeFile(path.join(temp, 'rapport.pdf'), pdf);
    await fs.writeFile(
      path.join(temp, 'demande.json'),
      JSON.stringify({ modele, consigne, fin: data.done_reason }),
    );
    await fs.rename(temp, path.join(essais, id));
  } catch (e) {
    await fs.rm(temp, { recursive: true, force: true });
    throw e;
  }
  return { id, tronque: data.done_reason === 'length' };
}

createServer(async (req, res) => {
  const origine = 'http://' + req.headers.host;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  if (!origines.has(origine) || (req.headers.origin && req.headers.origin !== origine)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const url = new URL(req.url || '/', origine);
    if (req.method === 'GET' && url.pathname === '/') {
      const page = await fs.readFile(path.resolve('scripts/essais-rapports.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/fichier') {
      const nom = url.searchParams.get('nom') || '';
      if (!(await fichiers()).includes(nom)) {
        res.writeHead(404).end();
        return;
      }
      const contenu = await fs.readFile(path.join(nom.includes('/') ? essais : resultats, nom));
      res.writeHead(200, { 'Content-Type': types[path.extname(nom)] }).end(contenu);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/bibliotheque') {
      const historique = await Promise.all(
        archives.map(async ([modele, nom]) => {
          const bilan = JSON.parse(await fs.readFile(path.join(ia, 'evaluations', nom), 'utf8'));
          return { modele, exemples: bilan[modele].detail };
        }),
      );
      const disponibles = await modeles().catch(() => []);
      res.end(JSON.stringify({ disponibles, historique, fichiers: await fichiers() }));
      return;
    }
    if (
      req.method === 'POST' &&
      url.pathname === '/generer' &&
      req.headers.origin === origine &&
      req.headers['content-type']?.startsWith('application/json')
    ) {
      const { modele, consigne } = await demande(req);
      if (
        typeof modele !== 'string' ||
        typeof consigne !== 'string' ||
        !consigne.trim() ||
        consigne.length > 12000
      ) {
        res
          .writeHead(400)
          .end(JSON.stringify({ erreur: 'Saisis une consigne de 1 à 12 000 caractères.' }));
        return;
      }
      res.end(JSON.stringify(await generer(modele, consigne.trim())));
      return;
    }
    res.writeHead(404).end();
  } catch (e) {
    console.error(e);
    res.writeHead(500, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        erreur: 'Échec de la demande. Vérifie la disponibilité du modèle et réessaie.',
      }),
    );
  }
}).listen(port, '127.0.0.1');
