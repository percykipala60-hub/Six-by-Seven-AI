/**
 * SDK d'agent de Six.
 *
 * Même interface que le SDK d'agent de Claude, pour passer de l'un à l'autre sans rien changer d'autre :
 *   const q = query({ prompt, options });  for await (const m of q) { … }
 *   tool(nom, description, schéma zod, gestionnaire) et createSdkMcpServer({ name, tools })
 * Les messages ont la même forme (system/init, assistant, user, result).
 *
 * Écrit de zéro par Six : aucun code d'Anthropic n'est repris. Le cerveau est au choix (options.fournisseur) :
 *   - « anthropic » : API Messages d'Anthropic, ou toute adresse compatible (notre relais, DeepSeek, Kimi, GLM…) ;
 *   - « openai » : API Chat Completions et toute adresse compatible (OpenRouter, Ollama en local, Qwen, GPT…).
 * Le corps (outils) est le même pour tous les cerveaux.
 */
export { query } from './query.js';
export { tool, createSdkMcpServer } from './outils-perso.js';
export { OUTILS_DISPONIBLES } from './outils/index.js';
export { FOURNISSEURS, choisirFournisseur } from './fournisseurs/index.js';
