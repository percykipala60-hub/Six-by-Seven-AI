'use client';

import { useState } from 'react';
import { Icon } from './Icon';
import { actionService, relierService } from '@/lib/services-client';
import {
  SERVICES,
  lireEntetes,
  nomDepot,
  serviceDuBloc,
  type ServiceOAuth,
} from '@/lib/services-liste';
import { lirePresentation } from '@/lib/presentation';

/**
 * Cartes des services reliés dans une réponse de Six (comme les cartes Google) :
 * - « canva » : la présentation (même JSON que « presentation ») importée en vrai design dans SON Canva ;
 * - « slack » : Canal + message, envoyé en son nom ;
 * - « notion » : une page en Markdown créée dans SON espace ;
 * - « github-depot » : Nom, Description, Privé + README, dépôt créé sur SON compte.
 * Rien ne part sans son clic ; si le compte n'est pas relié, la carte propose de le relier puis relance l'action.
 */
export { LANGUES_SERVICES } from '@/lib/services-liste';

type Etat = { attente?: boolean; erreur?: string; lien?: string; fait?: string; relier?: boolean };

const ICONES: Record<ServiceOAuth, Parameters<typeof Icon>[0]['name']> = {
  canva: 'image',
  slack: 'chat',
  notion: 'file',
  github: 'code',
};

function apercu(
  service: ServiceOAuth,
  code: string,
): { titre: string; detail: string; corps: object } {
  if (service === 'canva') {
    const p = lirePresentation(code);
    return {
      titre: p?.titre || 'Présentation',
      detail: p ? `${p.diapositives.length} diapositives` : 'Préparation…',
      corps: { source: code },
    };
  }
  if (service === 'slack') {
    const { champs, corps } = lireEntetes(code, ['Canal']);
    return {
      titre: champs.Canal ? `#${champs.Canal.replace(/^#/, '')}` : 'Canal à préciser',
      detail: corps,
      corps: { canal: champs.Canal ?? '', texte: corps },
    };
  }
  if (service === 'notion') {
    const titre = /^#\s+(.*)$/m.exec(code)?.[1] ?? 'Page Notion';
    return {
      titre,
      detail: code
        .replace(/^#\s+.*$/m, '')
        .replace(/[#*`]/g, '')
        .trim(),
      corps: { contenu: code },
    };
  }
  const { champs, corps } = lireEntetes(code, ['Nom', 'Description', 'Privé']);
  const prive = !/^(non|public|no|false)$/i.test(champs['Privé'] ?? 'oui');
  return {
    titre: nomDepot(champs.Nom ?? '') || 'Nouveau dépôt',
    detail: [champs.Description, prive ? 'Privé' : 'Public'].filter(Boolean).join(' · '),
    corps: {
      nom: champs.Nom ?? '',
      description: champs.Description ?? '',
      prive,
      readme: corps,
    },
  };
}

export function CarteService({ langue, code }: { langue: string; code: string }) {
  const service = serviceDuBloc(langue);
  const [etat, setEtat] = useState<Etat>({});
  if (!service) return null;
  const s = SERVICES[service];
  const a = apercu(service, code);

  async function lancer() {
    if (!service) return;
    setEtat({ attente: true });
    const r = await actionService({ service, ...a.corps });
    if (r.relier) return setEtat({ relier: true });
    if (r.error) return setEtat({ erreur: r.error });
    setEtat({
      fait:
        service === 'slack' ? `Envoyé dans ${r.nom ?? a.titre}.` : `Créé : ${r.nom ?? a.titre}.`,
      lien: r.lien,
    });
  }

  function relier() {
    if (!service) return;
    void relierService(service, window.location.pathname + window.location.search).then((r) =>
      r === 'ok' ? void lancer() : r && setEtat({ relier: true, erreur: r }),
    );
  }

  return (
    <div className="gg-carte" role="group" aria-label={s.nom}>
      <div className="gg-tete">
        <Icon name={ICONES[service]} size={16} stroke={1.8} />
        <span>{s.nom}</span>
      </div>
      <p className="gg-objet">{a.titre}</p>
      {a.detail && <p className="gg-corps gg-court">{a.detail}</p>}
      {etat.relier && (
        <div className="gg-relier">
          <p>Reliez votre compte {s.nom} pour continuer.</p>
          <button type="button" className="btn primary" onClick={relier}>
            Connecter {s.nom}
          </button>
        </div>
      )}
      {etat.erreur && <p role="alert">{etat.erreur}</p>}
      <div className="gg-pied">
        {etat.fait ? (
          <>
            <span className="gg-fait" role="status">
              <Icon name="check" size={16} stroke={2} /> {etat.fait}
            </span>
            {etat.lien && (
              <a className="btn primary" href={etat.lien} target="_blank" rel="noopener noreferrer">
                Ouvrir
              </a>
            )}
          </>
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={etat.attente}
            onClick={() => void lancer()}
          >
            {etat.attente ? 'Un instant…' : s.bouton}
          </button>
        )}
      </div>
    </div>
  );
}
