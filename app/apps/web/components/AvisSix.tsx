'use client';

/**
 * Envoyer un avis sur Six : une note de 1 à 5 étoiles et, si on veut, un message. L'avis arrive dans la table avis
 * (Supabase), avec le compte s'il est connecté et l'appareil (app de bureau, web, iPhone, Android).
 * Ouvert depuis le menu de l'icône de l'app de bureau (« Envoyer un avis ») ou à l'adresse /avis.
 */
import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { estBureau } from '@/lib/plateforme';
import { entetesCompte } from '@/lib/premium-client';
import { Icon } from './Icon';

const NOMS = ['Très déçu', 'Déçu', 'Correct', 'Bien', 'Excellent'];

function appareil(): 'bureau' | 'web' | 'ios' | 'android' {
  if (estBureau()) return 'bureau';
  const p = Capacitor.getPlatform();
  return p === 'ios' || p === 'android' ? p : 'web';
}

export function AvisSix() {
  const [note, setNote] = useState(0);
  const [survol, setSurvol] = useState(0);
  const [message, setMessage] = useState('');
  const [etat, setEtat] = useState<'saisie' | 'envoi' | 'merci'>('saisie');
  const [erreur, setErreur] = useState('');

  async function envoyer() {
    if (!note || etat === 'envoi') return;
    setEtat('envoi');
    setErreur('');
    try {
      const r = await fetch('/api/avis', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
        body: JSON.stringify({ note, message: message.trim(), plateforme: appareil() }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Votre avis n’a pas pu être envoyé.');
      }
      setEtat('merci');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Votre avis n’a pas pu être envoyé.');
      setEtat('saisie');
    }
  }

  if (etat === 'merci')
    return (
      <section className="avis-carte" aria-live="polite">
        <h1>Merci pour votre avis</h1>
        <p className="avis-aide">Nous lisons chaque avis pour améliorer Six.</p>
      </section>
    );

  const montree = survol || note;
  return (
    <section className="avis-carte">
      <h1>Votre avis sur Six</h1>
      <p className="avis-aide">Une note, et un message si vous voulez nous en dire plus.</p>
      <div className="avis-etoiles" role="radiogroup" aria-label="Note de 1 à 5 étoiles">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={note === n}
            aria-label={`${n} étoile${n > 1 ? 's' : ''} : ${NOMS[n - 1]}`}
            className={'avis-etoile' + (n <= montree ? ' pleine' : '')}
            onMouseEnter={() => setSurvol(n)}
            onMouseLeave={() => setSurvol(0)}
            onClick={() => setNote(n)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
            </svg>
          </button>
        ))}
        <span className="avis-nom">{montree ? NOMS[montree - 1] : ''}</span>
      </div>
      <label className="avis-label" htmlFor="avis-message">
        Message <span>(facultatif)</span>
      </label>
      <textarea
        id="avis-message"
        className="avis-message"
        rows={5}
        maxLength={2000}
        placeholder="Ce qui vous plaît, ce qui vous gêne, ce que vous aimeriez voir dans Six…"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      {erreur && (
        <p className="avis-erreur" role="alert">
          <Icon name="alert" size={15} stroke={2} /> {erreur}
        </p>
      )}
      <button
        type="button"
        className="btn primary avis-envoyer"
        disabled={!note || etat === 'envoi'}
        onClick={() => void envoyer()}
      >
        {etat === 'envoi' ? 'Envoi…' : 'Envoyer l’avis'}
      </button>
    </section>
  );
}
