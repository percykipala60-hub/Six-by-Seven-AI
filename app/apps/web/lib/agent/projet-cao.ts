/**
 * Objet complexe demandé (« fais un drone S500 ») : le chef ne bricole pas une pièce au hasard (plan du 29/11).
 *  1) le CHERCHEUR trouve ce qu'est l'objet (recherche web, lecture des meilleures pages) ;
 *  2) le CHEF le découpe en pièces simples que le modélisateur sait construire, avec leurs cotes en mm ;
 *  3) le plan est MONTRÉ à la personne, qui le valide (« oui ») ou le corrige — rien n'est construit avant ;
 *  4) chaque pièce est construite dans SolidWorks, mesurée et vérifiée (lib/agent/cao.ts), puis Six résume.
 * Les messages de plan et de résultat sont écrits par Six (pas de modèle de langage pour les annoncer).
 */
import { intentionCao, modeliser, nomObjet, type PieceConstruite } from './cao';
import { lirePage } from './outils';

type Env = (n: string) => string | undefined;

export type PieceDuPlan = { nom: string; quantite: number; demande: string };
export type PlanObjet = { objet: string; resume: string; sources: string[]; pieces: PieceDuPlan[] };

const MARQUE_PLAN = 'Plan de pièces (à valider)';
const UA = 'Mozilla/5.0 (compatible; Six/1.0; assistant de recherche)';

