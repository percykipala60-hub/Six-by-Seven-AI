'use client';

import { useState } from 'react';
import { Icon } from './Icon';
import { entetesCompte } from '@/lib/premium-client';
import { lireBrouillon, titreDocument, type Brouillon } from '@/lib/google-outils';

/**
 * Cartes Google dans une réponse de Six (comme un brouillon prêt à partir) :
 * - « brouillon-gmail » : À, Objet, message ; la personne relit, modifie (crayon), puis envoie depuis SON Gmail ;
 * - « google-doc » / « google-slides » : la personne crée le document ou la présentation dans SON Drive.
 * Rien ne part sans son clic. Si Google n'est pas encore relié, la carte propose de le relier puis revient ici.
 */
export { LANGUES_GOOGLE } from '@/lib/google-outils';

type Etat = { attente?: boolean; erreur?: string; fait?: string; lien?: string; relier?: boolean };

async function appeler(corps: Record<string, string>): Promise<Etat & { envoye?: boolean }> {
  try {
    const r = await fetch('/api/google', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify(corps),
    });
    const d = (await r.json()) as {
      error?: string;
      relier?: boolean;
      envoye?: boolean;
      lien?: string;
    };
    if (d.relier) return { relier: true };
    if (r.status === 401) return { erreur: 'Connectez-vous à Six pour utiliser Google.' };
    if (!r.ok) return { erreur: d.error ?? 'Google est indisponible.' };
    return { envoye: d.envoye, lien: d.lien };
  } catch {
    return { erreur: 'Le serveur de Six est inaccessible.' };
  }
}

async function relierGoogle(): Promise<string> {
  try {
    const r = await fetch('/api/gmail', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify({ retour: window.location.pathname + window.location.search }),
    });
    const d = (await r.json()) as { adresse?: string; error?: string };
    if (d.adresse?.startsWith('https://accounts.google.com/')) {
      window.location.assign(d.adresse);
      return '';
    }
    return d.error ?? 'Connexion Google indisponible.';
  } catch {
    return 'Le serveur de Six est inaccessible.';
  }
}

function Relier({ onErreur }: { onErreur: (e: string) => void }) {
  return (
    <div className="gg-relier">
      <p>Reliez votre compte Google pour envoyer depuis votre adresse et créer vos documents.</p>
      <button
        type="button"
        className="btn primary"
        onClick={() => void relierGoogle().then((e) => e && onErreur(e))}
      >
        Continuer avec Google
      </button>
    </div>
  );
}

export function CarteGoogle({ langue, code }: { langue: string; code: string }) {
  return /gmail/i.test(langue) ? (
    <BrouillonGmail texte={code} />
  ) : (
    <DocumentGoogle type={/slides/i.test(langue) ? 'slides' : 'doc'} contenu={code} />
  );
}

function BrouillonGmail({ texte }: { texte: string }) {
  // Tant que la personne ne modifie rien, la carte suit le texte (qui arrive mot à mot pendant la réponse).
  const [modif, setModif] = useState<Brouillon | null>(null);
  const b = modif ?? lireBrouillon(texte);
  const [edition, setEdition] = useState(false);
  const [etat, setEtat] = useState<Etat>({});
  const champ = (cle: keyof typeof b) => ({
    value: b[cle],
    onChange: (e: { target: { value: string } }) => setModif({ ...b, [cle]: e.target.value }),
    disabled: Boolean(etat.fait),
  });

  async function envoyer() {
    setEtat({ attente: true });
    const r = await appeler({ action: 'gmail', ...b });
    setEtat(r.envoye ? { fait: 'Envoyé depuis votre Gmail.' } : r);
  }

  return (
    <div className="gg-carte" role="group" aria-label="Brouillon d’e-mail">
      <div className="gg-tete">
        <Icon name="mail" size={16} stroke={1.8} />
        <span>Brouillon Gmail</span>
        {!etat.fait && (
          <button
            type="button"
            className="gg-icone"
            aria-label={edition ? 'Terminer la modification' : 'Modifier le brouillon'}
            aria-pressed={edition}
            onClick={() => setEdition(!edition)}
          >
            <Icon name={edition ? 'check' : 'pencil'} size={16} stroke={1.8} />
          </button>
        )}
      </div>
      {edition ? (
        <div className="gg-champs">
          <label>
            <span>À</span>
            <input type="email" multiple placeholder="adresse@exemple.com" {...champ('a')} />
          </label>
          <label>
            <span>Cc</span>
            <input type="email" multiple {...champ('cc')} />
          </label>
          <label>
            <span>Objet</span>
            <input type="text" {...champ('objet')} />
          </label>
          <textarea rows={8} aria-label="Message" {...champ('corps')} />
        </div>
      ) : (
        <div className="gg-apercu">
          <p className="gg-ligne">
            <span>À</span> {b.a || '—'}
          </p>
          {b.cc && (
            <p className="gg-ligne">
              <span>Cc</span> {b.cc}
            </p>
          )}
          <p className="gg-objet">{b.objet || '(sans objet)'}</p>
          <p className="gg-corps">{b.corps}</p>
        </div>
      )}
      {etat.relier && <Relier onErreur={(e) => setEtat({ erreur: e })} />}
      {etat.erreur && <p role="alert">{etat.erreur}</p>}
      <div className="gg-pied">
        {etat.fait ? (
          <span className="gg-fait" role="status">
            <Icon name="check" size={16} stroke={2} /> {etat.fait}
          </span>
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={etat.attente || !b.a.trim() || !b.corps.trim()}
            onClick={() => void envoyer()}
          >
            {etat.attente ? 'Envoi…' : 'Envoyer'}
          </button>
        )}
      </div>
    </div>
  );
}

function DocumentGoogle({ type, contenu }: { type: 'doc' | 'slides'; contenu: string }) {
  const [etat, setEtat] = useState<Etat>({});
  const nom = type === 'doc' ? 'Google Docs' : 'Google Slides';
  async function creer() {
    setEtat({ attente: true });
    const r = await appeler({ action: type, contenu });
    setEtat(r.lien ? { fait: 'Créé dans votre Drive.', lien: r.lien } : r);
  }
  return (
    <div className="gg-carte" role="group" aria-label={nom}>
      <div className="gg-tete">
        <Icon name={type === 'doc' ? 'file' : 'image'} size={16} stroke={1.8} />
        <span>{nom}</span>
      </div>
      <p className="gg-objet">{titreDocument(contenu)}</p>
      <p className="gg-corps gg-court">{contenu.replace(/[#*`]/g, '').trim()}</p>
      {etat.relier && <Relier onErreur={(e) => setEtat({ erreur: e })} />}
      {etat.erreur && <p role="alert">{etat.erreur}</p>}
      <div className="gg-pied">
        {etat.lien ? (
          <a className="btn primary" href={etat.lien} target="_blank" rel="noopener noreferrer">
            Ouvrir dans {nom}
          </a>
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={etat.attente}
            onClick={() => void creer()}
          >
            {etat.attente ? 'Création…' : 'Créer dans ' + nom}
          </button>
        )}
      </div>
    </div>
  );
}
