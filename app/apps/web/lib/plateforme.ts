/**
 * Sur quelle plateforme tourne l'app : une seule app (apps/web) sert partout, emballée différemment.
 * - « bureau » : app pour ordinateur, qui ajoute window.sixBureau. Deux apps, jumelles pour la personne :
 *   l'app Electron (apps/bureau) et Six pour Windows (windows/, native, sixBureau.app === 'windows'). Toutes deux ont
 *   les environnements (dossiers de l'ordinateur), les fichiers, le terminal, VS Code, la dictée locale, le
 *   pilotage de l'ordinateur et le navigateur intégré. Ce que l'une n'a pas encore se détecte par la fonction elle-même (navigateurIntegre(),
 *   terminalDisponible()…), jamais par « Electron ou pas » ;
 * - « ios » / « android » : apps téléphone Capacitor (apps/web/ios, apps/web/android) : pas de navigateur intégré,
 *   ni terminal, ni dossiers de l'ordinateur ;
 * - « web » : navigateur ordinaire : comme le téléphone pour les fonctions, avec la mise en page d'un écran large.
 *
 * Téléphone (petit écran) et « sans navigateur intégré » sont deux choses différentes : un écran étroit se lit avec
 * matchMedia, le navigateur intégré avec navigateurIntegre().
 *
 * Règle (voir docs/plateformes.md) : une fonctionnalité s'écrit une seule fois dans apps/web. Si elle ne doit
 * exister que sur une plateforme, on la garde derrière plateforme() ou estBureau() ; on ne la recopie jamais.
 */
export type Plateforme = 'bureau' | 'ios' | 'android' | 'web';

type PontVoix = {
  disponible: () => Promise<boolean>;
  transcrire: (
    audio: Uint8Array,
    langue: string,
    rapide?: boolean,
  ) => Promise<{ texte: string; langue?: string } | null>;
};

export function ouvrirVSCodeBureau() {
  return typeof window !== 'undefined'
    ? (
        window as Window & {
          sixBureau?: {
            ouvrirVSCode?: (dossier: string) => Promise<'ouvert' | 'annule' | 'indisponible'>;
          };
        }
      ).sixBureau?.ouvrirVSCode
    : undefined;
}

/** App de bureau : ouvre un dossier dans l'Explorateur de fichiers (menu « Ouvrir dans »). */
export function ouvrirDossierBureau() {
  return typeof window !== 'undefined'
    ? (window as Window & { sixBureau?: { ouvrirDossier?: (chemin: string) => Promise<boolean> } })
        .sixBureau?.ouvrirDossier
    : undefined;
}

export function pontVoixBureau(): PontVoix | undefined {
  return typeof window !== 'undefined'
    ? (window as Window & { sixBureau?: { voix?: PontVoix } }).sixBureau?.voix
    : undefined;
}

export async function transcrireSurBureau(
  audio: Blob,
  langue: string,
  rapide = false,
): Promise<Response | null> {
  const pont = pontVoixBureau();
  if (!pont) return null;
  try {
    if (audio.size > 10 * 1024 * 1024) {
      return Response.json({ error: 'Le message vocal dépasse 10 Mo.' }, { status: 413 });
    }
    const r = await pont.transcrire(new Uint8Array(await audio.arrayBuffer()), langue, rapide);
    if (r) return Response.json(r);
  } catch {
    /* Le moteur local est indisponible. */
  }
  return Response.json(
    { error: 'Le moteur de transcription local est indisponible.' },
    { status: 503 },
  );
}

function pontOrdinateur(): { app?: unknown } | undefined {
  if (typeof window === 'undefined') return undefined;
  const pont = (window as unknown as { sixBureau?: unknown }).sixBureau;
  return pont && typeof pont === 'object' ? (pont as { app?: unknown }) : undefined;
}

/** App d'ordinateur, Electron ou Six pour Windows : environnements, fichiers et outils de l'ordinateur. */
export function estBureau(): boolean {
  return Boolean(pontOrdinateur());
}

/** App Electron (apps/bureau). */
export function estElectron(): boolean {
  const pont = pontOrdinateur();
  return Boolean(pont) && pont?.app !== 'windows';
}

/** Navigateur intégré à Cosinus et au Chat (onglets dans l'app) : seulement là où l'app le fournit. */
export function navigateurIntegre(): boolean {
  const pont = pontOrdinateur() as { navigateur?: unknown } | undefined;
  return Boolean(pont?.navigateur);
}

/**
 * L'app construit les pièces SolidWorks par code (cao.cjs de l'app Electron, Cao.cs de Six pour Windows, qui le
 * signale par sixBureau.cao). Une app Windows plus ancienne ne le fait pas : là, Six utilise SolidWorks avec le
 * contrôle de l'ordinateur, comme n'importe quelle application.
 */
export function caoIntegree(): boolean {
  const pont = pontOrdinateur() as { cao?: unknown } | undefined;
  return estElectron() || pont?.cao === true;
}

/** Six pour Windows (application native, windows/). */
export function estAppWindows(): boolean {
  return pontOrdinateur()?.app === 'windows';
}

/** « bureau » pour toute app d'ordinateur (Electron ou Windows) : réglages de l'app, appareil non mobile. */
export async function plateforme(): Promise<Plateforme> {
  if (pontOrdinateur()) return 'bureau';
  try {
    const { Capacitor } = await import('@capacitor/core');
    const p = Capacitor.getPlatform();
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}