/** Recherche web (DuckDuckGo, version HTML sans clé) : les premières adresses de résultats. */
export async function rechercherWeb(requete: string, n = 4): Promise<string[]> {
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(requete)}`, {
      headers: { 'user-agent': UA, accept: 'text/html' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return [];
    const html = await r.text();
    const liens = [...html.matchAll(/class="result__a"[^>]*href="([^"]+)"/g)]
      .map((m) => {
        const brut = m[1].replace(/&amp;/g, '&');
        const u = /[?&]uddg=([^&]+)/.exec(brut)?.[1];
        return u ? decodeURIComponent(u) : brut.startsWith('http') ? brut : '';
      })
      .filter(
        (u) => u.startsWith('https://') && !/duckduckgo\.com|youtube\.com|facebook\.com/.test(u),
      );
    return [...new Set(liens)].slice(0, n);
  } catch {
    return [];
  }
}

/** Le chercheur : ce qu'est l'objet, d'après les meilleures pages trouvées. */
export async function chercher(objet: string): Promise<{ notes: string; sources: string[] }> {
  const liens = await rechercherWeb(`${objet} dimensions caractéristiques`);
  const pages = await Promise.all(
    liens.slice(0, 3).map(async (u) => ({ u, t: await lirePage(u).catch(() => '') })),
  );
  const lues = pages.filter(
    (p) => p.t && !/^(Adresse refusée|Page injoignable|La page a répondu)/.test(p.t),
  );
  return {
    notes: lues.map((p) => p.t.slice(0, 2500)).join('\n\n---\n\n'),
    sources: lues.map((p) => p.u),
  };
}

/** Le chef découpe l'objet en pièces simples (JSON strict), à partir des notes du chercheur. */
async function decouper(
  demande: string,
  notes: string,
  env: Env,
  appeler: typeof fetch,
): Promise<{ resume: string; pieces: PieceDuPlan[] } | null> {
  const modele = env('IA_LOCALE_MODELE_CHEF') || env('IA_LOCALE_MODELE');
  if (!modele) return null;
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const consigne =
    "Tu es le chef de Six. Découpe l'objet demandé en PIÈCES SIMPLES que le modélisateur sait construire " +
    '(plaques percées, blocs, tubes, cylindres, équerres, profilés en T ou U, poches, bossages, sphères, cônes). ' +
    'Appuie-toi sur les notes de recherche (dimensions réelles) ; si une cote manque, choisis-en une réaliste. ' +
    'Toutes les cotes en mm. 8 pièces au plus (une seule ligne par pièce identique, avec sa quantité). ' +
    'Réponds UNIQUEMENT en JSON : {"resume": "ce qu\'est l\'objet en 1 phrase", "pieces": [{"nom": "...", ' +
    '"quantite": 1, "demande": "Fais une plaque de 200 x 200 x 2 mm percée de 4 trous de 3 mm aux coins"}]}. ' +
    'Chaque « demande » commence par « Fais » et donne TOUTES les cotes.';
  try {
    const r = await appeler(`${base}/api/chat`, {
      method: 'POST',
      signal: AbortSignal.timeout(120_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: modele,
        stream: false,
        think: false,
        keep_alive: env('IA_LOCALE_GARDER') || '30m',
        options: { num_predict: 1500, temperature: 0 },
        messages: [
          { role: 'system', content: consigne },
          {
            role: 'user',
            content: `Objet demandé : ${demande}\n\nNotes de recherche :\n${notes.slice(0, 7000) || '(aucune trouvée)'}`,
          },
        ],
      }),
    });
    if (!r.ok) return null;
    const texte = ((await r.json()) as { message?: { content?: string } }).message?.content ?? '';
    const debut = texte.indexOf('{');
    const fin = texte.lastIndexOf('}');
    if (debut < 0 || fin <= debut) return null;
    const d = JSON.parse(texte.slice(debut, fin + 1)) as { resume?: unknown; pieces?: unknown };
    const pieces = (Array.isArray(d.pieces) ? d.pieces : [])
      .map((p) => p as { nom?: unknown; quantite?: unknown; demande?: unknown })
      .map((p) => ({
        nom: String(p.nom ?? '')
          .trim()
          .slice(0, 80),
        quantite: Math.max(1, Math.min(50, Math.round(Number(p.quantite) || 1))),
        demande: String(p.demande ?? '')
          .trim()
          .slice(0, 300),
      }))
      // Seulement des pièces que le modélisateur sait vraiment construire, avec leurs cotes.
      .filter((p) => p.nom && intentionCao(p.demande) === 'construire')
      .slice(0, 8);
    return pieces.length
      ? {
          resume: String(d.resume ?? '')
            .trim()
            .slice(0, 300),
          pieces,
        }
      : null;
  } catch {
    return null;
  }
}

/** Étapes 1 et 2 : chercher puis découper. Null si rien d'utilisable. */
export async function planifierObjet(
  demande: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<PlanObjet | null> {
  const objet = nomObjet(demande);
  const { notes, sources } = await chercher(objet || demande);
  const d = await decouper(demande, notes, env, appeler);
  return d ? { objet: objet || demande, resume: d.resume, sources, pieces: d.pieces } : null;
}

/** Le plan montré à la personne (écrit par Six, format relu par planAConfirmer). */
export function messagePlan(p: PlanObjet): string {
  const lignes = p.pieces
    .map((x, i) => `${i + 1}. ${x.nom} (×${x.quantite}) : ${x.demande}`)
    .join('\n');
  return (
    `Je ne peux pas construire « ${p.objet} » d'un seul bloc : c'est un objet en plusieurs pièces. ` +
    (p.sources.length
      ? `Voici ce que mon chercheur a trouvé${p.resume ? ` : ${p.resume}` : '.'}\nSources : ${p.sources.join(' · ')}\n\n`
      : `Je n'ai rien trouvé en ligne : le découpage vient de mes connaissances, vérifiez les cotes.${p.resume ? ` ${p.resume}` : ''}\n\n`) +
    `${MARQUE_PLAN} :\n${lignes}\n\n` +
    'Répondez « oui » pour que je construise ces pièces une par une dans SolidWorks (chacune mesurée et vérifiée), ' +
    'ou corrigez la liste. Je ne construis rien avant votre accord. L’assemblage des pièces viendra ensuite.'
  );
}

