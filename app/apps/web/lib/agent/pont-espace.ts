/**
 * Espace de travail sur l'ordinateur de la personne quand Six tourne en ligne : le serveur ne voit pas le disque,
 * c'est l'app de bureau qui lit et écrit (six-espace://, apps/bureau/fichiers.cjs). L'agent travaille dans un
 * dossier temporaire du serveur : un fichier lu y est d'abord rapatrié de l'ordinateur, et ce que Six crée ou
 * modifie repart aussitôt vers l'ordinateur. Chaque échange passe par la page (pont-ordinateur.ts, type « espace »).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FichierEspace } from '@/lib/espace-travail';
import { cheminSur } from '@/lib/espace-travail';
import { demanderAuClient } from './pont-ordinateur';

export type PontEspace = {
  lister: () => Promise<FichierEspace[]>;
  /** Rapatrie un fichier de l'ordinateur dans le dossier temporaire. Vrai s'il existe. */
  tirer: (chemin: string) => Promise<boolean>;
  /** Renvoie vers l'ordinateur des fichiers créés ou modifiés dans le dossier temporaire. */
  pousser: (chemins: string[]) => Promise<void>;
};

export function creerPontEspace(
  compte: string,
  envoyer: Parameters<typeof demanderAuClient>[1],
  temporaire: string,
  annulation?: AbortSignal,
): PontEspace {
  const demander = (args: Record<string, unknown>) =>
    demanderAuClient(compte, envoyer, args, annulation, 'espace');
  return {
    async lister() {
      try {
        const l = JSON.parse(await demander({ action: 'lister' })) as unknown;
        return Array.isArray(l) ? (l as FichierEspace[]) : [];
      } catch {
        return [];
      }
    },
    async tirer(chemin) {
      const cible = cheminSur(temporaire, chemin);
      if (!cible) return false;
      const r = await demander({ action: 'lire', chemin });
      if (!r.startsWith('base64:')) return false;
      await fs.mkdir(path.dirname(cible), { recursive: true });
      await fs.writeFile(cible, Buffer.from(r.slice(7), 'base64'));
      return true;
    },
    async pousser(chemins) {
      for (const chemin of chemins) {
        const source = cheminSur(temporaire, chemin);
        if (!source) continue;
        const octets = await fs.readFile(source).catch(() => null);
        if (!octets) continue;
        await demander({ action: 'ecrire', chemin, base64: octets.toString('base64') });
      }
    },
  };
}
