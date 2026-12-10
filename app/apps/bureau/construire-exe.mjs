// Construit le .exe de Six pour Windows à partir de CE code (le même que `electron .`), sur cet ordinateur.
// - Rien n'est publié : l'installateur sort dans dist/ (Six-Setup-<version>.exe), hors de Git.
// - Le SDK de Claude (moteur d'agent local) et les scripts PowerShell sont emportés hors de l'archive de l'app,
//   pour pouvoir être lancés.
// - La dictée locale reste celle du dossier du projet (.local-tools) : son chemin est noté pour le .exe.
// - Le paquet de mise à jour « code seul » est aussi préparé dans dist/code (paquet-code.mjs).
// - Chaque construction est une nouvelle version (0.1.1 → 0.1.2…) : le numéro de package.json monte, et latest.yml
//   (version, fichier, empreinte) est écrit à côté de l'installateur. Six installé le lit pour proposer la mise à
//   jour (mise-a-jour.cjs) ; seul le dernier installateur est gardé dans dist/.
// Utilisation : pnpm --filter @six/bureau exe
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const bureau = import.meta.dirname;
const racine = path.resolve(bureau, '../../..');
const construction = path.join(bureau, '.construction');
mkdirSync(construction, { recursive: true });
writeFileSync(path.join(construction, 'racine-projet.json'), JSON.stringify({ racine }));

// Programme du SDK de Claude pour Windows (paquet @anthropic-ai/claude-agent-sdk-win32-x64, rangé par pnpm hors de
// node_modules/@anthropic-ai/claude-agent-sdk) : copié pour être emporté dans resources/claude.
// Le lien node_modules/@anthropic-ai/claude-agent-sdk mène au dossier de pnpm, où le paquet de la plateforme est à
// côté (…/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64).
const sdk = realpathSync(path.join(bureau, 'node_modules', '@anthropic-ai', 'claude-agent-sdk'));
const plateforme = path.join(path.dirname(sdk), 'claude-agent-sdk-win32-x64');
if (!existsSync(path.join(plateforme, 'claude.exe')))
  throw new Error(`Programme du SDK introuvable : ${path.join(plateforme, 'claude.exe')}`);
rmSync(path.join(construction, 'claude'), { recursive: true, force: true });
mkdirSync(path.join(construction, 'claude'), { recursive: true });
copyFileSync(path.join(plateforme, 'claude.exe'), path.join(construction, 'claude', 'claude.exe'));

// Nouvelle version : le dernier chiffre monte.
const fichierPaquet = path.join(bureau, 'package.json');
const paquet = JSON.parse(readFileSync(fichierPaquet, 'utf8'));
const [majeure, mineure, correctif] = paquet.version.split('.').map(Number);
paquet.version = `${majeure}.${mineure}.${correctif + 1}`;
writeFileSync(
  fichierPaquet,
  `${JSON.stringify(paquet, null, 2)}
`,
);
console.info(`Six ${paquet.version}`);

// Anciens installateurs retirés de dist/ (chacun pèse plus de 200 Mo) : seul le nouveau reste.
const dist = path.join(bureau, 'dist');
if (existsSync(dist))
  for (const f of readdirSync(dist))
    if (/^Six-Setup-.*\.exe(\.blockmap)?$/.test(f) || f === 'latest.yml')
      rmSync(path.join(dist, f), { force: true });

const builder = path.join(
  bureau,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder',
);
execFileSync(builder, ['--win', '--x64', '--config', 'electron-builder.config.cjs'], {
  cwd: bureau,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

// latest.yml (format d'electron-builder) : ce que Six installé lit pour savoir qu'une version plus récente existe.
const fichier = `Six-Setup-${paquet.version}.exe`;
const installateur = path.join(dist, fichier);
const sha512 = createHash('sha512').update(readFileSync(installateur)).digest('base64');
const taille = statSync(installateur).size;
writeFileSync(
  path.join(dist, 'latest.yml'),
  `version: ${paquet.version}
files:
  - url: ${fichier}
    sha512: ${sha512}
    size: ${taille}
path: ${fichier}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`,
);
console.info(`Prêt : dist/${fichier} et dist/latest.yml`);

// Paquet « code seul » (quelques Mo) : le même que GitHub publiera pour cette version (bureau-code.yml), gardé dans
// dist/code pour les essais.
execFileSync(process.execPath, [path.join(bureau, 'paquet-code.mjs')], { stdio: 'inherit' });
