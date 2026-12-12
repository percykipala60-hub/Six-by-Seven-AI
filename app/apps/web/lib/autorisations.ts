import { Capacitor } from '@capacitor/core';
import { estBureau } from './plateforme';
import { etatNotificationsNatives, notificationsNatives } from './notifications-natives';
import { autoriserNotifications } from './preferences';

/**
 * Autorisations de Six (micro, notifications), demandées UNE fois pour toute l'app — pas à chaque discussion
 * (03/12 : « c'est assez saoulant à chaque fois de toujours accepter pour la même chose »).
 * - Ordinateur (app de bureau) : l'accord du micro est retenu par l'app (main.cjs), les notifications sont permises.
 * - iPhone / iPad / Android (app native) : le micro passe par la dictée de l'appareil (micro + reconnaissance vocale).
 * - Navigateur : la demande du navigateur, une fois ; il s'en souvient ensuite pour le site.
 */
export type EtatAutorisation = 'inconnu' | 'oui' | 'non' | 'absent';

const CLE_DEMANDEES = 'six-autorisations';

function natif(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SpeechRecognition');
}

export async function etatNotifications(): Promise<EtatAutorisation> {
  if (notificationsNatives()) return etatNotificationsNatives();
  if (typeof Notification === 'undefined') return 'absent';
  return Notification.permission === 'granted'
    ? 'oui'
    : Notification.permission === 'denied'
      ? 'non'
      : 'inconnu';
}

export async function etatMicro(): Promise<EtatAutorisation> {
  try {
    if (natif()) {
      const { SpeechRecognition } = await import('@capgo/capacitor-speech-recognition');
      const p = await SpeechRecognition.checkPermissions();
      return p.speechRecognition === 'granted'
        ? 'oui'
        : p.speechRecognition === 'denied'
          ? 'non'
          : 'inconnu';
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'absent';
    const p = await navigator.permissions?.query({ name: 'microphone' as PermissionName });
    if (p?.state === 'granted') return 'oui';
    // App de bureau : « refusé » veut seulement dire « pas encore accordé » ; c'est Six qui demande (main.cjs).
    if (p?.state === 'denied' && !estBureau()) return 'non';
    return 'inconnu';
  } catch {
    return 'inconnu';
  }
}

/** Demande le micro tout de suite (la vraie demande de l'appareil, sans étape en plus). */
export async function demanderMicro(): Promise<EtatAutorisation> {
  try {
    if (natif()) {
      const { SpeechRecognition } = await import('@capgo/capacitor-speech-recognition');
      // iPhone : micro ET reconnaissance vocale d'Apple ; Android : micro.
      const p = await SpeechRecognition.requestPermissions();
      return p.speechRecognition === 'granted' ? 'oui' : 'non';
    }
    // App de bureau : le clic sur « Autoriser » (carte de Six) est l'accord ; l'app le retient, sans redemander.
    const bureau = (
      window as unknown as { sixBureau?: { micro?: { autoriser?: () => Promise<unknown> } } }
    ).sixBureau;
    if (estBureau()) await bureau?.micro?.autoriser?.().catch(() => {});
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
    flux.getTracks().forEach((t) => t.stop());
    return 'oui';
  } catch {
    return 'non';
  }
}

export async function demanderNotifications(): Promise<EtatAutorisation> {
  if (await autoriserNotifications()) return 'oui';
  return (await etatNotifications()) === 'non' ? 'non' : 'inconnu';
}

/** Les autorisations ont-elles déjà été proposées sur cet appareil ? (une seule fois) */
export function autorisationsProposees(): boolean {
  try {
    return localStorage.getItem(CLE_DEMANDEES) === '1';
  } catch {
    return true;
  }
}
export function noterAutorisationsProposees(): void {
  try {
    localStorage.setItem(CLE_DEMANDEES, '1');
  } catch {
    /* stockage bloqué */
  }
}
