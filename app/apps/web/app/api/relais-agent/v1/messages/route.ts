import { appelant } from '@/lib/premium';
import { autoriserDemande, depenserCredits, noterUsage } from '@/lib/credits';
import { fail, rateLimited } from '@/lib/http';
import {
  ANTHROPIC,
  LecteurUsage,
  continueAvecOutils,
  corpsExecutant,
  coutAppel,
  erreurDeNotreCote,
  executantPour,
  modelePermis,
} from '@/lib/relais-agent';

/**
 * Relais du moteur d'agent de l'app de bureau vers Claude (voir lib/relais-agent.ts). Jeton du compte Six en
 * « Authorization: Bearer » (pas de cookie : rien à craindre d'un autre site), clé Anthropic seulement ici.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 600;

const TAILLE_MAX = 30_000_000; // une longue session d'agent avec des images
const ENTETES_TRANSMIS = ['anthropic-version', 'anthropic-beta'];
const ENTETES_RENDUS = [
  'content-type',
  'retry-after',
  'x-should-retry',
  'request-id',
  'anthropic-ratelimit-unified-status',
  'anthropic-ratelimit-unified-reset',
];

/** L'app de bureau vérifie que le relais existe et peut servir (sinon elle garde l'agent en ligne). */
export function GET() {
  return Response.json(
    { disponible: Boolean(process.env.ANTHROPIC_API_KEY) },
    { headers: { 'cache-control': 'no-store' } },
  );
}

