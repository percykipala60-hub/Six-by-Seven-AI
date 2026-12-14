'use client';

/**
 * Discussions Remote vues depuis un autre appareil du même compte (le téléphone, surtout) : elles apparaissent
 * dans les Récents habituels (avec un logo Remote) et s'ouvrent dans l'écran de discussion normal, comme un
 * changement d'environnement. Rien de technique n'est montré : un message envoyé s'affiche tout de suite ;
 * s'il n'a pas pu partir, il revient dans la barre de saisie.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';
import {
  demanderArret,
  ecouterDirect,
  envoyerDirect,
  evenementsRecents,
  listerDirect,
  texteCommande,
  type CommandeDistante,
  type DiscussionDirecte,
  type EvenementDirect,
  type PieceEnvoyee,
} from './remote-direct';
import { liensImages, PREFIXE_STOCKAGE, televerserImage } from './remote-fichiers';
import type { ActionAgent } from './actions-agent';
import type { ChatMessage } from './types';

/** Ce que Six fait en ce moment : les événements depuis le dernier début de tâche. */
export function travailEnCours(evenements: EvenementDirect[]) {
  let debut = -1;
  evenements.forEach((e, i) => {
    if (e.genre === 'debut') debut = i;
  });
  const suite = debut < 0 ? [] : evenements.slice(debut);
  const actions: ActionAgent[] = suite.flatMap((e) =>
    e.genre === 'action' && e.donnees.action ? [e.donnees.action] : [],
  );
  const plan =
    suite.filter((e) => e.genre === 'plan' && e.donnees.taches).at(-1)?.donnees.taches ?? [];
  return { actions, plan };
}

/** Les discussions Remote du compte, la plus récente d'abord, mises à jour en direct. */
export function useDiscussionsDistantes(actif = true): DiscussionDirecte[] {
  const [liste, setListe] = useState<DiscussionDirecte[]>([]);
  useEffect(() => {
    if (!actif) return;
    let arreter: (() => void) | undefined;
    let fini = false;
    void supabase().then(async (sb) => {
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      if (fini || !data.session) return;
      const debut = await listerDirect(sb).catch(() => []);
      if (fini) return;
      setListe(debut);
      arreter = ecouterDirect(
        sb,
        (d) =>
          setListe((l) =>
            'retiree' in d
              ? l.filter((x) => x.discussion !== d.discussion)
              : [d, ...l.filter((x) => x.discussion !== d.discussion)],
          ),
        () => {},
      );
    });
    return () => {
      fini = true;
      arreter?.();
    };
  }, [actif]);
  return liste;
}

/** Message parti du téléphone, affiché tout de suite (avec ses photos) jusqu'à ce que l'ordinateur le reprenne. */
type Envoi = { id: string; texte: string; avant: number; apercus?: string[] };

