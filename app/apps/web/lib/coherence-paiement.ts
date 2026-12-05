/**
 * Contrôle anti-fraude avant tout achat par carte ou Mobile Money : le pays de la carte (donné par le
 * prestataire, d'après la banque émettrice), le pays de l'adresse réseau et le pays de l'adresse de facturation
 * doivent être cohérents.
 *  - carte et facturation de pays différents : refusé ;
 *  - réseau d'un autre pays que la carte et la facturation (voyage, VPN) : vérification renforcée (3-D Secure
 *    obligatoire, achat retenu jusqu'à la confirmation de la banque) ;
 *  - sinon : accepté.
 * Branché au moment de l'achat, dès que le prestataire de paiement est relié (voir SUIVI.md).
 */

export type Decision =
  | { verdict: 'ok' }
  | { verdict: 'verifier'; raison: string }
  | { verdict: 'refuser'; raison: string };

const pays = (v: string | null | undefined) => {
  const p = (v ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(p) && p !== 'XX' && p !== 'T1' ? p : null;
};

export function coherencePaiement(e: {
  paysCarte?: string | null;
  paysReseau?: string | null;
  paysFacturation?: string | null;
}): Decision {
  const carte = pays(e.paysCarte);
  const reseau = pays(e.paysReseau);
  const facturation = pays(e.paysFacturation);
  if (carte && facturation && carte !== facturation)
    return {
      verdict: 'refuser',
      raison:
        'Le pays de votre carte ne correspond pas à votre adresse de facturation. Vérifiez l’adresse ou utilisez une autre carte.',
    };
  const reference = carte ?? facturation;
  if (reseau && reference && reseau !== reference)
    return {
      verdict: 'verifier',
      raison:
        'Connexion depuis un autre pays : votre banque va vous demander de confirmer l’achat.',
    };
  if (!carte && !reseau)
    return { verdict: 'verifier', raison: 'Pays inconnu : confirmation de la banque demandée.' };
  return { verdict: 'ok' };
}

/**
 * Pays de l'adresse réseau, posé par l'hébergeur ou le CDN devant le serveur (jamais par le client) : lu
 * seulement si TRUST_PROXY est configuré, comme l'adresse elle-même.
 */
export function paysReseau(req: Request): string | null {
  if (!(Number(process.env.TRUST_PROXY || 0) > 0)) return null;
  return pays(
    req.headers.get('cf-ipcountry') ??
      req.headers.get('x-vercel-ip-country') ??
      req.headers.get('x-country-code'),
  );
}
