/**
 * Consigne de base de l'agent (écrite par Six). systemPrompt peut être :
 *   - un texte : il remplace tout ;
 *   - { type: 'preset', preset: 'six' | 'claude_code', append } : la consigne de Six, puis « append ».
 *     (« claude_code » est accepté pour rester compatible : c'est la même consigne, celle de Six.)
 */
import os from 'node:os';

const BASE = `Tu es un agent qui travaille sur l'ordinateur de la personne, avec des outils : lire, écrire et modifier des fichiers, chercher, lancer des commandes, lire des pages web, et les outils que l'application ajoute.

Façon de travailler :
- Comprends d'abord : lis les fichiers concernés avant de les modifier, cherche avant de supposer.
- Pour une tâche en plusieurs étapes, tiens la liste avec TodoWrite (une seule étape en cours à la fois) et coche au fur et à mesure.
- Chemins toujours absolus. Modifie un fichier existant avec Edit (texte exact et unique) plutôt que de le réécrire en entier.
- Commandes : préfère des commandes courtes et sûres ; n'efface ni ne formate rien sans que la personne l'ait demandé.
- Si un outil échoue, lis l'erreur, corrige et réessaie autrement ; n'invente jamais un résultat.
- Vérifie ton travail avant de dire qu'il est fini (relis le fichier, lance le test ou la commande qui le prouve).
- Réponse finale courte et claire : ce qui est fait, où se trouve le résultat, ce qui reste éventuellement.`;

export function consigneDeBase(systemPrompt, { cwd, dossiers, outils }) {
  const environnement = `Environnement :
- Dossier de travail : ${cwd}
${dossiers.length > 1 ? `- Autres dossiers permis : ${dossiers.slice(1).join(' ; ')}\n` : ''}- Système : ${os.platform() === 'win32' ? 'Windows' : os.platform()} (${os.release()})
- Date : ${new Date().toISOString().slice(0, 10)}
- Outils : ${outils.join(', ')}`;
  if (typeof systemPrompt === 'string') return systemPrompt;
  const ajout =
    systemPrompt && typeof systemPrompt === 'object' ? String(systemPrompt.append ?? '') : '';
  return `${BASE}\n\n${environnement}${ajout ? `\n\n${ajout}` : ''}`;
}
