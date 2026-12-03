import { appelant, premiumEnVeille } from './premium';
import { connecteursInclus } from './forfaits';

export const MESSAGE_CONNECTEURS =
  'Les connecteurs (Gmail, Agenda, Drive, GitHub, Notion, Slack, Canva) sont inclus dans Plus et Ultra. Réglages → Forfait.';

/**
 * Les connecteurs sont réservés à Plus et Ultra. Renvoie le message de refus, ou null si la demande peut passer.
 * Paiement pas encore ouvert : tout le monde y a accès. Se déconnecter reste toujours possible.
 */
export async function refusConnecteurs(req: Request): Promise<string | null> {
  if (premiumEnVeille()) return null;
  const a = await appelant(req);
  return connecteursInclus(a.forfait) ? null : MESSAGE_CONNECTEURS;
}
