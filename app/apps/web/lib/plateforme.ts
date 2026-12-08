/**
 * Sur quelle plateforme tourne l'app : une seule app (apps/web) sert partout, emballée différemment.
 * - « bureau » : app pour ordinateur, qui ajoute window.sixBureau : l'app Electron (apps/bureau) ou Six pour
 *   Windows (windows/, native), qui se signale par sixBureau.app === 'windows' et n'a qu'une partie du pont
 *   (connexion par le navigateur, réglages, dictée locale, fichiers et espace de travail local) ;
 * - « ios » / « android » : apps téléphone Capacitor (apps/web/ios, apps/web/android) ;
 * - « web » : navigateur ordinaire.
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

export async function transcrireSurBureau(audio: Blob, langue: string): Promise<Response | null> {
  const pont = pontVoixBureau();
  if (!pont) return null;
  try {
    if (audio.size > 10 * 1024 * 1024) {
      return Response.json({ error: 'Le message vocal dépasse 10 Mo.' }, { status: 413 });
    }
    const r = await pont.transcrire(new Uint8Array(await audio.arrayBuffer()), langue);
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

/**
 * App de bureau Electron, avec tout ce qu'elle apporte : navigateur intégré à Cosinus, environnements, terminal.
 * Faux dans Six pour Windows, qui n'a pas encore ces fonctions ; ce qu'il a est détecté une par une : espace de
 * fichiers local (sixBureau.espaceLocal) et pilotage de l'ordinateur (sixBureau.ordinateur, voir SevenChat).
 */
export function estBureau(): boolean {
  const pont = pontOrdinateur();
  return Boolean(pont) && pont?.app !== 'windows';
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
