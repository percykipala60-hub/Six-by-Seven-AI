// Interface de Six embarquée dans Six pour Windows : export statique de apps/web (pages, JS, CSS, images).
// - Restent sur le serveur, mis de côté le temps de la construction puis remis en place quoi qu'il arrive : l'API
//   (app/api), les fichiers .well-known (liens des apps téléphone), le proxy Android et les pages à identifiant
//   (/partage/[id], /remote/[id]).
// - L'entrée (app/page.tsx, redirection faite par le serveur) est remplacée par sa version dans la fenêtre
//   (scripts/interface-bureau/page-accueil.tsx).
// - Résultat : out-interface/ (copié ensuite dans le .exe par windows/Six.Windows/Six.Windows.csproj).
// Utilisation : node scripts/interface-bureau.mjs
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const web = path.resolve(import.meta.dirname, '..');
const binaireNext = createRequire(import.meta.url).resolve('next/dist/bin/next');
const cote = path.join(web, '.interface-de-cote');
const aCote = [
  'app/api',
  'app/.well-known',
  'proxy.ts',
  'app/partage/[id]',
  'app/remote/[id]',
  'app/page.tsx',
];
const remplacements = [['scripts/interface-bureau/page-accueil.tsx', 'app/page.tsx']];

rmSync(cote, { recursive: true, force: true });
mkdirSync(cote, { recursive: true });
const deplaces = [];
const poses = [];
try {
  aCote.forEach((rel, i) => {
    const source = path.join(web, rel);
    if (!existsSync(source)) return;
    const cible = path.join(cote, String(i));
    renameSync(source, cible);
    deplaces.push([cible, source]);
  });
  for (const [de, vers] of remplacements) {
    copyFileSync(path.join(web, de), path.join(web, vers));
    poses.push(path.join(web, vers));
  }
  execFileSync(process.execPath, [binaireNext, 'build'], {
    cwd: web,
    stdio: 'inherit',
    env: {
      ...process.env,
      NEXT_OUTPUT: 'export',
      NEXT_TELEMETRY_DISABLED: '1',
      SIX_SANS_VERIF_TYPES: '1',
    },
  });
} finally {
  for (const f of poses) rmSync(f, { force: true });
  for (const [cible, source] of deplaces.reverse()) renameSync(cible, source);
  rmSync(cote, { recursive: true, force: true });
}

const sortie = path.join(web, 'out-interface');
rmSync(sortie, { recursive: true, force: true });
// Avec distDir (next.config.ts), l'export est écrit dans .next-interface.
cpSync(path.join(web, '.next-interface'), sortie, { recursive: true });
rmSync(path.join(web, '.next-interface'), { recursive: true, force: true });
// Version de l'interface : comparée à /api/version par l'app pour savoir si elle est à jour.
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: web }).toString().trim();
writeFileSync(path.join(sortie, 'version-interface.json'), JSON.stringify({ commit }));
console.log(`Interface embarquée prête : ${sortie} (${commit.slice(0, 7)})`);