/** Une discussion Remote ouverte : fil, travail en cours, envoi et arrêt. Inactif si id est vide. */
export function useDiscussionDistante(id: string) {
  const [discussion, setDiscussion] = useState<DiscussionDirecte | null>(null);
  const [evenements, setEvenements] = useState<EvenementDirect[]>([]);
  const [envois, setEnvois] = useState<Envoi[]>([]);
  const idRef = useRef(id);
  useEffect(() => {
    idRef.current = id;
  });

  useEffect(() => {
    setDiscussion(null);
    setEvenements([]);
    // Première tâche envoyée depuis ce téléphone : elle s'affiche tout de suite, avant que l'ordinateur réponde.
    const premier = id ? sessionStorage.getItem('six-remote-envoi-' + id) : null;
    if (premier) sessionStorage.removeItem('six-remote-envoi-' + id);
    setEnvois(premier ? [{ id: 'premier', texte: premier, avant: 0 }] : []);
    if (!id) return;
    let arreter: (() => void) | undefined;
    let fini = false;
    void supabase().then(async (sb) => {
      if (!sb) return;
      const [liste, recents] = await Promise.all([
        listerDirect(sb).catch(() => []),
        evenementsRecents(sb, id).catch(() => []),
      ]);
      if (fini) return;
      setDiscussion(liste.find((d) => d.discussion === id) ?? null);
      setEvenements(recents);
      arreter = ecouterDirect(
        sb,
        (d) => {
          if (d.discussion !== id) return;
          setDiscussion('retiree' in d ? null : d);
        },
        (e) => {
          if (e.discussion !== id) return;
          setEvenements((l) => (l.some((x) => x.id === e.id) ? l : [...l, e].slice(-500)));
        },
      );
    });
    return () => {
      fini = true;
      arreter?.();
    };
  }, [id]);

  // Un message envoyé reste affiché jusqu'à ce que le fil de l'ordinateur le contienne (ou sa file d'attente).
  const tous = useMemo(() => discussion?.messages ?? [], [discussion]);
  const recus = useMemo(() => tous.filter((m) => !m.enFile), [tous]);
  // File d'attente de l'ordinateur ; un message retiré d'ici disparaît tout de suite, sans attendre l'ordinateur.
  const [retires, setRetires] = useState<string[]>([]);
  const file = useMemo(
    () =>
      tous
        .filter((m) => m.enFile && !retires.includes(m.enFile))
        .map((m) => ({ id: m.enFile as string, texte: m.content })),
    [tous, retires],
  );
  useEffect(() => {
    setEnvois((l) =>
      l.filter(
        (e) =>
          !tous
            .slice(e.avant)
            .some(
              (m) =>
                m.role === 'user' &&
                (m.content.trim() === e.texte || (!e.texte && Boolean(m.pieces?.length))),
            ),
      ),
    );
  }, [tous]);

  // Photos du fil : rangées dans le stockage privé du compte, affichées par des liens temporaires.
  const [liens, setLiens] = useState<Record<string, string>>({});
  useEffect(() => {
    const refs = recus.flatMap((m) =>
      (m.pieces ?? []).map((p) => p.apercu ?? '').filter((a) => a.startsWith(PREFIXE_STOCKAGE)),
    );
    const manquants = refs.filter((r) => !liens[r]);
    if (!manquants.length) return;
    void liensImages(manquants).then((l) => setLiens((avant) => ({ ...avant, ...l })));
  }, [recus, liens]);

  const messages: ChatMessage[] = useMemo(
    () => [
      ...recus.map((m): ChatMessage => ({
        role: m.role,
        content: m.content,
        ...(m.pieces?.length
          ? {
              pieces: m.pieces.map((p) => ({
                ...p,
                apercu: p.apercu?.startsWith(PREFIXE_STOCKAGE) ? liens[p.apercu] : p.apercu,
              })) as ChatMessage['pieces'],
            }
          : {}),
        ...(m.document ? { document: m.document } : {}),
        ...(m.fichiersDistants?.length ? { fichiersDistants: m.fichiersDistants } : {}),
        ...(m.usage ? { usage: m.usage } : {}),
        ...(m.modele ? { modele: m.modele } : {}),
      })),
      ...envois.map((e): ChatMessage => ({
        role: 'user',
        content: e.texte,
        ...(e.apercus?.length
          ? {
              pieces: e.apercus.map((apercu) => ({
                genre: 'image' as const,
                nom: 'Photo',
                apercu,
              })),
            }
          : {}),
      })),
    ],
    [recus, envois, liens],
  );
  const travail = useMemo(() => travailEnCours(evenements), [evenements]);

  /** Envoie au poste. Faux si le message n'a pas pu partir (il faut le remettre dans la barre). */
  async function envoyer(texte: string, pieces: PieceEnvoyee[] = []): Promise<boolean> {
    const propre = texte.trim();
    if ((!propre && !pieces.length) || !idRef.current) return false;
    const envoi: Envoi = {
      id: crypto.randomUUID(),
      texte: propre,
      avant: recus.length,
      apercus: pieces.map((p) => p.apercu ?? p.images[0]).filter((a): a is string => Boolean(a)),
    };
    setEnvois((l) => [...l, envoi]);
    try {
      const sb = await supabase();
      if (!sb) throw Error();
      // Photos : déposées dans le stockage privé du compte ; l'ordinateur les récupère par leur lien.
      const legeres = await Promise.all(
        pieces.map(async (p) => {
          const images = (
            await Promise.all(p.images.map((i) => televerserImage(idRef.current, i)))
          ).filter((i): i is string => Boolean(i));
          const apercu = p.apercu ? await televerserImage(idRef.current, p.apercu) : null;
          return { ...p, images, apercu: apercu ?? undefined };
        }),
      );
      if ((await envoyerDirect(sb, idRef.current, propre, legeres)) !== 'envoye') throw Error();
      return true;
    } catch {
      setEnvois((l) => l.filter((e) => e.id !== envoi.id));
      return false;
    }
  }

  /** Commande à l'ordinateur (relancer, modifier, retirer de la file, envoyer maintenant). Faux si elle n'est pas partie. */
  async function commander(c: CommandeDistante): Promise<boolean> {
    if (!idRef.current) return false;
    if (c.c === 'retirer' || c.c === 'maintenant') setRetires((l) => [...l.slice(-50), c.id]);
    try {
      const sb = await supabase();
      if (!sb) throw Error();
      if ((await envoyerDirect(sb, idRef.current, texteCommande(c))) !== 'envoye') throw Error();
      return true;
    } catch {
      if (c.c === 'retirer' || c.c === 'maintenant') setRetires((l) => l.filter((x) => x !== c.id));
      return false;
    }
  }

  async function arreter() {
    // Ce qui n'est pas encore parti s'efface tout de suite ici (sinon le téléphone resterait « au travail »).
    setEnvois([]);
    const sb = await supabase();
    if (sb && idRef.current) await demanderArret(sb, idRef.current).catch(() => {});
  }

  return {
    actif: Boolean(id),
    trouvee: Boolean(discussion),
    espace: discussion?.espace ?? null,
    titre: discussion?.titre ?? '',
    appareil: discussion?.appareil ?? '',
    occupe: Boolean(discussion?.occupe) || envois.length > 0,
    messages,
    /** Les messages du fil de l'ordinateur (les suivants, envoyés d'ici, n'y sont pas encore). */
    nbRecus: recus.length,
    file,
    commander,
    actions: travail.actions,
    plan: travail.plan,
    envoyer,
    arreter,
  };
}
