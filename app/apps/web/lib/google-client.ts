import { entetesCompte } from './premium-client';

/**
 * Relier Google (Gmail, Docs, Slides) au compte Six.
 * - Navigateur et app de bureau : la page de Google remplace Six puis revient (cookie du même navigateur).
 * - App iPhone / Android : fenêtre de connexion du système (plugin SixAuth, comme la connexion à Six), qui revient
 *   par six://auth avec un ticket ; l'app l'échange ensuite avec son compte. Rien à faire de plus pour la personne.
 * Renvoie '' quand la page part chez Google (web), 'ok' quand c'est relié (app), sinon le message d'erreur.
 */
export const AIDE_CASES =
  'Sur l’écran de Google, cochez « Tout sélectionner » (au moins « Envoyer des e-mails »), puis Continuer.';

type Plugin = { ouvrir(o: { url: string }): Promise<{ url: string }> };

async function pluginNatif(): Promise<Plugin | 'ancienne-app' | null> {
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return null;
    if (!Capacitor.isPluginAvailable('SixAuth')) return 'ancienne-app';
    const p = registerPlugin<Plugin>('SixAuth');
    // Jamais le Proxy du plugin lui-même dans une promesse (il répond aussi à « then »).
    return { ouvrir: (o) => p.ouvrir(o) };
  } catch {
    return null;
  }
}

async function poster(corps: object): Promise<Record<string, unknown>> {
  const r = await fetch('/api/gmail', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
    body: JSON.stringify(corps),
  });
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw Error(typeof d.error === 'string' ? d.error : 'Connexion Google indisponible.');
  return d;
}

export async function relierGoogle(retour: string): Promise<string> {
  try {
    const natif = await pluginNatif();
    if (natif === 'ancienne-app')
      return 'Mettez à jour l’app Six (App Store) pour relier votre compte Google.';
    const d = await poster({ retour, natif: Boolean(natif) });
    const adresse = typeof d.adresse === 'string' ? d.adresse : '';
    if (!adresse.startsWith('https://accounts.google.com/'))
      return 'Connexion Google indisponible.';
    if (!natif) {
      window.location.assign(adresse);
      return '';
    }
    const { url } = await natif.ouvrir({ url: adresse });
    if (!url) return 'Connexion Google annulée.';
    const q = new URL(url).searchParams;
    if (q.get('google') === 'manque') return AIDE_CASES;
    const ticket = q.get('ticket');
    if (q.get('google') !== 'ok' || !ticket) return 'L’autorisation Google a échoué. Réessayez.';
    const fin = await poster({ ticket });
    if (fin.manque) return AIDE_CASES;
    return fin.relie ? 'ok' : 'L’autorisation Google a échoué. Réessayez.';
  } catch (e) {
    return e instanceof Error ? e.message : 'Le serveur de Six est inaccessible.';
  }
}

/** Message à montrer au retour sur la page (web) : ?google=… ou ?gmail=… */
export function messageRetourGoogle(valeur: string | null): string {
  if (valeur === 'manque') return AIDE_CASES;
  if (valeur === 'echec') return 'L’autorisation Google a échoué ou a été annulée. ' + AIDE_CASES;
  return '';
}
