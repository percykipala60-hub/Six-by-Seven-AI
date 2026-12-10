// Paquet de mise à jour « code seul » de l'app de bureau (voir mise-a-jour.cjs) : à partir d'une construction
// (dist/win-unpacked), réunit resources/app.asar et resources/app.asar.unpacked dans dist/code/six-code-<version>.zip
// et écrit dist/code/derniere.json (version, fichier, empreinte sha512, taille, socle).
// Le socle (versions d'Electron et du SDK de Claude) dit ce que le code suppose déjà installé : Six installé ne prend
// ce paquet que si son socle est le même ; sinon il lui faut l'installateur complet. Ni Electron ni le programme du
// SDK (resources/claude) ne sont dans le paquet.
// Utilisé par .github/workflows/bureau-code.yml (publication sur GitHub) et par construire-exe.mjs (copie locale).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const bureau = import.meta.dirname;
const paquet = JSON.parse(readFileSync(path.join(bureau, 'package.json'), 'utf8'));
const ressources = path.join(bureau, 'dist', 'win-unpacked', 'resources');
const asar = path.join(ressources, 'app.asar');
const deplie = path.join(ressources, 'app.asar.unpacked');
if (!existsSync(asar)) throw new Error(`Construction introuvable : ${asar}`);

const electron = paquet.devDependencies?.electron;
const sdk = paquet.dependencies?.['@anthropic-ai/claude-agent-sdk'];
if (!/^\d+\.\d+\.\d+$/.test(electron ?? '') || !/^\d+\.\d+\.\d+$/.test(sdk ?? ''))
  throw new Error('Versions d’Electron et du SDK à fixer exactement dans package.json (socle).');

const sortie = path.join(bureau, 'dist', 'code');
rmSync(sortie, { recursive: true, force: true });
mkdirSync(sortie, { recursive: true });
const fichier = `six-code-${paquet.version}.zip`;
const archive = path.join(sortie, fichier);

// Archive ZIP de Windows (Expand-Archive la relit chez la personne) ; chemins passés à part, jamais dans la commande.
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '$ErrorActionPreference = "Stop"; $l = @($env:SIX_ASAR); if (Test-Path -LiteralPath $env:SIX_DEPLIE) { $l += $env:SIX_DEPLIE }; Compress-Archive -LiteralPath $l -DestinationPath $env:SIX_ZIP -CompressionLevel Optimal',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, SIX_ASAR: asar, SIX_DEPLIE: deplie, SIX_ZIP: archive },
  },
);

// Garde-fou : le code de Six pèse quelques Mo. Au-delà, quelque chose de lourd s'est glissé (le programme du SDK,
// Electron…) : rien n'est publié.
const TAILLE_MAX = 30 * 1024 * 1024;
if (statSync(archive).size > TAILLE_MAX)
  throw new Error(
    `Paquet de code trop lourd (${(statSync(archive).size / 1048576).toFixed(0)} Mo) : le SDK ou Electron s'y est glissé.`,
  );
const contenu = readFileSync(archive);
const manifeste = {
  version: paquet.version,
  fichier,
  sha512: createHash('sha512').update(contenu).digest('base64'),
  taille: statSync(archive).size,
  socle: { electron, sdk },
  cree: new Date().toISOString(),
};
writeFileSync(path.join(sortie, 'derniere.json'), `${JSON.stringify(manifeste, null, 2)}\n`);
console.info(
  `Code de Six ${paquet.version} : dist/code/${fichier} (${(manifeste.taille / 1048576).toFixed(1)} Mo)`,
);
