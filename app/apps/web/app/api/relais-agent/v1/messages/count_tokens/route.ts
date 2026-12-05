import { appelant } from '@/lib/premium';
import { fail, rateLimited } from '@/lib/http';
import { ANTHROPIC, modelePermis } from '@/lib/relais-agent';

/** Compte de jetons pour le moteur d'agent (gratuit chez Anthropic : rien à compter sur le forfait). */
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle) return fail(503, 'Indisponible.');
  const a = await appelant(req);
  if (!a.utilisateur) return fail(401, 'Connectez-vous à votre compte Six.');
  if (await rateLimited(req, 'leger').catch(() => false)) return fail(429, 'Trop de demandes.');
  let corps: Record<string, unknown>;
  try {
    corps = JSON.parse(await req.text()) as Record<string, unknown>;
  } catch {
    return fail(400, 'Demande illisible.');
  }
  corps.model = modelePermis(corps.model, (n) => process.env[n]);
  const entetes: Record<string, string> = {
    'content-type': 'application/json',
    'x-api-key': cle,
    'anthropic-version': req.headers.get('anthropic-version') ?? '2023-06-01',
  };
  const beta = req.headers.get('anthropic-beta');
  if (beta) entetes['anthropic-beta'] = beta;
  const r = await fetch(`${ANTHROPIC}/v1/messages/count_tokens`, {
    method: 'POST',
    headers: entetes,
    body: JSON.stringify(corps),
  }).catch(() => null);
  if (!r) return fail(502, 'Claude est injoignable pour le moment.');
  return new Response(await r.text(), {
    status: r.status,
    headers: { 'content-type': r.headers.get('content-type') ?? 'application/json' },
  });
}
