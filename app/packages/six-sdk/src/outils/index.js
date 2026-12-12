/** Outils de base du SDK de Six (le « corps » commun à tous les cerveaux). */
import { Read, Write, Edit, Glob, Grep } from './fichiers.js';
import { Bash, PowerShell, TodoWrite, WebFetch, WebSearch } from './commandes.js';

export const OUTILS = [
  Read,
  Write,
  Edit,
  Glob,
  Grep,
  Bash,
  PowerShell,
  TodoWrite,
  WebFetch,
  WebSearch,
];
export const OUTILS_DISPONIBLES = OUTILS.map((o) => o.nom);

/**
 * Outils retenus pour une session : « tools » (liste blanche) moins « disallowedTools », et seulement ceux qui
 * existent sur cet ordinateur (pas de PowerShell sur Linux, pas de Bash sans Git sur Windows).
 */
export function outilsRetenus({ tools, disallowedTools } = {}) {
  const permis = Array.isArray(tools) ? new Set(tools) : null;
  const ecartes = new Set(Array.isArray(disallowedTools) ? disallowedTools : []);
  return OUTILS.filter(
    (o) =>
      (!permis || permis.has(o.nom)) && !ecartes.has(o.nom) && (!o.disponible || o.disponible()),
  );
}
