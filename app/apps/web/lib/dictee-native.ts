import { bcp47, lirePreferencesVoix } from './voix';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capgo/capacitor-speech-recognition';

/** Ne transmet jamais la voix à un service distant. */
export type SuiviDictee = {
  /** Niveau du micro (0 à 1) : anime la sphère du mode vocal. */
  surNiveau?: (niveau: number) => void;
  /** Texte entendu jusqu'ici, mot à mot (iPhone). */
  surTexte?: (texte: string) => void;
  /** Silence après des mots qui termine la dictée (iPhone). */
  silenceMs?: number;
};

/** Langue de la dictée du téléphone : « auto » suivait la langue de l'iPhone (anglais → « como shiva to demo »). */
function langueDictee(): string {
  const langue = lirePreferencesVoix().langue;
  return langue === 'auto' ? 'fr-FR' : bcp47(langue);
}

export async function dicterSurTelephone(
  signal: AbortSignal,
  suivi: SuiviDictee | ((niveau: number) => void) = {},
): Promise<string> {
  if (typeof suivi === 'function') suivi = { surNiveau: suivi };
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
  const ios = Capacitor.getPlatform?.() === 'ios';
  // iPhone : le moteur de la dictée du clavier d'Apple (iOS 26+), bien meilleur en français ; sinon l'ancien.
  const moderne = ios && !ancienMoteurIphone();
  const options = { language: langueDictee(), preferLegacyRecognizer: !moderne };
  let local = await SpeechRecognition.isOnDeviceRecognitionAvailable(options);
  if (moderne && !local.available) {
    options.preferLegacyRecognizer = true;
    local = await SpeechRecognition.isOnDeviceRecognitionAvailable(options);
  }
  verifierArret();
  if (!local.available) {
    throw new Error(
      'La dictée locale est indisponible dans la langue choisie. Vérifiez les langues de dictée téléchargées dans les réglages du téléphone.',
    );
  }
  // iPhone : la dictée d'Apple ne rend son texte final qu'à l'arrêt (03/12 : le micro restait gris et rien ne
  // revenait). Six suit donc le texte au fil de l'eau et termine seul après un court silence.
  if (ios) {
    try {
      return await dicterSurIphone(signal, options, suivi);
    } catch (e) {
      // Le moteur récent n'a rien rendu (cas connu sur certains iPhone) : on repasse à l'ancien, et on s'en souvient.
      if (options.preferLegacyRecognizer || !(e instanceof MoteurMuet)) throw e;
      noterAncienMoteurIphone();
      return dicterSurIphone(signal, { ...options, preferLegacyRecognizer: true }, suivi);
    }
  }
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

/** Silence (après des mots) qui termine la dictée sur iPhone, par défaut. */
const SILENCE_FIN_MS = 3200;
/** Sans aucun mot entendu, la dictée s'arrête au bout de ce délai. */
const ATTENTE_MAX_MS = 10000;
const CLE_ANCIEN_MOTEUR = 'six-dictee-ancien-moteur';

class MoteurMuet extends Error {}
function ancienMoteurIphone(): boolean {
  try {
    return localStorage.getItem(CLE_ANCIEN_MOTEUR) === '1';
  } catch {
    return false;
  }
}
function noterAncienMoteurIphone(): void {
  try {
    localStorage.setItem(CLE_ANCIEN_MOTEUR, '1');
  } catch {
    /* stockage bloqué */
  }
}

const premiersMots = (t: string, n: number) =>
  t
    .toLocaleLowerCase('fr')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, n)
    .join(' ');

/**
 * Texte d'une dictée qui continue après une pause (03/12 : « je parle, je m'arrête, je parle, ça supprime ce que
 * j'avais dit avant »). Après une pause, iOS commence un nouveau morceau et n'envoie plus que celui-ci : le morceau
 * précédent est alors gardé devant. Une simple correction du même morceau (mêmes premiers mots, ou plus long) le
 * remplace, comme avant.
 */
export class SuiteDictee {
  private garde = '';
  private courant = '';
  ajouter(t: string): string {
    if (!t) return this.texte();
    const c = this.courant;
    const memeDebut = premiersMots(t, 2) === premiersMots(c, 2);
    const nouveauMorceau = c && !memeDebut && t.length < c.length * 0.8;
    if (nouveauMorceau) this.garde = (this.garde ? this.garde + ' ' : '') + c;
    this.courant = t;
    return this.texte();
  }
  texte(): string {
    return [this.garde, this.courant].filter(Boolean).join(' ');
  }
}

async function dicterSurIphone(
  signal: AbortSignal,
  options: { language: string; preferLegacyRecognizer: boolean },
  { surNiveau, surTexte, silenceMs = SILENCE_FIN_MS }: SuiviDictee,
): Promise<string> {
  let texte = '';
  const suite = new SuiteDictee();
  let dernierMot = Date.now();
  let sessionFinie = false;
  let sonEntendu = false;
  const ecoutes = [
    await SpeechRecognition.addListener('partialResults', (e) => {
      const t = suite.ajouter(
        (e.accumulatedText ?? [e.accumulated, e.matches?.[0]].filter(Boolean).join(' ')).trim(),
      );
      if (t && t !== texte) {
        texte = t;
        dernierMot = Date.now();
        surTexte?.(texte);
      }
    }),
    await SpeechRecognition.addListener('listeningState', (e) => {
      if (e.state === 'stopped' || e.status === 'stopped') sessionFinie = true;
    }),
    await SpeechRecognition.addListener('audioLevel', (e) => {
      if (e.level > 0.15) sonEntendu = true;
      surNiveau?.(e.level);
    }),
  ];
  try {
    await SpeechRecognition.start({
      ...options,
      useOnDeviceRecognition: true,
      ...(options.preferLegacyRecognizer ? {} : { iosTranscriber: 'dictation' as const }),
      contextualStrings: ['Six', 'Mercure', 'Vénus', 'Pluton', 'Cosinus'],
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
          (texte && maintenant - dernierMot > silenceMs) ||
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
  if (!texte && !signal.aborted && !options.preferLegacyRecognizer && sonEntendu)
    throw new MoteurMuet('dictée vide');
  if (!texte) throw new Error(signal.aborted ? 'Dictée arrêtée.' : 'dictée vide');
  return texte;
}
