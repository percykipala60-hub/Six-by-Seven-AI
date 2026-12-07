'use client';

/**
 * Instructions liées au compte (Réglages → Votre Six) : celles de Six et celles de Cosinus pour tous les projets,
 * gardées sur le serveur de Six avec les projets, donc les mêmes sur l'ordinateur, le téléphone et le web.
 * Le serveur les lit lui-même avant chaque demande (app/api/chat/route.ts) : l'app n'a pas à les envoyer.
 */
import { entetesCompte } from './premium-client';
import { INSTRUCTIONS_VIDES, type Instructions } from './travail';

/** Instructions du compte ; null hors connexion ou si le serveur ne les garde pas. */
export async function lireInstructionsCompte(): Promise<Instructions | null> {
  const entetes = await entetesCompte();
  if (!entetes.authorization) return null;
  try {
    const r = await fetch('/api/travail?instructions=1', { headers: entetes, cache: 'no-store' });
    if (!r.ok) return null;
    const d = (await r.json()) as Partial<Instructions>;
    return {
      six: typeof d.six === 'string' ? d.six : INSTRUCTIONS_VIDES.six,
      cosinus: typeof d.cosinus === 'string' ? d.cosinus : INSTRUCTIONS_VIDES.cosinus,
    };
  } catch {
    return null;
  }
}

/** Remplace les instructions du compte ; lève une erreur lisible en cas d'échec. */
export async function ecrireInstructionsCompte(i: Instructions): Promise<void> {
  const entetes = await entetesCompte();
  if (!entetes.authorization) throw new Error('Connectez-vous pour enregistrer sur votre compte.');
  const r = await fetch('/api/travail', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...entetes },
    body: JSON.stringify({
      action: 'instructions',
      donnees: { six: i.six.trim(), cosinus: i.cosinus.trim() },
    }),
  });
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(d.error || 'Enregistrement impossible. Réessayez.');
  }
}
