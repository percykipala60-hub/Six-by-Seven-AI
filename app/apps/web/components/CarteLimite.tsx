'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FORFAITS, type ForfaitId } from '@/lib/forfaits';
import { lireEtatPremium } from '@/lib/premium-client';

/** Texte d'une limite atteinte (erreur du serveur) ou d'un arrêt de Six avant la limite (fin de tâche). */
export function parleDeLimite(texte: string | undefined): boolean {
  return Boolean(
    texte &&
    /atteint la limite (?:de cette session|de la semaine)|limite commune|limite d[’']utilisation est presque atteinte|plafond d[’']une seule tâche/i.test(
      texte,
    ),
  );
}

const SUIVANT: Partial<Record<ForfaitId, ForfaitId>> = {
  gratuit: 'plus',
  plus: 'ultra',
  ultra: 'ultraplus',
};

/**
 * Fin de session (ou de semaine) : Six propose toujours les deux façons de continuer, acheter des crédits
 * d'utilisation ou passer au forfait supérieur.
 */
export function CarteLimite() {
  const [forfait, setForfait] = useState<ForfaitId | null>(null);
  useEffect(() => {
    let vivant = true;
    void lireEtatPremium().then((e) => vivant && e?.usage && setForfait(e.usage.forfait));
    return () => {
      vivant = false;
    };
  }, []);
  const suivant = forfait ? SUIVANT[forfait] : 'plus';
  const nom = FORFAITS.find((f) => f.id === suivant)?.nom;
  return (
    <section className="carte-limite" aria-label="Continuer avec Six">
      <div>
        <b>Vous avez atteint votre limite</b>
        <p>
          Continuez tout de suite avec des crédits d’utilisation, ou passez à un forfait plus
          généreux.
        </p>
      </div>
      <div className="carte-limite-actions">
        <Link className="carte-limite-principal" href="/reglages?v=utilisation">
          Acheter des crédits
        </Link>
        {suivant && nom && (
          <Link className="carte-limite-second" href="/reglages?v=forfaits">
            Passer à {nom}
          </Link>
        )}
      </div>
    </section>
  );
}
