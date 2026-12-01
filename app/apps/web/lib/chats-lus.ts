/**
 * Discussions lues / non lues (pastille bleue dans « Récents », comme dans Codex) : une discussion est « non lue »
 * quand Six y a répondu depuis la dernière fois que la personne l'a eue à l'écran.
 * Rangé à part (localStorage, sur cet appareil) : la liste des discussions ne change pas de forme.
 */
import type { ChatSeven } from './seven-chats';

const CLE = 'six-chats-lus';
const EVT = 'six-chats-lus';

function lire(): Record<string, number> | null {
  try {
    const brut = localStorage.getItem(CLE);
    if (brut === null) return null;
    const o = JSON.parse(brut) as unknown;
    return o && typeof o === 'object' ? (o as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function ecrire(lus: Record<string, number>): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(lus));
    window.dispatchEvent(new Event(EVT));
  } catch {
    /* stockage bloqué : pas de pastille */
  }
}

/**
 * Première fois sur cet appareil : tout ce qui existe déjà compte comme lu (pas de pastille partout d'un coup).
 * « _depuis » garde ce moment : une discussion jamais ouverte depuis (Chat, autre espace) n'est non lue que si Six y
 * a répondu après.
 */
export function initialiserLus(chats: ChatSeven[]): void {
  if (typeof window === 'undefined') return;
  const lus = lire();
  if (lus && typeof lus._depuis === 'number') return;
  ecrire({
    ...Object.fromEntries(chats.map((c) => [c.id, c.maj])),
    ...(lus ?? {}),
    _depuis: Date.now(),
  });
}

/** La personne a la discussion sous les yeux : tout ce qui y est arrivé jusqu'à `maj` est lu. */
export function marquerLu(id: string, maj: number): void {
  if (typeof window === 'undefined') return;
  const lus = lire() ?? {};
  if ((lus[id] ?? 0) >= maj) return;
  lus[id] = maj;
  ecrire(lus);
}

/** Non lue : Six a répondu (dernier message de Six) après la dernière lecture. */
export function estNonLu(chat: ChatSeven): boolean {
  if (typeof window === 'undefined') return false;
  const lus = lire();
  if (!lus) return false;
  return (
    chat.messages.at(-1)?.role === 'assistant' && chat.maj > (lus[chat.id] ?? lus._depuis ?? 0)
  );
}

export function ecouterLus(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(EVT, fn);
    window.removeEventListener('storage', fn);
  };
}
