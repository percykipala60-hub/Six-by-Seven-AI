'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FORFAITS, dans, type EtatUsage, type ForfaitId } from '@/lib/forfaits';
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
  const [usage, setUsage] = useState<EtatUsage | null>(null);
  useEffect(() => {
    let vivant = true;
    void lireEtatPremium().then((e) => vivant && e?.usage && setUsage(e.usage));
    return () => {
      vivant = false;
    };
  }, []);
  const forfait = usage?.forfait ?? null;
  const suivant = forfait ? SUIVANT[forfait] : 'plus';
  const nom = FORFAITS.find((f) => f.id === suivant)?.nom;
  // Quand Six reprend sans rien payer : fin de la session (5 h) ou de la semaine, la plus proche qui bloque.
  const semainePleine = (usage?.semaine.part ?? 0) >= 100;
  const fin = semainePleine ? usage?.semaine.fin : (usage?.session.fin ?? usage?.semaine.fin);
  return (
    <section className="carte-limite" aria-label="Continuer avec Six">
      <span className="carte-limite-icone" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            strokeOpacity=".25"
            strokeWidth="2.4"
          />
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="56.5"
            transform="rotate(-90 12 12)"
          />
          <path
            d="M12 7.5v5l3 1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <b>Limite {semainePleine ? 'de la semaine' : 'de la session'} atteinte</b>
      <p>
        {fin ? <>Six reprend {dans(fin)}. </> : null}
        Pour continuer maintenant, ajoutez des crédits ou passez à un forfait plus généreux.
      </p>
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
