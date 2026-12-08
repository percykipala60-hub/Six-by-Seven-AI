// Construit le .exe de Six pour Windows à partir de CE code (le même que `electron .`), sur cet ordinateur.
// - Rien n'est publié : l'installateur sort dans dist/ (Six-Setup-<version>.exe), hors de Git.
// - Le SDK de Claude (moteur d'agent local) et les scripts PowerShell sont emportés hors de l'archive de l'app,
//   pour pouvoir être lancés.
// - La dictée locale reste celle du dossier du projet (.local-tools) : son chemin est noté pour le .exe.
// Utilisation : pnpm --filter @six/bureau exe
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
