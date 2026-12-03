import { Capacitor } from '@capacitor/core';

/**
 * Notifications de l'app native (Android, iPhone) : la page web du téléphone n'a pas l'API Notification, Six passe
 * par le module officiel @capacitor/local-notifications (léger : aucun média, quelques dizaines de Ko compilés).
 * Rien ne part sur Internet : la notification est créée sur le téléphone lui-même.
 */
export function notificationsNatives(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications');
}

async function module() {
  return (await import('@capacitor/local-notifications')).LocalNotifications;
}

export async function etatNotificationsNatives(): Promise<'oui' | 'non' | 'inconnu'> {
  try {
    const p = await (await module()).checkPermissions();
    return p.display === 'granted' ? 'oui' : p.display === 'denied' ? 'non' : 'inconnu';
  } catch {
    return 'inconnu';
  }
}

export async function demanderNotificationsNatives(): Promise<boolean> {
  try {
    return (await (await module()).requestPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

let suivant = 1;
export async function notifierNatif(titre: string, texte: string): Promise<void> {
  try {
    await (
      await module()
    ).schedule({
      notifications: [{ id: (Date.now() % 1_000_000_000) + suivant++, title: titre, body: texte }],
    });
  } catch {
    /* notifications refusées par le téléphone */
  }
}
