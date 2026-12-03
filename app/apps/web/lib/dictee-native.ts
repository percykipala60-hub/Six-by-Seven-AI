import { bcp47, lirePreferencesVoix } from './voix';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capgo/capacitor-speech-recognition';

/** Ne transmet jamais la voix à un service distant. */
export async function dicterSurTelephone(
  signal: AbortSignal,
  surNiveau?: (niveau: number) => void,
): Promise<string> {
  const verifierArret = () => {
    if (signal.aborted) throw new Error('Dictée arrêtée.');
  };
  verifierArret();
  if (!Capacitor.isPluginAvailable('SpeechRecognition')) {
    throw new Error('Mettez Six à jour pour utiliser le micro natif du téléphone.');
  }
  let permission = await SpeechRecognition.checkPermissions();
  verifierArret();
  if (permission.speechRecognition !== 'granted') {
    permission = await SpeechRecognition.requestPermissions();
  }
  verifierArret();
  if (permission.speechRecognition !== 'granted') throw new Error('refus');
  const options = { language: bcp47(lirePreferencesVoix().langue), preferLegacyRecognizer: true };
  const local = await SpeechRecognition.isOnDeviceRecognitionAvailable(options);
  verifierArret();
  if (!local.available) {
    throw new Error(
      'La dictée locale est indisponible dans la langue choisie. Vérifiez les langues de dictée téléchargées dans les réglages du téléphone.',
    );
  }
  // iPhone : la dictée d'Apple ne rend son texte final qu'à l'arrêt (03/12 : le micro restait gris et rien ne
  // revenait). Six suit donc le texte au fil de l'eau et termine seul après un court silence.
  if (Capacitor.getPlatform?.() === 'ios') return dicterSurIphone(signal, options, surNiveau);
  let arreter: () => void = () => {};
  const interruption = new Promise<never>((_, reject) => {
    arreter = () => reject(new Error('Dictée arrêtée.'));
    signal.addEventListener('abort', arreter, { once: true });
  });
  try {
    verifierArret();
    const resultat = await Promise.race([
      SpeechRecognition.start({
        ...options,
        useOnDeviceRecognition: true,
        partialResults: false,
        popup: false,
        maxResults: 1,
      }),
      interruption,
    ]);
    const texte = resultat.matches?.[0]?.trim();
    if (!texte) throw new Error('dictée vide');
    return texte;
  } finally {
    signal.removeEventListener('abort', arreter);
    await SpeechRecognition.forceStop({ timeout: 1000 }).catch(() => {});
  }
}

/** Silence (après des mots) qui termine la dictée sur iPhone. */
const SILENCE_FIN_MS = 1600;
/** Sans aucun mot entendu, la dictée s'arrête au bout de ce délai. */
const ATTENTE_MAX_MS = 9000;

async function dicterSurIphone(
  signal: AbortSignal,
  options: { language: string; preferLegacyRecognizer: boolean },
  surNiveau?: (niveau: number) => void,
): Promise<string> {
  let texte = '';
  let dernierMot = Date.now();
  let sessionFinie = false;
  const ecoutes = [
    await SpeechRecognition.addListener('partialResults', (e) => {
      const t = (
        e.accumulatedText ?? [e.accumulated, e.matches?.[0]].filter(Boolean).join(' ')
      ).trim();
      if (t && t !== texte) {
        texte = t;
        dernierMot = Date.now();
      }
    }),
    await SpeechRecognition.addListener('listeningState', (e) => {
      if (e.state === 'stopped' || e.status === 'stopped') sessionFinie = true;
    }),
    ...(surNiveau
      ? [await SpeechRecognition.addListener('audioLevel', (e) => surNiveau(e.level))]
      : []),
  ];
  try {
    await SpeechRecognition.start({
      ...options,
      useOnDeviceRecognition: true,
      partialResults: true,
      popup: false,
      maxResults: 1,
    });
    const debut = Date.now();
    await new Promise<void>((fin) => {
      const minuteur = setInterval(() => {
        const maintenant = Date.now();
        if (
          signal.aborted || // la personne touche le micro : on garde ce qui a été dit
          sessionFinie ||
          (texte && maintenant - dernierMot > SILENCE_FIN_MS) ||
          (!texte && maintenant - debut > ATTENTE_MAX_MS)
        ) {
          clearInterval(minuteur);
          fin();
        }
      }, 120);
    });
    // L'arrêt fait arriver le texte final : un court instant pour le recevoir.
    await SpeechRecognition.stop().catch(() => {});
    await new Promise((r) => setTimeout(r, 350));
  } finally {
    for (const e of ecoutes) void e.remove();
    surNiveau?.(0);
    await SpeechRecognition.forceStop({ timeout: 1000 }).catch(() => {});
  }
  if (!texte) throw new Error(signal.aborted ? 'Dictée arrêtée.' : 'dictée vide');
  return texte;
}
