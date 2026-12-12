'use client';

import { entetesCompte } from './premium-client';
import { plateforme } from './plateforme';
import { identifiantAppareil } from './securite';
import { nomPropre } from './nom-appareil';

/**
 * Appareils connectés au compte (Réglages → Appareils connectés) :
 * - la liste vient du serveur (chaque connexion enregistre son appareil, voir lib/securite.ts) ;
 * - tous les appareils sont égaux : chacun peut retirer un AUTRE appareil (code à 6 chiffres par e-mail, plus le
 *   mot de passe du compte s'il en a un) ; un appareil ne se retire pas lui-même, il se déconnecte ;
 * - « Associer un appareil » ouvre le scanner de code QR, seulement sur téléphone (un PC n'a pas de caméra
 *   tournée vers l'écran d'un autre appareil : on y affiche le code, on ne le scanne pas).
 */

export type Appareil = {
  appareil: string;
  nom: string;
  methode: string;
  cree_le: string;
  derniere_connexion: string;
  connecte: boolean;
  /** Dernière fois que cet appareil a parlé à Six (ou s'est signalé, pour un ordinateur). */
  vu?: string;
  /** Jetons utilisés par cet appareil ce mois-ci, sur le forfait unique du compte. */
  jetons?: number;
  /** Cet appareil-ci peut le retirer (tous les autres appareils connectés : ils sont égaux). */
  retirable?: boolean;
};

export type Retrait = { quand: string; cibles: string[]; depuis: string };

export type ListeAppareils =
  | { appareils: Appareil[]; cetAppareil: string; reconnu: boolean; retraits: Retrait[] }
  | { erreur: string };

async function lireErreur(r: Response, defaut: string): Promise<string> {
  const d = (await r.json().catch(() => ({}))) as { error?: string };
  return d.error ?? defaut;
}

const ici = () => `appareil=${encodeURIComponent(identifiantAppareil())}`;

export async function lireAppareils(): Promise<ListeAppareils> {
  try {
    const r = await fetch(`/api/compte/appareils?${ici()}`, {
      headers: await entetesCompte(),
      cache: 'no-store',
    });
    if (!r.ok) return { erreur: await lireErreur(r, 'La liste des appareils est indisponible.') };
    const d = (await r.json()) as {
      appareils?: Appareil[];
      moi?: string | null;
      retraits?: Retrait[];
    };
    return {
      appareils: d.appareils ?? [],
      cetAppareil: identifiantAppareil(),
      reconnu: Boolean(d.moi),
      retraits: d.retraits ?? [],
    };
  } catch {
    return { erreur: 'La liste des appareils est indisponible (hors ligne ?).' };
  }
}

/** Quels appareils retirer : un seul, ou tous les autres. */
export type CibleRetrait = { cible: string } | { tous: true };

async function demanderRetrait(
  corps: Record<string, unknown>,
  defaut: string,
): Promise<{ ok: true; motDePasse?: boolean } | { erreur: string }> {
  try {
    const r = await fetch(`/api/compte/appareils?${ici()}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify(corps),
    });
    if (!r.ok) return { erreur: await lireErreur(r, defaut) };
    const d = (await r.json().catch(() => ({}))) as { motDePasse?: boolean };
    return { ok: true, motDePasse: d.motDePasse === true };
  } catch {
    return { erreur: `${defaut} (hors ligne ?)` };
  }
}

/** Étape 1 : envoie un code à 6 chiffres à l'adresse du compte. Dit si le mot de passe sera aussi demandé. */
export function envoyerCodeRetrait(c: CibleRetrait) {
  return demanderRetrait({ action: 'code', ...c }, 'Le code n’a pas pu être envoyé.');
}

/** Étape 2 : retire l'appareil (ou tous les autres) avec le code reçu et, s'il le faut, le mot de passe. */
export function retirerAppareil(c: CibleRetrait, code: string, motDePasse?: string) {
  return demanderRetrait(
    { action: 'retirer', ...c, code, ...(motDePasse ? { motDePasse } : {}) },
    'Le retrait de l’appareil est impossible.',
  );
}

/** Les appareils à montrer : ceux encore connectés, cet appareil en premier. */
export function trierAppareils(liste: Appareil[], cetAppareil: string): Appareil[] {
  return liste
    .filter((a) => a.connecte || a.appareil === cetAppareil)
    .sort(
      (a, b) =>
        Number(b.appareil === cetAppareil) - Number(a.appareil === cetAppareil) ||
        Date.parse(b.vu ?? b.derniere_connexion) - Date.parse(a.vu ?? a.derniere_connexion),
    );
}

/**
 * Noms distincts quand deux appareils portent le même (« Windows · App de bureau Six » deux fois) : on ajoute
 * la date de première connexion, puis, au besoin, les 4 derniers caractères de l'identifiant.
 */
export function nomsDistincts<T extends { appareil: string; nom: string; cree_le?: string }>(
  liste: T[],
): Map<string, string> {
  const parNom = new Map<string, T[]>();
  for (const brut of liste) {
    const a = { ...brut, nom: nomPropre(brut.nom || 'Appareil') };
    parNom.set(a.nom, [...(parNom.get(a.nom) ?? []), a]);
  }
  const r = new Map<string, string>();
  for (const [nom, groupe] of parNom) {
    if (groupe.length === 1) {
      r.set(groupe[0].appareil, nom);
      continue;
    }
    const jour = (a: T) =>
      a.cree_le && !Number.isNaN(Date.parse(a.cree_le))
        ? new Date(a.cree_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
        : '';
    const jours = groupe.map(jour);
    for (const a of groupe) {
      const j = jour(a);
      const unique = j && jours.filter((x) => x === j).length === 1;
      r.set(a.appareil, `${nom} (${unique ? `depuis le ${j}` : `n° ${a.appareil.slice(-4)}`})`);
    }
  }
  return r;
}

/** En ligne : vu il y a moins de 2 minutes. */
export const EN_LIGNE_MS = 120_000;
export function enLigne(vu: string | undefined, maintenant = Date.now()): boolean {
  const t = vu ? Date.parse(vu) : NaN;
  return !Number.isNaN(t) && maintenant - t < EN_LIGNE_MS;
}

/** « En ligne » ou « Vu pour la dernière fois aujourd’hui, 14:05 ». */
export function presence(vu: string | undefined, maintenant = new Date()): string {
  if (enLigne(vu, maintenant.getTime())) return 'En ligne';
  const d = vu ? dateConnexion(vu, maintenant) : '';
  return d ? `Vu pour la dernière fois ${d.charAt(0).toLowerCase()}${d.slice(1)}` : 'Hors ligne';
}

const format = new Intl.NumberFormat('fr-FR');
export const formatJetons = (n: number) => `${format.format(n)} jeton${n > 1 ? 's' : ''}`;

/** Téléphone (app iPhone ou Android, ou navigateur d'un téléphone) : seul endroit où l'on scanne un code QR. */
export async function estTelephone(): Promise<boolean> {
  const p = await plateforme();
  if (p === 'ios' || p === 'android') return true;
  if (p === 'bureau' || typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches &&
    Math.min(window.screen.width, window.screen.height) < 768
  );
}

/** « Aujourd'hui, 14:05 », « Hier, 09:12 », « 23 nov., 16:11 ». */
export function dateConnexion(iso: string, maintenant = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const jour = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((jour(maintenant) - jour(d)) / 86_400_000);
  if (ecart === 0) return `Aujourd’hui, ${heure}`;
  if (ecart === 1) return `Hier, ${heure}`;
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${heure}`;
}
