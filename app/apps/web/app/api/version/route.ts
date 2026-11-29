import { NextResponse } from 'next/server';

/**
 * Version déployée (commit Git, donnée au déploiement par SIX_VERSION). Sert à la mise à jour automatique des
 * copies locales : elles ne prennent que ce qui tourne déjà en ligne et répond (voir scripts/maj-auto-locale.ps1).
 * Aucune donnée privée : seulement le numéro de version.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json(
    { commit: process.env.SIX_VERSION || null, ok: true },
    { headers: { 'cache-control': 'no-store' } },
  );
}
