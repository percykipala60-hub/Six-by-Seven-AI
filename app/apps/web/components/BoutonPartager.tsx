'use client';

import { useState } from 'react';
import { Icon } from './Icon';
import { partagerDiscussion } from '@/lib/cloud';
import type { ChatMessage } from '@/lib/types';

/**
 * Partager la discussion (gratuit, 03/12) : crée le lien, ouvre le partage du téléphone, ou copie le lien ; le
 * bouton le dit lui-même (pas de bandeau). Le lien est en direct : il suit les nouvelles réponses (SevenChat).
 */
export function BoutonPartager({
  titre,
  messages,
  discussion,
  onErreur,
}: {
  titre: string;
  /** Identifiant de la discussion : un seul lien par discussion, mis à jour en direct. */
  discussion?: string;
  messages: ChatMessage[];
  onErreur: (message: string) => void;
}) {
  const [etat, setEtat] = useState<'pret' | 'envoi' | 'copie'>('pret');

  const partager = async () => {
    if (etat === 'envoi') return;
    setEtat('envoi');
    const r = await partagerDiscussion(titre, messages, discussion);
    if ('erreur' in r) {
      setEtat('pret');
      onErreur(r.erreur);
      return;
    }
    const tactile = window.matchMedia('(pointer: coarse)').matches;
    if (tactile && navigator.share) {
      await navigator.share({ title: titre, url: r.lien }).catch(() => {});
      setEtat('pret');
      return;
    }
    await navigator.clipboard?.writeText(r.lien).catch(() => {});
    setEtat('copie');
    setTimeout(() => setEtat('pret'), 2500);
  };

  const libelle =
    etat === 'copie'
      ? 'Lien copié (il suit la discussion en direct)'
      : etat === 'envoi'
        ? 'Partage…'
        : 'Partager la discussion';
  return (
    <button
      type="button"
      className="volet-bouton"
      aria-label={libelle}
      title={libelle}
      disabled={!messages.length}
      onClick={() => void partager()}
    >
      <Icon name={etat === 'copie' ? 'check' : 'partager'} size={18} stroke={1.8} />
    </button>
  );
}
