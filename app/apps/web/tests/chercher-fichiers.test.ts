import { describe, expect, it } from 'vitest';
import { demandeRechercheFichiers } from '@/lib/agent/chercher-fichiers';

describe('recherche de fichiers seulement quand on la demande, là où on la demande', () => {
  it('comprend le dossier et le nom du fichier', () => {
    const d = demandeRechercheFichiers(
      'Va dans le dossier « drone S500 » et cherche-moi le fichier « moteur »',
    );
    expect(d?.nomDossier).toBe('drone S500');
    expect(d?.nom).toBe('moteur');
    const t = demandeRechercheFichiers('Cherche le fichier « S500 » dans mes téléchargements');
    expect(t?.dossiers.some((x) => /Downloads$/.test(x))).toBe(true);
    expect(t?.nom).toBe('S500');
    const c = demandeRechercheFichiers(
      'Cherche dans C:\\Users\\moi\\Projets le fichier « rapport »',
    );
    expect(c?.dossiers[0]).toBe('C:\\Users\\moi\\Projets');
  });
  it('ne fouille pas sans dossier nommé ni sans demande', () => {
    expect(demandeRechercheFichiers('Fais un drone S500')).toBeNull();
    expect(demandeRechercheFichiers('Cherche un fichier sur le drone')).toBeNull();
    expect(demandeRechercheFichiers('Explique-moi le dossier de candidature')).toBeNull();
  });
});
