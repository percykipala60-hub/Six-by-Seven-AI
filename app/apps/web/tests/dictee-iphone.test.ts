import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Rappel = (e: Record<string, unknown>) => void;
const ecoutes = vi.hoisted(() => new Map<string, (e: Record<string, unknown>) => void>());
const speech = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  isOnDeviceRecognitionAvailable: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  forceStop: vi.fn(),
  addListener: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: () => true, getPlatform: () => 'ios' },
}));
vi.mock('@capgo/capacitor-speech-recognition', () => ({ SpeechRecognition: speech }));
import { dicterSurTelephone } from '../lib/dictee-native';

beforeEach(() => {
  vi.useFakeTimers();
  ecoutes.clear();
  speech.checkPermissions.mockResolvedValue({ speechRecognition: 'granted' });
  speech.isOnDeviceRecognitionAvailable.mockResolvedValue({ available: true });
  speech.start.mockResolvedValue(undefined);
  speech.stop.mockResolvedValue(undefined);
  speech.forceStop.mockResolvedValue(undefined);
  speech.addListener.mockImplementation(async (nom: string, rappel: Rappel) => {
    ecoutes.set(nom, rappel);
    return { remove: vi.fn() };
  });
});
afterEach(() => vi.useRealTimers());

it('iPhone : suit le texte au fil de l’eau et termine seul après un silence', async () => {
  const niveaux: number[] = [];
  const vus: string[] = [];
  const promesse = dicterSurTelephone(new AbortController().signal, {
    surNiveau: (n) => niveaux.push(n),
    surTexte: (t) => vus.push(t),
  });
  await vi.advanceTimersByTimeAsync(10);
  expect(speech.start).toHaveBeenCalledWith(
    expect.objectContaining({
      partialResults: true,
      useOnDeviceRecognition: true,
      language: 'fr-FR',
      iosTranscriber: 'dictation',
    }),
  );
  ecoutes.get('audioLevel')?.({ level: 0.6 });
  ecoutes.get('partialResults')?.({ matches: ['Ouvre'] });
  await vi.advanceTimersByTimeAsync(500);
  ecoutes.get('partialResults')?.({ matches: ['Ouvre Excel'] });
  await vi.advanceTimersByTimeAsync(2500);
  expect(speech.stop).not.toHaveBeenCalled(); // une courte pause ne coupe plus la parole
  await vi.advanceTimersByTimeAsync(1500);
  expect(await promesse).toBe('Ouvre Excel');
  expect(vus).toEqual(['Ouvre', 'Ouvre Excel']); // les mots arrivent dans la barre au fil de l'eau
  expect(speech.stop).toHaveBeenCalled();
  expect(niveaux).toContain(0.6);
});

it('iPhone : toucher le micro termine et garde ce qui a été dit', async () => {
  const arret = new AbortController();
  const promesse = dicterSurTelephone(arret.signal);
  await vi.advanceTimersByTimeAsync(10);
  ecoutes.get('partialResults')?.({ matches: ['Bonjour Six'] });
  arret.abort();
  await vi.advanceTimersByTimeAsync(1000);
  expect(await promesse).toBe('Bonjour Six');
});

it('iPhone : sans aucun mot, la dictée finit vide (pas de micro bloqué)', async () => {
  const promesse = dicterSurTelephone(new AbortController().signal);
  const attendu = expect(promesse).rejects.toThrow('dictée vide');
  await vi.advanceTimersByTimeAsync(11_000);
  await attendu;
  expect(speech.forceStop).toHaveBeenCalled();
});

it('iPhone : si le moteur récent reste muet malgré la voix, Six repasse à l’ancien', async () => {
  speech.start.mockImplementation(async (o: { preferLegacyRecognizer: boolean }) => {
    if (o.preferLegacyRecognizer)
      setTimeout(() => ecoutes.get('partialResults')?.({ matches: ['Salut'] }), 100);
    else ecoutes.get('audioLevel')?.({ level: 0.5 });
  });
  const promesse = dicterSurTelephone(new AbortController().signal);
  await vi.advanceTimersByTimeAsync(11_000);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await promesse).toBe('Salut');
  expect(speech.start).toHaveBeenLastCalledWith(
    expect.objectContaining({ preferLegacyRecognizer: true }),
  );
});

describe('dictée qui reprend après une pause', () => {
  it('garde ce qui a été dit avant la pause, et suit les corrections du morceau en cours', async () => {
    const { SuiteDictee } = await import('@/lib/dictee-native');
    const s = new SuiteDictee();
    s.ajouter('Bonjour');
    s.ajouter('Bonjour je voudrais');
    expect(s.ajouter('Bonjour je voudrais un rapport sur la 5G')).toBe(
      'Bonjour je voudrais un rapport sur la 5G',
    );
    // Pause : iOS repart sur un nouveau morceau.
    expect(s.ajouter('Pour demain')).toBe('Bonjour je voudrais un rapport sur la 5G Pour demain');
    expect(s.ajouter('Pour demain matin')).toBe(
      'Bonjour je voudrais un rapport sur la 5G Pour demain matin',
    );
    // Correction du morceau en cours (même début) : remplacée, pas ajoutée.
    expect(s.ajouter('Pour demain matin.')).toBe(
      'Bonjour je voudrais un rapport sur la 5G Pour demain matin.',
    );
  });
});
