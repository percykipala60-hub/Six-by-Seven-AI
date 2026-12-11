/**
 * Coût estimé d'un appel (dollars), pour le plafond par tâche (maxBudgetUsd). Prix par million de jetons, à régler
 * par options.prix = { entree, sortie } ; sans prix connu, rien n'est compté (le serveur de Six compte de toute façon
 * la vraie consommation). Les prix ci-dessous sont des ordres de grandeur, à tenir à jour.
 */
const TABLE = [
  [/haiku/i, 1, 5],
  [/sonnet/i, 3, 15],
  [/opus/i, 15, 75],
  [/gpt-4\.1-mini|gpt-4o-mini/i, 0.4, 1.6],
  [/gpt-4\.1|gpt-4o/i, 2, 8],
  [/deepseek/i, 0.3, 1.2],
];

export function coutEstime(modele, usage, prix) {
  const p =
    prix && Number(prix.entree) >= 0 ? [Number(prix.entree), Number(prix.sortie) || 0] : null;
  const t = p ?? TABLE.find(([re]) => re.test(String(modele)))?.slice(1);
  if (!t || !usage) return 0;
  const entree =
    (Number(usage.input_tokens) || 0) +
    (Number(usage.cache_creation_input_tokens) || 0) * 1.25 +
    (Number(usage.cache_read_input_tokens) || 0) * 0.1;
  return (entree * t[0] + (Number(usage.output_tokens) || 0) * t[1]) / 1e6;
}
