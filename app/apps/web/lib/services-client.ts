import { entetesCompte } from './premium-client';
import { SERVICES, type ServiceOAuth } from './services-liste';

/**
 * Relier un service (Canva, Slack, Notion, GitHub) au compte Six, comme Google :
 * - navigateur et app de bureau : la page du service remplace Six puis revient ;
 * - app iPhone / Android : fenêtre de connexion du système (plugin SixAuth), retour par six://auth avec un ticket.
 * Renvoie '' quand la page part chez le service (web), 'ok' quand c'est relié (app), sinon le message d'erreur.
 */
type Plugin = { ouvrir(o: { url: string }): Promise<{ url: string }> };

async function pluginNatif(): Promise<Plugin | 'ancienne-app' | null> {
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return null;
    if (!Capacitor.isPluginAvailable('SixAuth')) return 'ancienne-app';
    const p = registerPlugin<Plugin>('SixAuth');
    return { ouvrir: (o) => p.ouvrir(o) };
  } catch {
    return null;
  }
}

export async function appelService(
  service: ServiceOAuth,
  method = 'GET',
  corps?: object,
): Promise<Record<string, unknown> & { error?: string; status?: number }> {
  try {
    const r = await fetch('/api/oauth/' + service, {
      method,
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      cache: 'no-store',
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return r.ok
      ? d
      : {
          error: typeof d.error === 'string' ? d.error : 'Connexion indisponible.',
          status: r.status,
        };
  } catch {
    return { error: 'Le serveur de Six est inaccessible.' };
  }
}

export async function relierService(service: ServiceOAuth, retour: string): Promise<string> {
  const nom = SERVICES[service].nom;
  try {
    const natif = await pluginNatif();
    if (natif === 'ancienne-app') return `Mettez à jour l’app Six pour relier ${nom}.`;
    const d = await appelService(service, 'POST', { retour, natif: Boolean(natif) });
    if (d.error) return d.error;
    const adresse = typeof d.adresse === 'string' ? d.adresse : '';
    if (!adresse.startsWith('https://')) return `Connexion à ${nom} indisponible.`;
    if (!natif) {
      window.location.assign(adresse);
      return '';
    }
    const { url } = await natif.ouvrir({ url: adresse });
    if (!url) return `Connexion à ${nom} annulée.`;
    const q = new URL(url).searchParams;
    const ticket = q.get('ticket');
    if (q.get('resultat') !== 'ok' || !ticket) return `L’autorisation ${nom} a échoué. Réessayez.`;
    const fin = await appelService(service, 'POST', { ticket });
    return fin.relie ? 'ok' : (fin.error ?? `L’autorisation ${nom} a échoué. Réessayez.`);
  } catch (e) {
    return e instanceof Error ? e.message : 'Le serveur de Six est inaccessible.';
  }
}

/** Message au retour sur la page (web) : ?canva=echec… */
export function messageRetourService(service: ServiceOAuth, valeur: string | null): string {
  return valeur === 'echec'
    ? `L’autorisation ${SERVICES[service].nom} a échoué ou a été annulée. Réessayez.`
    : '';
}

export async function actionService(
  corps: { service: ServiceOAuth } & Record<string, unknown>,
): Promise<{ lien?: string; nom?: string; relier?: boolean; error?: string }> {
  try {
    const r = await fetch('/api/services', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify(corps),
    });
    const d = (await r.json().catch(() => ({}))) as {
      lien?: string;
      nom?: string;
      relier?: boolean;
      error?: string;
    };
    if (r.status === 409 && d.relier) return { relier: true };
    return r.ok ? d : { error: d.error ?? 'Le service ne répond pas.' };
  } catch {
    return { error: 'Le serveur de Six est inaccessible.' };
  }
}
