/**
 * Carnets de Six Reviso : toujours gardés sur l'appareil (par compte, comme l'historique), et copiés sur le compte
 * Supabase (table `carnets_reviso`, chacun ne voit que ses lignes) quand la personne est connectée. Sans connexion,
 * sans réseau ou si la table n'existe pas encore, tout continue sur l'appareil.
 */
import { cleHistorique } from './historique-compte';
import { supabase } from './supabase';
import { CARNETS_MAX, fusionnerCarnets, lireCarnets, type Carnet } from './reviso';

const CLE = 'six-reviso-carnets';
const CLE_EFFACES = 'six-reviso-effaces';
const EVENEMENT = 'six-reviso';
const TABLE = 'carnets_reviso';

function lireJson(cle: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(cleHistorique(cle)) ?? 'null');
  } catch {
    return null;
  }
}

export function lireCarnetsLocaux(): Carnet[] {
  if (typeof window === 'undefined') return [];
  return lireCarnets(lireJson(CLE)).sort((a, b) => Date.parse(b.maj) - Date.parse(a.maj));
}

function lireEffaces(): Set<string> {
  const v = lireJson(CLE_EFFACES);
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
}

function ecrireEffaces(ids: Set<string>) {
  try {
    localStorage.setItem(cleHistorique(CLE_EFFACES), JSON.stringify([...ids].slice(-200)));
  } catch {
    /* stockage plein ou bloqué */
  }
}

/** Écrit la liste ; renvoie une erreur lisible si l'appareil n'a plus de place. */
function ecrire(carnets: Carnet[]): string | null {
  try {
    localStorage.setItem(cleHistorique(CLE), JSON.stringify(carnets));
    window.dispatchEvent(new Event(EVENEMENT));
    return null;
  } catch {
    return 'L’appareil n’a plus de place pour ce carnet. Retirez un cours ou un ancien carnet.';
  }
}

export function ecouterCarnets(fn: () => void): () => void {
  const surStockage = (e: StorageEvent) => {
    if (e.key?.startsWith(CLE)) fn();
  };
  window.addEventListener(EVENEMENT, fn);
  window.addEventListener('storage', surStockage);
  return () => {
    window.removeEventListener(EVENEMENT, fn);
    window.removeEventListener('storage', surStockage);
  };
}

/* ---------- Compte ---------- */

async function compte() {
  const sb = await supabase();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    return id ? { sb, id } : null;
  } catch {
    return null;
  }
}

const envois = new Map<string, ReturnType<typeof setTimeout>>();

/** Copie un carnet sur le compte, une seconde après la dernière modification (un quiz fait beaucoup de petits pas). */
function envoyerPlusTard(id: string) {
  const cle = cleHistorique(CLE);
  const envoi = `${cle}:${id}`;
  clearTimeout(envois.get(envoi));
  envois.set(
    envoi,
    setTimeout(() => {
      envois.delete(envoi);
      void (async () => {
        const k = await compte();
        if (!k || cleHistorique(CLE) !== cle) return;
        const c = lireCarnetsLocaux().find((carnet) => carnet.id === id);
        if (!c) return;
        await k.sb
          .from(TABLE)
          .upsert({ user_id: k.id, id: c.id, donnees: c, maj: c.maj })
          .then(
            () => undefined,
            () => undefined,
          );
      })();
    }, 1000),
  );
}

/** Enregistre (ou ajoute) un carnet. */
export function sauverCarnet(c: Carnet): string | null {
  const carnets = lireCarnetsLocaux();
  const present = carnets.find((x) => x.id === c.id);
  if (present?.supprimeLe) return 'Ce carnet est dans la corbeille.';
  if (!present && carnets.filter((x) => !x.supprimeLe).length >= CARNETS_MAX)
    return 'La limite de carnets actifs est atteinte. Placez un carnet dans la corbeille.';
  return enregistrerCarnet(c, carnets);
}

function enregistrerCarnet(c: Carnet, carnets: Carnet[]): string | null {
  const autres = carnets.filter((x) => x.id !== c.id);
  const erreur = ecrire([c, ...autres]);
  if (!erreur) envoyerPlusTard(c.id);
  return erreur;
}

export function mettreEnCorbeille(id: string): string | null {
  const carnets = lireCarnetsLocaux();
  const carnet = carnets.find((c) => c.id === id);
  if (!carnet || carnet.supprimeLe) return null;
  const maj = new Date(Math.max(Date.now(), (Date.parse(carnet.maj) || 0) + 1)).toISOString();
  return enregistrerCarnet({ ...carnet, maj, supprimeLe: maj }, carnets);
}

export function restaurerCarnet(id: string): string | null {
  const carnets = lireCarnetsLocaux();
  const carnet = carnets.find((c) => c.id === id);
  if (!carnet?.supprimeLe) return null;
  if (carnets.filter((c) => !c.supprimeLe).length >= CARNETS_MAX)
    return 'La limite de carnets actifs est atteinte. Placez un carnet dans la corbeille.';
  const maj = new Date(Math.max(Date.now(), (Date.parse(carnet.maj) || 0) + 1)).toISOString();
  return enregistrerCarnet({ ...carnet, maj, supprimeLe: undefined }, carnets);
}

export type EtatSync = 'local' | 'compte' | 'hors-ligne';

/**
 * Réunit les carnets de l'appareil et ceux du compte : chaque côté reçoit ce qui lui manque, la version la plus
 * récente d'un carnet gagne. Renvoie où sont gardés les carnets.
 */
export async function synchroniserCarnets(): Promise<EtatSync> {
  const cle = cleHistorique(CLE);
  const k = await compte();
  if (!k || cleHistorique(CLE) !== cle) return 'local';
  try {
    const effaces = lireEffaces();
    // Effacements faits hors ligne : appliqués d'abord sur le compte.
    if (effaces.size) {
      const { error } = await k.sb
        .from(TABLE)
        .delete()
        .eq('user_id', k.id)
        .in('id', [...effaces]);
      if (cleHistorique(CLE) !== cle) return 'local';
      if (!error) {
        const restants = lireEffaces();
        for (const id of effaces) restants.delete(id);
        ecrireEffaces(restants);
      }
    }
    const distants: Carnet[] = [];
    const taillePage = CARNETS_MAX;
    for (let debut = 0; ; debut += taillePage) {
      const { data, error } = await k.sb
        .from(TABLE)
        .select('donnees')
        .eq('user_id', k.id)
        .order('id')
        .range(debut, debut + taillePage - 1);
      if (error) return 'hors-ligne';
      distants.push(...lireCarnets((data ?? []).map((l: { donnees: unknown }) => l.donnees)));
      if ((data?.length ?? 0) < taillePage) break;
    }
    if (cleHistorique(CLE) !== cle) return 'local';
    const locaux = lireCarnetsLocaux();
    const tous = fusionnerCarnets(locaux, distants, lireEffaces());
    const erreurLocale = ecrire(tous);
    if (erreurLocale) return 'hors-ligne';
    const surCompte = new Map(distants.map((c) => [c.id, c.maj]));
    const aEnvoyer = tous.filter((c) => surCompte.get(c.id) !== c.maj);
    for (let i = 0; i < aEnvoyer.length; i += taillePage) {
      const { error } = await k.sb
        .from(TABLE)
        .upsert(
          aEnvoyer
            .slice(i, i + taillePage)
            .map((c) => ({ user_id: k.id, id: c.id, donnees: c, maj: c.maj })),
        );
      if (error) return 'hors-ligne';
    }
    return 'compte';
  } catch {
    return 'hors-ligne';
  }
}