/** « oui » juste après un plan : les pièces à construire (relues dans le message du plan). */
export function planAConfirmer(
  messages: { role: string; content: string }[],
  question: string,
): PieceDuPlan[] | null {
  if (
    !/^\s*(oui|ok|d['’]accord|vas[- ]y|go|construis(-les)?|lance|c['’]est bon|valide)\b/i.test(
      question,
    )
  )
    return null;
  const avant = messages
    .slice(0, -1)
    .reverse()
    .find((m) => m.role === 'assistant');
  if (!avant || !avant.content.includes(MARQUE_PLAN)) return null;
  const pieces = [...avant.content.matchAll(/^\d+\.\s+(.+?)\s+\(×(\d+)\)\s+:\s+(.+)$/gm)].map(
    (m) => ({
      nom: m[1],
      quantite: Number(m[2]),
      demande: m[3].trim(),
    }),
  );
  return pieces.length ? pieces : null;
}

/** Étape 4 : construire chaque pièce (une fois chacune ; la quantité est rappelée). */
export async function construirePlan(
  pieces: PieceDuPlan[],
  env: Env,
  dossier?: string,
): Promise<{ piece: PieceDuPlan; resultat: PieceConstruite | null }[]> {
  const sortie = [];
  for (const piece of pieces)
    sortie.push({ piece, resultat: await modeliser(piece.demande, env, dossier) });
  return sortie;
}

const fr = (n: number | null | undefined) =>
  typeof n === 'number' ? n.toLocaleString('fr-FR', { maximumFractionDigits: 3 }) : '?';

/** Le bilan, écrit à partir des mesures réelles de chaque pièce. */
export function messageConstruction(
  r: { piece: PieceDuPlan; resultat: PieceConstruite | null }[],
): string {
  const ok = r.filter((x) => x.resultat?.resultat.ok && x.resultat.conforme !== false).length;
  const lignes = r.map(({ piece, resultat }, i) => {
    const m = resultat?.resultat;
    if (!m) return `${i + 1}. ${piece.nom} : non construite (SolidWorks indisponible).`;
    if (!m.ok) return `${i + 1}. ${piece.nom} : échec (${m.erreur ?? 'erreur inconnue'}).`;
    const etat = resultat.conforme === false ? ' — ne correspond pas exactement à la demande' : '';
    return (
      `${i + 1}. ${piece.nom} (×${piece.quantite}) : ${m.boite_mm?.map(fr).join(' × ')} mm, ` +
      `${fr(m.volume_cm3)} cm³${etat}.`
    );
  });
  const dossier = r.find((x) => x.resultat)?.resultat?.dossier;
  return (
    `${ok} pièce${ok > 1 ? 's' : ''} sur ${r.length} construite${ok > 1 ? 's' : ''} et vérifiée${ok > 1 ? 's' : ''} dans SolidWorks :\n` +
    `${lignes.join('\n')}` +
    (dossier ? `\n\nFichiers enregistrés dans « ${dossier} ». ` : '\n\n') +
    'Les pièces identiques (×2, ×4…) sont construites une fois : il suffit de les répéter à l’assemblage.'
  );
}

/**
 * Les spécialistes se concertent sans redemander à la personne : le chercheur s'informe, le chef découpe, le
 * modélisateur construit chaque pièce, puis Six fait un seul bilan (sources, cotes choisies, mesures réelles).
 */
export async function concevoirEtConstruire(
  demande: string,
  env: Env,
  dossier?: string,
): Promise<string | null> {
  const plan = await planifierObjet(demande, env);
  if (!plan || !plan.pieces.length) return null;
  const faites = await construirePlan(plan.pieces, env, dossier);
  const origine = plan.sources.length
    ? `Mon chercheur s'est renseigné${plan.resume ? ` : ${plan.resume}` : '.'}\nSources : ${plan.sources.join(' · ')}`
    : `Je n'ai rien trouvé en ligne : les cotes viennent de mes connaissances, vérifiez-les.${plan.resume ? ` ${plan.resume}` : ''}`;
  return `${origine}\n\nJ'ai découpé « ${plan.objet} » en ${plan.pieces.length} pièce(s) aux cotes courantes et je les ai construites :\n\n${messageConstruction(faites)}`;
}