export async function POST(req: Request) {
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle) return fail(503, 'Le moteur d’agent n’est pas disponible sur ce serveur.');
  const a = await appelant(req);
  if (!a.utilisateur) return fail(401, 'Connectez-vous à votre compte Six.');
  // Seau large : un agent enchaîne beaucoup d'appels courts (compté par compte connecté).
  if (await rateLimited(req, 'leger').catch(() => false))
    return fail(429, 'Trop de demandes. Attendez une minute.');
  const acces = await autoriserDemande(a);
  if (!acces.ok) return fail(402, acces.message);

  const annoncee = Number(req.headers.get('content-length') ?? 0);
  if (annoncee > TAILLE_MAX) return fail(413, 'Demande trop volumineuse.');
  let corps: Record<string, unknown>;
  try {
    const texte = await req.text();
    if (texte.length > TAILLE_MAX) return fail(413, 'Demande trop volumineuse.');
    corps = JSON.parse(texte) as Record<string, unknown>;
  } catch {
    return fail(400, 'Demande illisible.');
  }
  // Compte gratuit : le modèle léger, quel que soit celui demandé (Vénus et Pluton sont pour les forfaits payants).
  const modele =
    a.forfait !== 'gratuit'
      ? modelePermis(corps.model, (n) => process.env[n])
      : process.env.CLAUDE_MODEL_REDACTION_GRATUIT || 'claude-haiku-5-5';
  corps.model = modele;

  const entetes: Record<string, string> = {
    'content-type': 'application/json',
    'x-api-key': cle,
  };
  for (const n of ENTETES_TRANSMIS) {
    const v = req.headers.get(n);
    if (v) entetes[n] = v;
  }
  entetes['anthropic-version'] ??= '2023-06-01';
  const requete = new URL(req.url);

  const effortDe = (m: string) =>
    m === modele
      ? String((corps.output_config as { effort?: unknown } | undefined)?.effort ?? 'défaut')
      : 'low';
  const compter = (m: string, u: Parameters<typeof coutAppel>[1]) => {
    const cout = coutAppel(m, u);
    // Journal technique (nombres seulement) : voir ce que coûte chaque étape du moteur de l'ordinateur.
    console.info(
      `[relais] ${m} (effort ${effortDe(m)}) : entrée ${u.input_tokens ?? 0}, cache écrit ${u.cache_creation_input_tokens ?? 0}, cache lu ${u.cache_read_input_tokens ?? 0}, sortie ${u.output_tokens ?? 0}, coût ${cout.toFixed(2)} m$`,
    );
    if (!(cout > 0)) return;
    void (
      acces.credits && a.utilisateur ? depenserCredits(a.utilisateur.id, cout) : noterUsage(a, cout)
    ).catch(() => {});
  };

  // Gestes mécaniques (écran, clics, saisie, listes de fichiers) : un petit modèle les exécute, le modèle choisi
  // garde le plan et la réponse (lib/relais-agent.ts → executantPour). Réponse lue en entier avant d'être rendue :
  // s'il veut finir ou échoue, l'étape est refaite par le modèle choisi, sans que le moteur le voie.
  const executant = executantPour(corps, modele, (n) => process.env[n]);
  if (executant) {
    try {
      const re = await fetch(`${ANTHROPIC}/v1/messages${requete.search}`, {
        method: 'POST',
        headers: entetes,
        body: JSON.stringify(corpsExecutant(corps, executant)),
        signal: req.signal,
      });
      const texte = await re.text();
      if (re.ok) {
        const lecteur = new LecteurUsage();
        lecteur.lire(`${texte}\n`);
        let usage = lecteur.usage;
        if (texte.trimStart().startsWith('{')) {
          try {
            usage = (JSON.parse(texte) as { usage?: typeof usage }).usage ?? {};
          } catch {
            /* rien à compter */
          }
        }
        compter(executant, usage);
        if (continueAvecOutils(texte)) {
          const rendus = new Headers();
          for (const n of ENTETES_RENDUS) {
            const v = re.headers.get(n);
            if (v) rendus.set(n, v);
          }
          return new Response(texte, { status: re.status, headers: rendus });
        }
        console.info(`[relais] ${executant} voulait finir : étape rendue à ${modele}`);
      } else {
        console.info(`[relais] exécutant refusé (${re.status}) : étape rendue à ${modele}`);
      }
    } catch {
      if (req.signal.aborted) return fail(499, 'Demande annulée.');
    }
  }

  let r: Response;
  try {
    r = await fetch(`${ANTHROPIC}/v1/messages${requete.search}`, {
      method: 'POST',
      headers: entetes,
      body: JSON.stringify(corps),
      signal: req.signal,
    });
  } catch {
    return fail(502, 'Claude est injoignable pour le moment.');
  }
  const rendus = new Headers();
  for (const n of ENTETES_RENDUS) {
    const v = r.headers.get(n);
    if (v) rendus.set(n, v);
  }
  // Erreur d'Anthropic : rendue telle quelle (le moteur reconnaît ses messages pour réessayer), sauf un refus qui vient
  // de notre côté (crédit du compte API, clé) : une phrase claire, et une trace pour nous.
  if (!r.ok || !r.body) {
    const texte = await r.text();
    const notreCote = erreurDeNotreCote(r.status, texte);
    if (!notreCote) return new Response(texte, { status: r.status, headers: rendus });
    console.error(
      `[relais-agent] refus d'Anthropic (${r.status}) : crédit ou clé du compte API à vérifier`,
    );
    return Response.json(
      { type: 'error', error: { type: 'invalid_request_error', message: notreCote } },
      { status: 400 },
    );
  }

  // Réponse sans flux : l'usage est dans le JSON.
  if (!(r.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const texte = await r.text();
    try {
      compter(
        modele,
        (JSON.parse(texte) as { usage?: Parameters<typeof coutAppel>[1] }).usage ?? {},
      );
    } catch {
      /* rien à compter */
    }
    return new Response(texte, { status: r.status, headers: rendus });
  }

  // Flux : transmis morceau par morceau, l'usage lu au passage puis compté à la fin (même si le flux est coupé).
  const lecteur = new LecteurUsage();
  const decodeur = new TextDecoder();
  const source = r.body.getReader();
  let compte = false;
  const finir = () => {
    if (compte) return;
    compte = true;
    compter(modele, lecteur.usage);
  };
  const flux = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const { done, value } = await source.read();
        if (done) {
          finir();
          c.close();
          return;
        }
        lecteur.lire(decodeur.decode(value, { stream: true }));
        c.enqueue(value);
      } catch (e) {
        finir();
        c.error(e);
      }
    },
    cancel() {
      finir();
      void source.cancel().catch(() => {});
    },
  });
  return new Response(flux, { status: r.status, headers: rendus });
}
