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
    localStorage.setItem(cleHistorique(CLE), JSON.stringify(carnets.slice(0, CARNETS_MAX)));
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
function envoyerPlusTard(c: Carnet) {
  clearTimeout(envois.get(c.id));
  envois.set(
    c.id,
    setTimeout(() => {
      envois.delete(c.id);
      void (async () => {
        const k = await compte();
        if (!k) return;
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
  const autres = lireCarnetsLocaux().filter((x) => x.id !== c.id);
  const erreur = ecrire([c, ...autres]);
  if (!erreur) envoyerPlusTard(c);
  return erreur;
}

export function supprimerCarnet(id: string) {
  clearTimeout(envois.get(id));
  envois.delete(id);
  ecrire(lireCarnetsLocaux().filter((c) => c.id !== id));
  const effaces = lireEffaces();
  effaces.add(id);
  ecrireEffaces(effaces);
  void (async () => {
    const k = await compte();
    if (!k) return;
    const { error } = await k.sb.from(TABLE).delete().eq('user_id', k.id).eq('id', id);
    if (!error) {
      const restants = lireEffaces();
      restants.delete(id);
      ecrireEffaces(restants);
    }
  })();
}

export type EtatSync = 'local' | 'compte' | 'hors-ligne';

/**
 * Réunit les carnets de l'appareil et ceux du compte : chaque côté reçoit ce qui lui manque, la version la plus
 * récente d'un carnet gagne. Renvoie où sont gardés les carnets.
 */
export async function synchroniserCarnets(): Promise<EtatSync> {
  const k = await compte();
  if (!k) return 'local';
  try {
    const effaces = lireEffaces();
    // Effacements faits hors ligne : appliqués d'abord sur le compte.
    if (effaces.size) {
      const { error } = await k.sb
        .from(TABLE)
        .delete()
        .eq('user_id', k.id)
        .in('id', [...effaces]);
      if (!error) {
        const restants = lireEffaces();
        for (const id of effaces) restants.delete(id);
        ecrireEffaces(restants);
      }
    }
    const { data, error } = await k.sb
      .from(TABLE)
      .select('donnees')
      .eq('user_id', k.id)
      .limit(CARNETS_MAX);
    if (error) return 'hors-ligne';
    const distants = lireCarnets((data ?? []).map((l: { donnees: unknown }) => l.donnees));
    const locaux = lireCarnetsLocaux();
    const tous = fusionnerCarnets(locaux, distants, lireEffaces());
    ecrire(tous);
    const surCompte = new Map(distants.map((c) => [c.id, c.maj]));
    const aEnvoyer = tous.filter((c) => surCompte.get(c.id) !== c.maj);
    if (aEnvoyer.length)
      await k.sb
        .from(TABLE)
        .upsert(aEnvoyer.map((c) => ({ user_id: k.id, id: c.id, donnees: c, maj: c.maj })));
    return 'compte';
  } catch {
    return 'hors-ligne';
  }
}
