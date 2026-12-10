'use client';

/**
 * Discussions Remote « servies » en ce moment : l'appareil qui partage a Six ouvert et connecté, et il a ouvert la
 * discussion pendant cette session de Six avec son Remote allumé. Elle reste servie quand il passe à une autre
 * discussion (un message du téléphone lui parvient quand même, PresenceBureau la traite en arrière-plan). Il
 * l'annonce par la présence de Supabase Realtime (rien n'est écrit en base) ; l'annonce disparaît d'elle-même quand il
 * ferme Six, perd le réseau ou redémarre, et il la retire quand il arrête le Remote de cette discussion. Les autres
 * appareils du compte ne montrent que les discussions servies : une session que plus personne ne sert ne reste pas
 * affichée comme si on pouvait encore lui écrire.
 *
 * Un seul canal par onglet (le même sert à annoncer et à écouter) : `six-remote-servies-<compte>`. Il ne porte que des
 * identifiants de discussion, jamais leur contenu (lu, lui, sous les règles d'accès du compte).
 */
import { useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

type Presence = { discussions?: unknown };

let canal: RealtimeChannel | null = null;
let pret = false;
let ouverture: Promise<void> | null = null;
/**
 * Gardées pour la fenêtre (sessionStorage) : un rechargement de la page (nouvelle version du site) ne retire pas les
 * discussions servies ; elles disparaissent seulement quand Six se ferme.
 */
const CLE_SESSION = 'six-remote-servies';
const annoncees = new Set<string>(lireSession());
const ecouteurs = new Set<(servies: Set<string>) => void>();

function lireSession(): string[] {
  try {
    const v: unknown = JSON.parse(globalThis.sessionStorage?.getItem(CLE_SESSION) ?? '[]');
    return Array.isArray(v) ? v.filter((d): d is string => typeof d === 'string') : [];
  } catch {
    return [];
  }
}

function ecrireSession() {
  try {
    if (annoncees.size) sessionStorage.setItem(CLE_SESSION, JSON.stringify([...annoncees]));
    else sessionStorage.removeItem(CLE_SESSION);
  } catch {
    /* stockage indisponible : la liste reste seulement en mémoire */
  }
}

/** Les discussions annoncées dans l'état de présence du canal. */
export function discussionsAnnoncees(etat: Record<string, Presence[]>): Set<string> {
  const servies = new Set<string>();
  for (const liste of Object.values(etat))
    for (const p of liste)
      if (Array.isArray(p.discussions))
        for (const d of p.discussions) if (typeof d === 'string') servies.add(d);
  return servies;
}

function prevenir() {
  if (!canal || !pret) return;
  const servies = discussionsAnnoncees(canal.presenceState() as Record<string, Presence[]>);
  for (const e of ecouteurs) e(servies);
}

/** Rejoint le canal du compte (une fois par onglet), sans connexion : rien. */
function ouvrir(): Promise<void> {
  ouverture ??= (async () => {
    const sb = await supabase();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    const compte = data.session?.user.id;
    if (!compte) {
      ouverture = null; // pas encore connecté : on réessaiera à la prochaine demande
      return;
    }
    const c = sb.channel(`six-remote-servies-${compte}`, {
      config: { presence: { key: crypto.randomUUID() } },
    });
    canal = c;
    c.on('presence', { event: 'sync' }, prevenir);
    c.subscribe((statut) => {
      if (statut !== 'SUBSCRIBED') return;
      pret = true;
      publier();
      prevenir();
    });
  })().catch(() => {
    ouverture = null;
  });
  return ouverture;
}

/** Annonce l'ensemble des discussions servies par cet onglet (aucune : plus de présence). */
function publier() {
  if (!canal || !pret) return;
  void (annoncees.size ? canal.track({ discussions: [...annoncees] }) : canal.untrack());
}

/** L'appareil qui partage sert cette discussion (Remote allumé) jusqu'à la fermeture de Six. */
export function servirDiscussion(discussion: string) {
  if (annoncees.has(discussion)) return;
  annoncees.add(discussion);
  ecrireSession();
  void ouvrir().then(publier);
}

/** Cette fenêtre annonce-t-elle déjà cette discussion (aussi après un rechargement) ? */
export function estAnnoncee(discussion: string): boolean {
  return annoncees.has(discussion);
}

/** Remote arrêté (ou discussion effacée) : elle n'est plus servie. */
export function retirerDiscussion(discussion: string) {
  if (!annoncees.delete(discussion)) return;
  ecrireSession();
  void ouvrir().then(publier);
}

// Page rechargée avec des discussions déjà servies : elles sont annoncées de nouveau tout de suite.
if (typeof window !== 'undefined' && annoncees.size) void ouvrir().then(publier);

/** Délai avant de retirer une discussion qui n'est plus annoncée (une reconnexion passagère ne la fait pas clignoter). */
const GRACE_RETRAIT = 8000;

/**
 * Les discussions servies par les autres appareils du compte, en direct. null tant que ce n'est pas connu (sans
 * connexion, ou canal pas encore rejoint) : dans le doute, rien n'est caché.
 */
export function useDiscussionsServies(actif = true): Set<string> | null {
  const [servies, setServies] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!actif) return;
    let retrait: ReturnType<typeof setTimeout> | undefined;
    let courant: Set<string> | null = null;
    const appliquer = (s: Set<string>) => {
      courant = s;
      setServies(s);
    };
    const ecouteur = (s: Set<string>) => {
      clearTimeout(retrait);
      // Nouvelles discussions : tout de suite ; disparues : seulement si elles manquent encore après la grâce.
      if (!courant || [...courant].every((d) => s.has(d))) return appliquer(s);
      retrait = setTimeout(() => {
        if (canal && pret)
          appliquer(discussionsAnnoncees(canal.presenceState() as Record<string, Presence[]>));
      }, GRACE_RETRAIT);
      appliquer(new Set([...courant, ...s]));
    };
    ecouteurs.add(ecouteur);
    void ouvrir().then(prevenir);
    return () => {
      clearTimeout(retrait);
      ecouteurs.delete(ecouteur);
    };
  }, [actif]);
  return servies;
}
