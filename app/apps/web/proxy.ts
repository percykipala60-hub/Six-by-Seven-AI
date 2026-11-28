import { NextResponse, type NextRequest } from 'next/server';

/**
 * Liens de partage et de remote ouverts sur un téléphone Android, dans le navigateur : on essaie d'abord l'app Six.
 * Le lien intent:// ouvre l'app si elle est installée ; sinon le navigateur revient tout seul sur la même page
 * (browser_fallback_url, avec ?web=1 pour ne pas boucler). Sur iPhone, ce sont les liens universels qui s'en chargent
 * (/.well-known/apple-app-site-association). Rien ne change dans l'app elle-même (WebView : « ; wv) ») ni ailleurs.
 */
export function proxy(req: NextRequest) {
  const ua = req.headers.get('user-agent') ?? '';
  const url = req.nextUrl;
  if (!/Android/i.test(ua) || /; wv\)/.test(ua) || url.searchParams.has('web'))
    return NextResponse.next();
  if (req.method !== 'GET' || req.headers.get('purpose') === 'prefetch') return NextResponse.next();

  const publique = new URL(
    url.pathname + url.search,
    `https://${req.headers.get('host') ?? url.host}`,
  );
  const retour = new URL(publique);
  retour.searchParams.set('web', '1');
  const intention =
    `intent://${publique.host}${publique.pathname}${publique.search}` +
    `#Intent;scheme=https;package=com.sevenai.six;S.browser_fallback_url=${encodeURIComponent(retour.toString())};end`;
  return NextResponse.redirect(intention, 302);
}

export const config = {
  matcher: ['/remote/:id+', '/partage/:id+'],
};
