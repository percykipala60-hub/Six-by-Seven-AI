'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { messagesAPartager } from '@/lib/cloud';
import type { ChatMessage } from '@/lib/types';
import {
  publicateurDirect,
  type EvenementDirect,
  type GenreEvenement,
  type PieceEnvoyee,
} from '@/lib/remote-direct';
import { estAnnoncee, retirerDiscussion, servirDiscussion } from '@/lib/remote-presence';

type Activation = { lien: string; public_lecture: boolean; ecrivains: string[] };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Adresses autorisées à écrire : séparées par des virgules, espaces ou retours, en minuscules, 20 au plus. */
export function lireAdresses(texte: string): string[] | null {
  const liste = [
    ...new Set(
      texte
        .split(/[\s,;]+/)
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  return liste.length <= 20 && liste.every((a) => EMAIL.test(a)) ? liste : null;
}
export type EtatRemote = ReturnType<typeof useRemote>;

/** Discussions que la personne a choisi de ne pas montrer sur ses téléphones (gardé sur cet appareil). */
const CLE_MASQUEES = 'six-remote-masquees';
function masquees(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(CLE_MASQUEES) ?? '[]') as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function estMasquee(id: string): boolean {
  return masquees().includes(id);
}
function masquer(id: string, oui: boolean): void {
  const l = masquees().filter((x) => x !== id);
  if (oui) l.push(id);
  try {
    localStorage.setItem(CLE_MASQUEES, JSON.stringify(l.slice(-500)));
  } catch {
    /* stockage plein : sans effet durable */
  }
}

/** Remote d'une discussion : la synchronisation tourne tant que la discussion est ouverte ; l'interface
 *  (interrupteur, options, bouton Partager) vit dans le panneau de session. */
export function useRemote({
  discussion,
  messages,
  titre,
  disponible,
  recevoir,
  travail = false,
  arreter,
  lectureSeule = false,
  auto = false,
  file,
}: {
  discussion: string | null;
  messages: ChatMessage[];
  titre: string;
  disponible: boolean;
  recevoir: (texte: string, pieces?: PieceEnvoyee[]) => Promise<unknown>;
  /** Six travaille sur cette discussion (montré en direct au téléphone). */
  travail?: boolean;
  /** Chat : seulement un partage en lecture seule (personne d'autre n'écrit, pas de remote). */
  lectureSeule?: boolean;
  /** Arrête la tâche en cours (demandé depuis le téléphone). */
  arreter?: () => void;
  /** App de bureau, Cosinus : la discussion apparaît d'office sur les téléphones du compte (sauf si masquée). */
  auto?: boolean;
  /** Messages en file d'attente ici : montrés en attente sur le téléphone, qui peut les retirer. */
  file?: { id: string; texte: string }[];
}) {
  const [remote, setRemote] = useState<Activation | null>(null);
  const [publique, setPublique] = useState(false);
  const [adresses, setAdresses] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [charge, setCharge] = useState(false);
  // Discussion dont l'état du Remote vient d'être lu (charge seul peut encore valoir pour la précédente).
  const [chargeDe, setChargeDe] = useState<string | null>(null);
  const [masque, setMasque] = useState(false);
  const courant = useRef({ messages, titre, disponible, recevoir, travail, arreter });
  // Remote privé : la discussion et les actions de Six partent en direct vers les appareils du compte (sans lien).
  const direct = useMemo(
    () => (remote && !masque && discussion ? publicateurDirect(discussion) : null),
    [remote, masque, discussion],
  );
  // Les autres appareils du compte montrent cette discussion tant que Six l'a ouverte ici avec le Remote allumé, même
  // une fois passé à une autre discussion, jusqu'à la fermeture de Six ; arrêter son Remote (ou la masquer) la
  // retire. Changer de discussion ne retire rien. Voir lib/remote-presence.
  const servie = useRef<string | null>(null);
  useEffect(() => {
    if (direct && discussion) {
      servirDiscussion(discussion);
      servie.current = discussion;
    } else if (
      charge &&
      discussion &&
      (servie.current === discussion || (chargeDe === discussion && estAnnoncee(discussion)))
    ) {
      retirerDiscussion(discussion);
      servie.current = null;
    }
  }, [direct, charge, chargeDe, discussion]);
  useEffect(() => {
    if (!direct) return;
    const t = setTimeout(() => void direct.etat(titre, travail, messages, file), 600);
    return () => clearTimeout(t);
  }, [direct, titre, travail, messages, file]);
  useEffect(() => {
    courant.current = { messages, titre, disponible, recevoir, travail, arreter };
  });
  // Discussion ouverte (et Six occupé ou non) : l'app de bureau sait qu'elle traite déjà ses messages du téléphone.
  useEffect(() => {
    const html = document.documentElement;
    if (remote && discussion) html.dataset.remoteOuverte = discussion;
    else delete html.dataset.remoteOuverte;
    if (travail) html.dataset.sixOccupe = '';
    else delete html.dataset.sixOccupe;
    return () => {
      delete html.dataset.remoteOuverte;
      delete html.dataset.sixOccupe;
    };
  }, [remote, discussion, travail]);
  useEffect(() => {
    let actif = true;
    setRemote(null);
    setAdresses('');
    setErreur('');
    setCharge(false);
    setMasque(discussion ? estMasquee(discussion) : false);
    if (!discussion) return;
    void supabase().then(async (sb) => {
      if (!sb) return;
      const { data } = await sb
        .from('six_remotes')
        .select('lien,public_lecture,ecrivains')
        .eq('discussion', discussion)
        .maybeSingle();
      if (actif && data) {
        setRemote(data as Activation);
        setAdresses((data as Activation).ecrivains.join(', '));
      }
      if (actif) {
        setCharge(true);
        setChargeDe(discussion);
      }
    });
    return () => {
      actif = false;
    };
  }, [discussion]);

  useEffect(() => {
    if (!remote) return;
    let fini = false;
    let publie: ChatMessage[] | undefined;
    let dernierArret: string | null | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function suivre() {
      try {
        const sb = await supabase();
        if (!sb || fini || !remote) return;
        const etat = courant.current;
        if (publie !== etat.messages) {
          const { data, error } = await sb
            .from('six_remotes')
            .update({
              messages: messagesAPartager(etat.messages),
              titre: etat.titre,
            })
            .eq('lien', remote.lien)
            .select('lien')
            .maybeSingle();
          if (error) throw error;
          if (fini) return;
          if (!data) {
            setRemote(null);
            return;
          }
          publie = etat.messages;
        }
        // Remote privé : le téléphone a-t-il demandé l'arrêt depuis la dernière fois ?
        if (discussion) {
          const { data: d } = await sb
            .from('six_direct_discussions')
            .select('arret')
            .eq('discussion', discussion)
            .maybeSingle();
          const arret = (d as { arret?: string | null } | null)?.arret;
          if (arret && arret !== dernierArret) {
            const premier = dernierArret === undefined;
            dernierArret = arret;
            // Une demande déjà là à l'activation est ancienne : on ne l'applique pas.
            if (!premier && courant.current.travail) courant.current.arreter?.();
          } else if (dernierArret === undefined) dernierArret = arret ?? null;
        }
        if (courant.current.disponible) {
          const { data, error } = await sb.rpc('six_remote_prendre', { p_lien: remote.lien });
          if (error) throw error;
          const envoi = data?.[0];
          if (envoi) {
            let reussi = false;
            // Signal « je travaille encore » : sans lui, un autre poste reprend le message après 3 minutes.
            const vivant = setInterval(
              () => void sb.rpc('six_remote_prolonger', { p_id: envoi.id }),
              60_000,
            );
            try {
              if (!fini)
                reussi = Boolean(
                  await courant.current.recevoir(envoi.texte, envoi.pieces ?? undefined),
                );
            } finally {
              clearInterval(vivant);
              await sb
                .from('six_remote_envois')
                .update({ etat: reussi ? 'termine' : 'echec' })
                .eq('id', envoi.id);
            }
          }
        }
      } catch {
        if (!fini) setErreur('Synchronisation interrompue. Nouvelle tentative en cours.');
      } finally {
        if (!fini) timer = setTimeout(() => void suivre(), 2000);
      }
    }
    void suivre();
    return () => {
      fini = true;
      clearTimeout(timer);
    };
  }, [remote, discussion]);

  // App de bureau, Cosinus : dès que la discussion a un message, elle part d'office vers les téléphones du compte.
  useEffect(() => {
    if (!auto || !charge || remote || masque || !discussion || !messages.length) return;
    let fini = false;
    void supabase().then(async (sb) => {
      if (!sb || fini) return;
      const { data } = await sb
        .from('six_remotes')
        .insert({
          discussion,
          titre: courant.current.titre,
          public_lecture: false,
          ecrivains: [],
          messages: messagesAPartager(courant.current.messages),
        })
        .select('lien,public_lecture,ecrivains')
        .maybeSingle();
      if (!fini && data) setRemote(data as Activation);
    });
    return () => {
      fini = true;
    };
  }, [auto, charge, remote, masque, discussion, messages.length]);

  /** « Sur mes téléphones » : montrer ou cacher cette discussion sur les téléphones du compte. */
  async function montrer(oui: boolean) {
    if (!discussion) return;
    masquer(discussion, !oui);
    setMasque(!oui);
    // Allumer : la discussion part vraiment vers les téléphones du compte (plus d'envoi d'office).
    if (oui && !remote) {
      setOccupe(true);
      try {
        const sb = await supabase();
        const { data } = (await sb
          ?.from('six_remotes')
          .insert({
            discussion,
            titre: courant.current.titre,
            public_lecture: false,
            ecrivains: [],
            messages: messagesAPartager(courant.current.messages),
          })
          .select('lien,public_lecture,ecrivains')
          .maybeSingle()) ?? { data: null };
        if (data) setRemote(data as Activation);
      } finally {
        setOccupe(false);
      }
      return;
    }
    if (!oui && remote) {
      setOccupe(true);
      try {
        const sb = await supabase();
        await direct?.retirer();
        await sb?.from('six_remotes').delete().eq('lien', remote.lien);
        setRemote(null);
      } finally {
        setOccupe(false);
      }
    }
  }

  /** Lien de partage pour d'autres personnes : lecture seule (et écriture pour les adresses autorisées). */
  async function partagerLien(oui: boolean) {
    if (!remote) return;
    setOccupe(true);
    setErreur('');
    try {
      const sb = await supabase();
      if (!sb) throw Error();
      const { error } = await sb
        .from('six_remotes')
        .update({ public_lecture: oui })
        .eq('lien', remote.lien);
      if (error) throw error;
      setRemote({ ...remote, public_lecture: oui });
    } catch {
      setErreur('Impossible de modifier le partage. Vérifiez la connexion.');
    } finally {
      setOccupe(false);
    }
  }

  async function basculer() {
    if (!discussion) return;
    setOccupe(true);
    setErreur('');
    try {
      const sb = await supabase();
      if (!sb) throw Error();
      if (remote) {
        const { error } = await sb.from('six_remotes').delete().eq('lien', remote.lien);
        if (error) throw error;
        await direct?.retirer();
        setRemote(null);
      } else {
        const ecrivains = publique ? [] : lireAdresses(adresses);
        if (!ecrivains) {
          setErreur(
            'Adresses invalides : une adresse e-mail par ligne ou séparées par des virgules, 20 au plus.',
          );
          return;
        }
        const { data, error } = await sb
          .from('six_remotes')
          .insert({
            discussion,
            titre,
            public_lecture: lectureSeule || publique,
            ecrivains,
            messages: messagesAPartager(messages),
          })
          .select('lien,public_lecture,ecrivains')
          .single();
        if (error) throw error;
        setRemote(data as Activation);
      }
    } catch {
      setErreur(
        'Impossible de modifier le remote. Vérifiez la connexion et la configuration Supabase.',
      );
    } finally {
      setOccupe(false);
    }
  }
  async function enregistrerAdresses(texte = adresses) {
    if (!remote) return;
    const ecrivains = lireAdresses(texte);
    if (!ecrivains) {
      setErreur(
        'Adresses invalides : une adresse e-mail par ligne ou séparées par des virgules, 20 au plus.',
      );
      return;
    }
    setOccupe(true);
    setErreur('');
    try {
      const sb = await supabase();
      if (!sb) throw Error();
      const { error } = await sb.from('six_remotes').update({ ecrivains }).eq('lien', remote.lien);
      if (error) throw error;
      setRemote({ ...remote, ecrivains });
      setAdresses(ecrivains.join(', '));
    } catch {
      setErreur('Impossible d’enregistrer les adresses. Vérifiez la connexion.');
    } finally {
      setOccupe(false);
    }
  }
  const prive = !(remote?.public_lecture ?? (lectureSeule || publique));
  const lien = remote
    ? (process.env.NEXT_PUBLIC_REMOTE_ORIGIN || window.location.origin).replace(/\/$/, '') +
      '/remote/' +
      remote.lien
    : '';
  return {
    /** Publie un événement en direct (début, action, plan, fin, erreur) ; sans effet hors remote privé. */
    publier: (genre: GenreEvenement, donnees?: EvenementDirect['donnees']) =>
      void direct?.evenement(genre, donnees),
    possible: Boolean(discussion),
    actif: Boolean(remote),
    /** Visible sur les téléphones du compte (bureau, Cosinus). */
    visible: Boolean(remote) && !masque,
    masque,
    montrer,
    /** Lien public de lecture actif. */
    lienPublic: Boolean(remote?.public_lecture),
    partagerLien,
    lien,
    prive,
    publique,
    setPublique,
    adresses,
    setAdresses,
    enregistrerAdresses,
    basculer,
    occupe,
    erreur,
  };
}
