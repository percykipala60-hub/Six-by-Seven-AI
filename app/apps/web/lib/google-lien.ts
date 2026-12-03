import { accesGmail, sceller } from './gmail-serveur';
import { ecrireLienGmail, lienConnecteur } from './supabase-serveur';
import { ressourcesConnecteur } from './connecteurs-serveur';

/** Enregistre (chiffré) l'autorisation Google d'un compte Six, si les accès nécessaires ont bien été cochés. */
export async function enregistrerLienGoogle(
  id: string,
  service: 'gmail' | 'drive',
  t: { refresh: string; access: string; scope: string },
): Promise<'ok' | 'manque'> {
  if (service === 'drive') {
    if (!(await ressourcesConnecteur('drive', t.access))) return 'manque';
    await lienConnecteur(id, 'drive', sceller(t.refresh, `drive:${id}`));
    return 'ok';
  }
  if (!accesGmail(t.scope)) return 'manque';
  await ecrireLienGmail(id, sceller(t.refresh, id));
  return 'ok';
}
