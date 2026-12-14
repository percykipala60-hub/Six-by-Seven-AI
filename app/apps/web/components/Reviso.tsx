'use client';
/**
 * Six Reviso : l'espace pour étudier. Accueil (les outils et « Vos carnets »), puis un carnet par matière avec ses
 * onglets : Cours (texte, PDF, photo), Fiches, Flashcards, Quiz et Guidé. Logique et formes dans lib/reviso.ts,
 * stockage (appareil, puis compte) dans lib/reviso-stockage.ts, préparation par l'IA dans app/api/reviso.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppBar } from './AppBar';
import { Icon, type IconName } from './Icon';
import { useConfirmer } from './Confirmer';
import { entetesCompte } from '@/lib/premium-client';
import { lireTexteFichier } from '@/lib/lire-document';
import {
  ajouterSource,
  cartesARevoir,
  corrigerQuiz,
  creerCarnet,
  maitrise,
  nouvellesFlashcards,
  reviserCarte,
  texteDuCours,
  type Carnet,
  type EtapeGuide,
  type Fiches,
  type Outil,
  type QuestionQuiz,
  type TypeSource,
} from '@/lib/reviso';
import {
  ecouterCarnets,
  lireCarnetsLocaux,
  sauverCarnet,
  mettreEnCorbeille,
  restaurerCarnet,
  synchroniserCarnets,
  type EtatSync,
} from '@/lib/reviso-stockage';
import styles from './Reviso.module.css';

type Onglet = 'cours' | Outil;

const ONGLETS: { id: Onglet; label: string; icone: IconName }[] = [
  { id: 'cours', label: 'Cours', icone: 'file' },
  { id: 'fiches', label: 'Fiches', icone: 'liste' },
  { id: 'flashcards', label: 'Flashcards', icone: 'copy' },
  { id: 'quiz', label: 'Quiz', icone: 'check' },
  { id: 'guide', label: 'Guidé', icone: 'bulb' },
];

const MATIERES = [
  'Mathématiques',
  'Physique',
  'Chimie',
  'Biologie',
  'Français',
  'Anglais',
  'Histoire',
  'Géographie',
  'Éducation civique',
  'Philosophie',
  'Informatique',
  'Ingénierie',
  'Économie',
  'Droit',
  'Médecine',
  'Gestion',
];

/** Les outils de l'accueil : chacun a sa vignette dessinée (aucune image à charger). */
const OUTILS_ACCUEIL: { id: Onglet | 'nouveau'; titre: string; texte: string }[] = [
  { id: 'nouveau', titre: 'Ouvrir un carnet', texte: 'Une matière, vos cours' },
  { id: 'fiches', titre: 'Faire des fiches de cours', texte: 'L’essentiel, rangé' },
  { id: 'flashcards', titre: 'Apprendre avec des flashcards', texte: 'Retourner, retenir' },
  { id: 'quiz', titre: 'Se tester avec un quiz', texte: 'Corrigé, noté sur 20' },
  { id: 'guide', titre: 'Comprendre pas à pas', texte: 'Six explique, vous répondez' },
];

const dateCourte = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Vignette d'un outil : un dégradé et un petit dessin, propres à Six. */
function Vignette({ id }: { id: Onglet | 'nouveau' }) {
  const dessin: Record<Onglet | 'nouveau', ReactNode> = {
    nouveau: (
      <>
        <rect x="22" y="18" width="40" height="52" rx="6" fill="#fff" opacity=".95" />
        <rect x="16" y="24" width="40" height="52" rx="6" fill="#fff" opacity=".6" />
        <path
          d="M30 36h22M30 44h22M30 52h14"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="62" cy="66" r="11" fill="currentColor" />
        <path d="M62 60v12M56 66h12" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
    cours: null,
    fiches: (
      <>
        <rect x="18" y="16" width="44" height="56" rx="6" fill="#fff" />
        <rect x="24" y="24" width="20" height="5" rx="2.5" fill="currentColor" />
        <path
          d="M24 37h32M24 45h32M24 53h24M24 61h28"
          stroke="currentColor"
          strokeOpacity=".45"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M60 52l10-10 6 6-10 10-8 2z" fill="currentColor" />
      </>
    ),
    flashcards: (
      <>
        <rect
          x="14"
          y="26"
          width="40"
          height="30"
          rx="6"
          fill="#fff"
          opacity=".55"
          transform="rotate(-12 34 41)"
        />
        <rect x="26" y="30" width="44" height="32" rx="6" fill="#fff" />
        <text x="48" y="52" textAnchor="middle" fontSize="18" fontWeight="700" fill="currentColor">
          ?
        </text>
        <path
          d="M58 66c6 2 10 0 12-6"
          stroke="#fff"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
    quiz: (
      <>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect
              x="18"
              y={18 + i * 19}
              width="48"
              height="14"
              rx="7"
              fill="#fff"
              opacity={i === 1 ? 1 : 0.7}
            />
            <circle
              cx="26"
              cy={25 + i * 19}
              r="4"
              fill="currentColor"
              fillOpacity={i === 1 ? 1 : 0.3}
            />
          </g>
        ))}
        <path d="M58 52l5 5 9-11" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />
      </>
    ),
    guide: (
      <>
        <path
          d="M16 66h14V54h14V42h14V30h10"
          stroke="#fff"
          strokeWidth="5"
          fill="none"
          strokeLinejoin="round"
        />
        <circle cx="23" cy="60" r="4" fill="#fff" />
        <circle cx="37" cy="48" r="4" fill="#fff" />
        <circle cx="51" cy="36" r="4" fill="#fff" />
        <circle cx="66" cy="24" r="7" fill="#fff" />
      </>
    ),
  };
  return (
    <span className={`${styles.vignette} ${styles['v_' + id]}`} aria-hidden="true">
      <svg viewBox="0 0 84 84" width="100%" height="100%">
        {dessin[id]}
      </svg>
    </span>
  );
}

/** Appel à l'IA de Reviso ; renvoie les données ou un message d'erreur lisible. */
async function demanderSix<T>(
  corps: Record<string, unknown>,
): Promise<{ ok: T } | { erreur: string }> {
  try {
    const r = await fetch('/api/reviso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await entetesCompte()) },
      body: JSON.stringify(corps),
    });
    const d = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
    if (r.status === 401) return { erreur: 'Connectez-vous pour que Six prépare vos révisions.' };
    if (!r.ok || !d)
      return { erreur: d?.error || 'Six n’est pas joignable. Vérifiez la connexion.' };
    return { ok: d };
  } catch {
    return { erreur: 'Pas de connexion internet. Vos carnets restent sur l’appareil.' };
  }
}

export function Reviso() {
  const router = useRouter();
  const params = useSearchParams();
  const idOuvert = params.get('carnet');
  const ongletDemande = params.get('outil') as Onglet | null;
  const [carnets, setCarnets] = useState<Carnet[]>([]);
  const [pret, setPret] = useState(false);
  const [sync, setSync] = useState<EtatSync>('local');
  const [creation, setCreation] = useState<Onglet | null>(null);
  const [confirmation, demanderConfirmation] = useConfirmer();
  const [corbeilleOuverte, setCorbeilleOuverte] = useState(false);
  const [erreurCorbeille, setErreurCorbeille] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    const lire = () => setCarnets(lireCarnetsLocaux());
    const synchroniser = () => {
      void synchroniserCarnets().then((e) => {
        if (!actif) return;
        setSync(e);
        lire();
      });
    };
    lire();
    setPret(true);
    synchroniser();
    window.addEventListener('online', synchroniser);
    const desabonner = ecouterCarnets(lire);
    return () => {
      actif = false;
      window.removeEventListener('online', synchroniser);
      desabonner();
    };
  }, []);

  const ouvrir = useCallback(
    (id: string | null, onglet?: Onglet) => {
      const q = new URLSearchParams();
      if (id) q.set('carnet', id);
      if (id && onglet && onglet !== 'cours') q.set('outil', onglet);
      router.push(q.size ? `/reviso?${q}` : '/reviso');
    },
    [router],
  );

  const actifs = carnets.filter((c) => !c.supprimeLe);
  const corbeille = carnets.filter((c): c is Carnet & { supprimeLe: string } =>
    Boolean(c.supprimeLe),
  );
  const carnet = idOuvert ? actifs.find((c) => c.id === idOuvert) : undefined;

  function confirmerSuppression(c: Carnet) {
    demanderConfirmation({
      titre: 'Mettre ce carnet dans la corbeille ?',
      texte: `Vous pourrez restaurer « ${c.titre} » avec ses cours et ses exercices.`,
      action: 'Mettre dans la corbeille',
      onConfirmer: () => {
        const erreur = mettreEnCorbeille(c.id);
        setErreurCorbeille(erreur);
        if (!erreur && idOuvert === c.id) ouvrir(null);
      },
    });
  }

  const choisirOutil = (id: Onglet | 'nouveau') => {
    // Un outil choisi depuis l'accueil s'ouvre sur le dernier carnet qui a un cours ; sinon, on crée un carnet.
    const recent = actifs.find((c) => c.sources.length);
    if (id !== 'nouveau' && recent) ouvrir(recent.id, id);
    else setCreation(id === 'nouveau' ? 'cours' : id);
  };

  return (
    <>
      <AppBar page="reviso" titre={carnet ? carnet.titre : 'Reviso'} />
      {confirmation}
      <main className={styles.page}>
        {erreurCorbeille && <p role="alert">{erreurCorbeille}</p>}
        {carnet ? (
          <VueCarnet
            key={carnet.id}
            carnet={carnet}
            onglet={
              ONGLETS.some((o) => o.id === ongletDemande) ? (ongletDemande as Onglet) : 'cours'
            }
            onOnglet={(o) => ouvrir(carnet.id, o)}
            onRetour={() => ouvrir(null)}
            onSupprimer={() => confirmerSuppression(carnet)}
          />
        ) : (
          <>
            <header className={styles.hero}>
              <span className={styles.heroIcone} aria-hidden="true">
                <Icon name="reviso" size={30} stroke={1.6} />
              </span>
              <h1>Réviser avec Six</h1>
              <p>
                Joignez votre cours : Six en fait des fiches, des flashcards, un quiz corrigé et une
                explication pas à pas.
              </p>
            </header>
            <ul className={styles.outils} aria-label="Outils de révision">
              {OUTILS_ACCUEIL.map((o) => (
                <li key={o.id}>
                  <button type="button" className={styles.outil} onClick={() => choisirOutil(o.id)}>
                    <Vignette id={o.id} />
                    <span className={styles.outilTitre}>{o.titre}</span>
                    <span className={styles.outilTexte}>{o.texte}</span>
                  </button>
                </li>
              ))}
            </ul>
            <section className={styles.section} aria-labelledby="reviso-carnets">
              <div className={styles.sectionTete}>
                <h2 id="reviso-carnets">Vos carnets</h2>
                <span className={styles.sync}>
                  {sync === 'compte'
                    ? 'Gardés sur votre compte'
                    : sync === 'hors-ligne'
                      ? 'Gardés sur cet appareil (compte injoignable)'
                      : 'Gardés sur cet appareil'}
                </span>
                <button
                  type="button"
                  className={styles.boutonDiscret}
                  aria-expanded={corbeilleOuverte}
                  aria-controls="reviso-corbeille"
                  onClick={() => setCorbeilleOuverte((ouverte) => !ouverte)}
                >
                  <Icon name="trash" size={16} /> Corbeille ({corbeille.length})
                </button>
                <button
                  type="button"
                  className={styles.boutonDiscret}
                  onClick={() => setCreation('cours')}
                >
                  <Icon name="plus" size={16} /> Nouveau carnet
                </button>
              </div>
              {pret && !actifs.length ? (
                <div className={styles.vide}>
                  <p>Aucun carnet pour l’instant.</p>
                  <p>
                    Créez-en un par matière, puis ajoutez-y votre cours : texte, PDF ou photo du
                    cahier.
                  </p>
                </div>
              ) : (
                <ul className={styles.carnets}>
                  {actifs.map((c) => (
                    <li key={c.id} className={styles.carnetLigne}>
                      <button
                        type="button"
                        className={styles.carnetCarte}
                        onClick={() => ouvrir(c.id)}
                      >
                        <span
                          className={styles.couverture}
                          style={{ ['--teinte' as string]: String(c.teinte) }}
                          aria-hidden="true"
                        >
                          {(c.matiere || c.titre).slice(0, 2)}
                        </span>
                        <span className={styles.carnetInfos}>
                          <span className={styles.carnetTitre}>{c.titre}</span>
                          <span className={styles.carnetMeta}>
                            {[
                              c.matiere && c.matiere !== c.titre ? c.matiere : '',
                              `${c.sources.length} cours`,
                              c.flashcards.length ? `${c.flashcards.length} flashcards` : '',
                              c.quiz?.meilleur !== undefined
                                ? `quiz ${Math.round(c.quiz.meilleur / 5)}/20`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className={styles.carnetDate}>{dateCourte(c.maj)}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.boutonIcone}
                        aria-label={`Supprimer le carnet « ${c.titre} »`}
                        title="Supprimer ce carnet"
                        onClick={() => confirmerSuppression(c)}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <section
                id="reviso-corbeille"
                hidden={!corbeilleOuverte}
                aria-label="Corbeille Reviso"
              >
                {corbeille.length ? (
                  <ul className={styles.carnets}>
                    {corbeille.map((c) => (
                      <li key={c.id} className={styles.corbeilleLigne}>
                        <span>
                          <strong>{c.titre}</strong>
                          <span className={styles.carnetMeta}>
                            Dans la corbeille depuis le {dateCourte(c.supprimeLe)}
                          </span>
                        </span>
                        <button
                          type="button"
                          className={styles.boutonDiscret}
                          aria-label={`Restaurer « ${c.titre} »`}
                          onClick={() => setErreurCorbeille(restaurerCarnet(c.id))}
                        >
                          Restaurer
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.vide}>La corbeille est vide.</p>
                )}
              </section>
            </section>
          </>
        )}
        {creation && (
          <NouveauCarnet
            onFermer={() => setCreation(null)}
            onCree={(c) => {
              const erreur = sauverCarnet(c);
              if (erreur) return erreur;
              setCreation(null);
              ouvrir(c.id, 'cours');
              return null;
            }}
          />
        )}
        {pret && idOuvert && !carnet && (
          <div className={styles.vide}>
            <p>
              {corbeille.some((c) => c.id === idOuvert)
                ? 'Ce carnet est dans la corbeille.'
                : 'Ce carnet n’est pas sur cet appareil.'}
            </p>
            <button type="button" className={styles.boutonDiscret} onClick={() => ouvrir(null)}>
              Voir vos carnets
            </button>
          </div>
        )}
      </main>
    </>
  );
}

function NouveauCarnet({
  onFermer,
  onCree,
}: {
  onFermer: () => void;
  onCree: (c: Carnet) => string | null;
}) {
  const [matiere, setMatiere] = useState('');
  const [titre, setTitre] = useState('');
  const [erreur, setErreur] = useState('');
  const boite = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = boite.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={boite}
      className={styles.dialogue}
      onClose={onFermer}
      aria-labelledby="reviso-nouveau"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!matiere.trim() && !titre.trim()) {
            setErreur('Indiquez au moins la matière.');
            return;
          }
          const r = onCree(creerCarnet(titre, matiere));
          if (r) setErreur(r);
        }}
      >
        <h2 id="reviso-nouveau">Nouveau carnet</h2>
        <label className={styles.champ}>
          <span>Matière</span>
          <input
            // eslint-disable-next-line jsx-a11y/no-autofocus -- le dialogue vient d'être ouvert par un clic
            autoFocus
            list="reviso-matieres"
            value={matiere}
            maxLength={80}
            onChange={(e) => setMatiere(e.target.value)}
            placeholder="Biologie, Droit civil, Comptabilité…"
          />
        </label>
        <datalist id="reviso-matieres">
          {MATIERES.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <label className={styles.champ}>
          <span>Titre (facultatif)</span>
          <input
            value={titre}
            maxLength={80}
            onChange={(e) => setTitre(e.target.value)}
            placeholder="Chapitre 2 : la cellule"
          />
        </label>
        {erreur && (
          <p className={styles.erreur} role="alert">
            {erreur}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.boutonDiscret}
            onClick={() => boite.current?.close()}
          >
            Annuler
          </button>
          <button type="submit" className={styles.boutonPrincipal}>
            Créer le carnet
          </button>
        </div>
      </form>
    </dialog>
  );
}

function VueCarnet({
  carnet,
  onglet,
  onOnglet,
  onRetour,
  onSupprimer,
}: {
  carnet: Carnet;
  onglet: Onglet;
  onOnglet: (o: Onglet) => void;
  onRetour: () => void;
  onSupprimer: () => void;
}) {
  const [occupe, setOccupe] = useState<Outil | null>(null);
  const [erreur, setErreur] = useState('');
  const maj = (c: Carnet) => {
    const e = sauverCarnet({ ...c, maj: new Date().toISOString() });
    if (e) setErreur(e);
  };
  const cours = texteDuCours(carnet);

  /** Prépare un outil à partir du cours, puis le range dans le carnet. */
  const preparer = async (outil: Outil) => {
    setErreur('');
    setOccupe(outil);
    const r = await demanderSix<unknown>({
      action: outil,
      titre: carnet.titre,
      matiere: carnet.matiere,
      cours,
    });
    setOccupe(null);
    if ('erreur' in r) {
      setErreur(r.erreur);
      return;
    }
    const genere = new Date().toISOString();
    const actuel = lireCarnetsLocaux().find((c) => c.id === carnet.id) ?? carnet;
    if (outil === 'fiches') maj({ ...actuel, fiches: { ...(r.ok as Fiches), genere } });
    if (outil === 'quiz')
      maj({
        ...actuel,
        quiz: {
          questions: (r.ok as { questions: QuestionQuiz[] }).questions,
          genere,
          meilleur: actuel.quiz?.meilleur,
        },
      });
    if (outil === 'guide')
      maj({
        ...actuel,
        guide: { etapes: (r.ok as { etapes: EtapeGuide[] }).etapes, genere, etape: 0 },
      });
    if (outil === 'flashcards') {
      // De nouvelles cartes s'ajoutent à celles déjà apprises, sans doublon.
      const deja = new Set(actuel.flashcards.map((c) => c.recto.trim().toLowerCase()));
      const neuves = (r.ok as { cartes: { recto: string; verso: string }[] }).cartes.filter(
        (c) => !deja.has(c.recto.trim().toLowerCase()),
      );
      maj({
        ...actuel,
        flashcards: [...actuel.flashcards, ...nouvellesFlashcards(neuves)].slice(0, 200),
      });
    }
  };

  const sansCours = !carnet.sources.length;

  return (
    <div className={styles.carnet} style={{ ['--teinte' as string]: String(carnet.teinte) }}>
      <button type="button" className={styles.retour} onClick={onRetour}>
        <Icon name="back" size={16} /> Tous les carnets
      </button>
      <header className={styles.carnetTete}>
        <span className={styles.couverture} aria-hidden="true">
          {(carnet.matiere || carnet.titre).slice(0, 2)}
        </span>
        <div>
          <h1>{carnet.titre}</h1>
          {carnet.matiere && carnet.matiere !== carnet.titre && <p>{carnet.matiere}</p>}
        </div>
        <button
          type="button"
          className={styles.boutonIcone}
          aria-label="Supprimer ce carnet"
          title="Supprimer ce carnet"
          onClick={onSupprimer}
        >
          <Icon name="trash" size={18} />
        </button>
      </header>
      <nav className={styles.onglets} aria-label="Outils du carnet">
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            type="button"
            className={styles.onglet}
            aria-current={o.id === onglet ? 'page' : undefined}
            onClick={() => onOnglet(o.id)}
          >
            <Icon name={o.icone} size={16} />
            {o.label}
          </button>
        ))}
      </nav>
      {erreur && (
        <p className={styles.erreur} role="alert">
          {erreur}
        </p>
      )}
      {onglet === 'cours' ? (
        <OngletCours carnet={carnet} onMaj={maj} onErreur={setErreur} onOutil={onOnglet} />
      ) : sansCours ? (
        <div className={styles.vide}>
          <p>Ajoutez d’abord votre cours à ce carnet.</p>
          <button
            type="button"
            className={styles.boutonPrincipal}
            onClick={() => onOnglet('cours')}
          >
            Ajouter un cours
          </button>
        </div>
      ) : onglet === 'fiches' ? (
        <OngletFiches carnet={carnet} occupe={occupe} onPreparer={() => void preparer('fiches')} />
      ) : onglet === 'flashcards' ? (
        <OngletFlashcards
          carnet={carnet}
          occupe={occupe}
          onPreparer={() => void preparer('flashcards')}
          onMaj={maj}
        />
      ) : onglet === 'quiz' ? (
        <OngletQuiz
          carnet={carnet}
          occupe={occupe}
          onPreparer={() => void preparer('quiz')}
          onMaj={maj}
        />
      ) : (
        <OngletGuide
          carnet={carnet}
          occupe={occupe}
          onPreparer={() => void preparer('guide')}
          onMaj={maj}
        />
      )}
    </div>
  );
}

/** Bouton qui lance la préparation d'un outil, avec son état d'attente. */
function Preparer({
  occupe,
  libelle,
  enCours,
  onClick,
  discret,
}: {
  occupe: boolean;
  libelle: string;
  enCours: string;
  onClick: () => void;
  discret?: boolean;
}) {
  return (
    <button
      type="button"
      className={discret ? styles.boutonDiscret : styles.boutonPrincipal}
      disabled={occupe}
      aria-busy={occupe}
      onClick={onClick}
    >
      {occupe ? (
        <>
          <span className={styles.rond} aria-hidden="true" /> {enCours}
        </>
      ) : (
        <>
          <Icon name="sparkles" size={16} /> {libelle}
        </>
      )}
    </button>
  );
}

function OngletCours({
  carnet,
  onMaj,
  onErreur,
  onOutil,
}: {
  carnet: Carnet;
  onMaj: (c: Carnet) => void;
  onErreur: (e: string) => void;
  onOutil: (o: Onglet) => void;
}) {
  const [texte, setTexte] = useState('');
  const [lecture, setLecture] = useState('');
  const fichier = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);

  const ajouter = (nom: string, type: TypeSource, contenu: string) => {
    const actuel = lireCarnetsLocaux().find((c) => c.id === carnet.id) ?? carnet;
    const r = ajouterSource(actuel, { nom, type, texte: contenu });
    if (typeof r === 'string') {
      onErreur(r);
      return false;
    }
    onErreur('');
    onMaj(r);
    return true;
  };

  const importer = async (liste: FileList | null, type: 'fichier' | 'photo') => {
    if (!liste?.length) return;
    for (const f of Array.from(liste)) {
      try {
        if (type === 'photo' || f.type.startsWith('image/')) {
          setLecture(`Lecture de la photo « ${f.name} »…`);
          const { lireTextePhoto } = await import('@/lib/ocr');
          const t = await lireTextePhoto(f, (p) =>
            setLecture(`Lecture de la photo « ${f.name} » : ${p} %`),
          );
          ajouter(f.name.replace(/\.[^.]+$/, '') || 'Photo du cours', 'photo', t);
        } else {
          setLecture(`Lecture de « ${f.name} »…`);
          const t = await lireTexteFichier(f);
          ajouter(
            f.name,
            /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : 'texte',
            t,
          );
        }
      } catch (e) {
        onErreur(`« ${f.name} » : ${e instanceof Error ? e.message : 'lecture impossible.'}`);
      }
    }
    setLecture('');
  };

  return (
    <section className={styles.panneau} aria-label="Cours du carnet">
      <div className={styles.ajout}>
        <label className={styles.champ}>
          <span>Coller le texte du cours</span>
          <textarea
            rows={5}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            placeholder="Collez ici vos notes, un chapitre, le plan du cours…"
          />
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.boutonDiscret}
            onClick={() => fichier.current?.click()}
            disabled={Boolean(lecture)}
          >
            <Icon name="file" size={16} /> PDF ou texte
          </button>
          <button
            type="button"
            className={styles.boutonDiscret}
            onClick={() => photo.current?.click()}
            disabled={Boolean(lecture)}
          >
            <Icon name="image" size={16} /> Photo du cours
          </button>
          <button
            type="button"
            className={styles.boutonPrincipal}
            disabled={!texte.trim()}
            onClick={() => {
              const premiereLigne = texte.trim().split('\n')[0].slice(0, 60);
              if (ajouter(premiereLigne || 'Notes', 'texte', texte)) setTexte('');
            }}
          >
            Ajouter
          </button>
        </div>
        <input
          ref={fichier}
          type="file"
          hidden
          multiple
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          onChange={(e) => {
            void importer(e.target.files, 'fichier');
            e.target.value = '';
          }}
        />
        <input
          ref={photo}
          type="file"
          hidden
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            void importer(e.target.files, 'photo');
            e.target.value = '';
          }}
        />
        {lecture && (
          <p className={styles.attente} role="status">
            <span className={styles.rond} aria-hidden="true" /> {lecture}
          </p>
        )}
        <p className={styles.note}>
          Les PDF et les photos sont lus sur votre appareil. Si la synchronisation du compte est
          disponible, le texte est synchronisé avec vos carnets. Lorsque vous demandez une fiche, un
          quiz ou une autre activité, le texte utile est transmis à l’IA de Six.
        </p>
      </div>
      {carnet.sources.length > 0 && (
        <>
          <ul className={styles.sources}>
            {carnet.sources.map((s) => (
              <li key={s.id}>
                <Icon name={s.type === 'photo' ? 'image' : 'file'} size={18} />
                <details>
                  <summary>
                    <span className={styles.sourceNom}>{s.nom}</span>
                    <span className={styles.sourceMeta}>
                      {s.type === 'pdf' ? 'PDF' : s.type === 'photo' ? 'Photo' : 'Texte'} ·{' '}
                      {s.texte.length.toLocaleString('fr-FR')} caractères
                    </span>
                  </summary>
                  <pre className={styles.sourceTexte}>{s.texte}</pre>
                </details>
                <button
                  type="button"
                  className={styles.boutonIcone}
                  aria-label={`Retirer « ${s.nom} »`}
                  title="Retirer ce cours"
                  onClick={() =>
                    onMaj({ ...carnet, sources: carnet.sources.filter((x) => x.id !== s.id) })
                  }
                >
                  <Icon name="x" size={16} />
                </button>
              </li>
            ))}
          </ul>
          <div className={styles.suite}>
            <span>Ensuite :</span>
            {ONGLETS.slice(1).map((o) => (
              <button
                key={o.id}
                type="button"
                className={styles.puce}
                onClick={() => onOutil(o.id)}
              >
                <Icon name={o.icone} size={14} /> {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function OngletFiches({
  carnet,
  occupe,
  onPreparer,
}: {
  carnet: Carnet;
  occupe: Outil | null;
  onPreparer: () => void;
}) {
  const f = carnet.fiches;
  if (!f)
    return (
      <div className={styles.vide}>
        <p>
          Six résume votre cours en fiches : les notions clés, l’essentiel à retenir et les
          définitions.
        </p>
        <Preparer
          occupe={occupe === 'fiches'}
          libelle="Faire les fiches"
          enCours="Six rédige vos fiches…"
          onClick={onPreparer}
        />
      </div>
    );
  return (
    <section className={styles.panneau} aria-label="Fiches de cours">
      <div className={styles.barre}>
        <span className={styles.note}>Rédigées le {dateCourte(f.genere)}</span>
        <Preparer
          discret
          occupe={occupe === 'fiches'}
          libelle="Refaire"
          enCours="Six rédige…"
          onClick={onPreparer}
        />
      </div>
      <div className={styles.fiches}>
        {f.sections.map((s, i) => (
          <article key={i} className={styles.fiche}>
            <h3>
              <span className={styles.numero}>{i + 1}</span>
              {s.titre}
            </h3>
            <ul>
              {s.points.map((p, j) => (
                <li key={j}>{p}</li>
              ))}
            </ul>
            {s.aRetenir && (
              <p className={styles.retenir}>
                <strong>À retenir</strong> {s.aRetenir}
              </p>
            )}
          </article>
        ))}
      </div>
      {f.definitions?.length ? (
        <article className={styles.fiche}>
          <h3>Définitions</h3>
          <dl className={styles.definitions}>
            {f.definitions.map((d, i) => (
              <div key={i}>
                <dt>{d.terme}</dt>
                <dd>{d.definition}</dd>
              </div>
            ))}
          </dl>
        </article>
      ) : null}
    </section>
  );
}

function OngletFlashcards({
  carnet,
  occupe,
  onPreparer,
  onMaj,
}: {
  carnet: Carnet;
  occupe: Outil | null;
  onPreparer: () => void;
  onMaj: (c: Carnet) => void;
}) {
  const [toutes, setToutes] = useState(false);
  const [retournee, setRetournee] = useState(false);
  // Chaque réponse remonte la carte suivante : elle arrive face question, sans montrer la réponse en se retournant.
  const [tour, setTour] = useState(0);
  // La série est figée au début : une carte ratée revient en fin de série, pas tout de suite.
  const [serie, setSerie] = useState<string[] | null>(null);
  const aRevoir = useMemo(() => cartesARevoir(carnet.flashcards), [carnet.flashcards]);
  const ids = serie ?? (toutes ? carnet.flashcards.map((c) => c.id) : aRevoir.map((c) => c.id));
  const carte = carnet.flashcards.find((c) => c.id === ids[0]);

  if (!carnet.flashcards.length)
    return (
      <div className={styles.vide}>
        <p>
          Des cartes question / réponse tirées de votre cours. Retournez-les, dites si vous saviez :
          Six vous les redonne au bon moment.
        </p>
        <Preparer
          occupe={occupe === 'flashcards'}
          libelle="Créer les flashcards"
          enCours="Six prépare vos cartes…"
          onClick={onPreparer}
        />
      </div>
    );

  const repondre = (sue: boolean) => {
    if (!carte) return;
    onMaj({
      ...carnet,
      flashcards: carnet.flashcards.map((c) => (c.id === carte.id ? reviserCarte(c, sue) : c)),
    });
    const reste = ids.slice(1);
    setSerie(sue ? reste : [...reste, carte.id]);
    setRetournee(false);
    setTour((t) => t + 1);
  };

  return (
    <section className={styles.panneau} aria-label="Flashcards">
      <div className={styles.barre}>
        <span className={styles.stats}>
          <strong>{carnet.flashcards.length}</strong> cartes · <strong>{aRevoir.length}</strong> à
          revoir · <strong>{maitrise(carnet.flashcards)} %</strong> bien sues
        </span>
        <Preparer
          discret
          occupe={occupe === 'flashcards'}
          libelle="Ajouter des cartes"
          enCours="Six prépare…"
          onClick={onPreparer}
        />
      </div>
      {carte ? (
        <>
          <p className={styles.note}>
            {ids.length} carte{ids.length > 1 ? 's' : ''} dans cette série
          </p>
          <button
            key={tour}
            type="button"
            className={`${styles.flashcard}${retournee ? ` ${styles.retournee}` : ''}`}
            onClick={() => setRetournee((r) => !r)}
            aria-label={
              retournee
                ? `Réponse : ${carte.verso}`
                : `Question : ${carte.recto} (appuyez pour voir la réponse)`
            }
          >
            <span className={styles.face}>
              <span className={styles.faceLabel}>Question</span>
              {carte.recto}
              <span className={styles.faceAide}>Appuyez pour retourner</span>
            </span>
            <span className={`${styles.face} ${styles.dos}`}>
              <span className={styles.faceLabel}>Réponse</span>
              {carte.verso}
            </span>
          </button>
          <div className={styles.actionsCentre}>
            <button
              type="button"
              className={styles.boutonRate}
              onClick={() => repondre(false)}
              disabled={!retournee}
            >
              Pas encore
            </button>
            <button
              type="button"
              className={styles.boutonSu}
              onClick={() => repondre(true)}
              disabled={!retournee}
            >
              Je savais
            </button>
          </div>
        </>
      ) : (
        <div className={styles.vide}>
          <p>
            <strong>Bravo, tout est revu pour l’instant.</strong> Les cartes reviendront quand il
            faudra les revoir.
          </p>
          <button
            type="button"
            className={styles.boutonDiscret}
            onClick={() => {
              setToutes(true);
              setSerie(carnet.flashcards.map((c) => c.id));
            }}
          >
            Revoir toutes les cartes
          </button>
        </div>
      )}
    </section>
  );
}

function OngletQuiz({
  carnet,
  occupe,
  onPreparer,
  onMaj,
}: {
  carnet: Carnet;
  occupe: Outil | null;
  onPreparer: () => void;
  onMaj: (c: Carnet) => void;
}) {
  const q = carnet.quiz;
  const [reponses, setReponses] = useState<(number | null)[]>([]);
  const [index, setIndex] = useState(0);
  // Un nouveau quiz préparé : on repart de la première question.
  useEffect(() => {
    setReponses([]);
    setIndex(0);
  }, [q?.genere]);

  if (!q)
    return (
      <div className={styles.vide}>
        <p>
          Un quiz à choix multiples sur votre cours, corrigé question par question et noté sur 20.
        </p>
        <Preparer
          occupe={occupe === 'quiz'}
          libelle="Créer le quiz"
          enCours="Six prépare le quiz…"
          onClick={onPreparer}
        />
      </div>
    );

  const fini = index >= q.questions.length;
  if (fini) {
    const r = corrigerQuiz(q.questions, reponses);
    return (
      <section className={styles.panneau} aria-label="Résultat du quiz">
        <div className={styles.resultat}>
          <span className={styles.note20}>
            {String(r.note).replace('.', ',')}
            <small>/20</small>
          </span>
          <p>
            {r.bonnes} bonne{r.bonnes > 1 ? 's' : ''} réponse{r.bonnes > 1 ? 's' : ''} sur {r.total}
            .{' '}
            {r.pourcent >= 80
              ? 'Excellent, vous maîtrisez ce cours.'
              : r.pourcent >= 50
                ? 'C’est bien parti : revoyez les questions manquées.'
                : 'Reprenez les fiches, puis retentez le quiz.'}
          </p>
          {q.meilleur !== undefined && (
            <p className={styles.note}>Meilleur résultat : {Math.round(q.meilleur / 5)}/20</p>
          )}
        </div>
        <ol className={styles.revue}>
          {q.questions.map((qq, i) => (
            <li key={i} className={r.details[i].juste ? styles.juste : styles.faux}>
              <p>{qq.question}</p>
              <p className={styles.note}>
                {r.details[i].juste
                  ? 'Juste'
                  : `Votre réponse : ${r.details[i].choisie === null ? '—' : qq.choix[r.details[i].choisie]}`}
                {' · '}Bonne réponse : {qq.choix[qq.bonne]}
              </p>
            </li>
          ))}
        </ol>
        <div className={styles.actionsCentre}>
          <button
            type="button"
            className={styles.boutonDiscret}
            onClick={() => {
              setReponses([]);
              setIndex(0);
            }}
          >
            Recommencer
          </button>
          <Preparer
            occupe={occupe === 'quiz'}
            libelle="Nouveau quiz"
            enCours="Six prépare…"
            onClick={onPreparer}
          />
        </div>
      </section>
    );
  }

  const question = q.questions[index];
  const choisie = reponses[index];
  const repondue = choisie !== undefined && choisie !== null;
  const choisir = (i: number) => {
    if (repondue) return;
    const suivantes = [...reponses];
    suivantes[index] = i;
    setReponses(suivantes);
    if (index === q.questions.length - 1) {
      const r = corrigerQuiz(q.questions, suivantes);
      onMaj({
        ...carnet,
        quiz: { ...q, dernier: r.pourcent, meilleur: Math.max(q.meilleur ?? 0, r.pourcent) },
      });
    }
  };

  return (
    <section className={styles.panneau} aria-label="Quiz">
      <div className={styles.progression} aria-hidden="true">
        <span style={{ width: `${(index / q.questions.length) * 100}%` }} />
      </div>
      <p className={styles.note}>
        Question {index + 1} sur {q.questions.length}
      </p>
      <h3 className={styles.question}>{question.question}</h3>
      <div className={styles.choix} role="group" aria-label="Réponses possibles">
        {question.choix.map((c, i) => {
          const etat = !repondue
            ? ''
            : i === question.bonne
              ? styles.choixJuste
              : i === choisie
                ? styles.choixFaux
                : '';
          return (
            <button
              key={i}
              type="button"
              className={`${styles.choixBouton} ${etat}`}
              onClick={() => choisir(i)}
              aria-pressed={choisie === i}
              disabled={repondue && i !== choisie && i !== question.bonne}
            >
              <span className={styles.lettre}>{String.fromCharCode(65 + i)}</span>
              {c}
            </button>
          );
        })}
      </div>
      {repondue && (
        <div className={styles.explication} role="status">
          <strong>{choisie === question.bonne ? 'Bonne réponse.' : 'Pas tout à fait.'}</strong>{' '}
          {question.explication}
        </div>
      )}
      <div className={styles.actionsCentre}>
        <button
          type="button"
          className={styles.boutonPrincipal}
          disabled={!repondue}
          onClick={() => setIndex(index + 1)}
        >
          {index === q.questions.length - 1 ? 'Voir ma note' : 'Question suivante'}
        </button>
      </div>
    </section>
  );
}

function OngletGuide({
  carnet,
  occupe,
  onPreparer,
  onMaj,
}: {
  carnet: Carnet;
  occupe: Outil | null;
  onPreparer: () => void;
  onMaj: (c: Carnet) => void;
}) {
  const g = carnet.guide;
  const [reponse, setReponse] = useState('');
  const [montree, setMontree] = useState(false);
  const [autrement, setAutrement] = useState<{ etape: number; texte: string } | null>(null);
  const [cherche, setCherche] = useState(false);
  const [erreur, setErreur] = useState('');

  if (!g)
    return (
      <div className={styles.vide}>
        <p>
          Six vous explique le cours étape par étape, avec des exemples, et vérifie à chaque fois
          que c’est compris.
        </p>
        <Preparer
          occupe={occupe === 'guide'}
          libelle="Commencer"
          enCours="Six prépare la leçon…"
          onClick={onPreparer}
        />
      </div>
    );

  const n = Math.min(g.etape, g.etapes.length);
  const aller = (etape: number) => {
    setReponse('');
    setMontree(false);
    setErreur('');
    onMaj({ ...carnet, guide: { ...g, etape } });
  };

  if (n >= g.etapes.length)
    return (
      <div className={styles.vide}>
        <p>
          <strong>Leçon terminée.</strong> Passez au quiz pour vérifier, ou revoyez une étape.
        </p>
        <div className={styles.actionsCentre}>
          <button type="button" className={styles.boutonDiscret} onClick={() => aller(0)}>
            Reprendre au début
          </button>
          <Preparer
            discret
            occupe={occupe === 'guide'}
            libelle="Nouvelle leçon"
            enCours="Six prépare…"
            onClick={onPreparer}
          />
        </div>
      </div>
    );

  const etape = g.etapes[n];
  const reexpliquer = async () => {
    setCherche(true);
    setErreur('');
    const r = await demanderSix<{ explication: string }>({
      action: 'reexpliquer',
      titre: carnet.titre,
      matiere: carnet.matiere,
      etape: { titre: etape.titre, explication: etape.explication },
      cours: texteDuCours(carnet, 8000),
    });
    setCherche(false);
    if ('erreur' in r) setErreur(r.erreur);
    else setAutrement({ etape: n, texte: r.ok.explication });
  };

  return (
    <section className={styles.panneau} aria-label="Apprentissage guidé">
      <ol className={styles.etapes} aria-label="Étapes">
        {g.etapes.map((e, i) => (
          <li
            key={i}
            aria-current={i === n ? 'step' : undefined}
            className={i < n ? styles.etapeFaite : ''}
          >
            <button
              type="button"
              onClick={() => aller(i)}
              title={e.titre}
              aria-label={`Étape ${i + 1} : ${e.titre}`}
            >
              {i < n ? <Icon name="check" size={14} stroke={3} /> : i + 1}
            </button>
          </li>
        ))}
      </ol>
      <article className={styles.fiche}>
        <p className={styles.note}>
          Étape {n + 1} sur {g.etapes.length}
        </p>
        <h3>{etape.titre}</h3>
        <p className={styles.texteLecon}>{etape.explication}</p>
        {autrement?.etape === n && (
          <div className={styles.explication}>
            <strong>Autrement dit :</strong> {autrement.texte}
          </div>
        )}
        <button
          type="button"
          className={styles.boutonDiscret}
          disabled={cherche}
          onClick={() => void reexpliquer()}
        >
          {cherche ? (
            <>
              <span className={styles.rond} aria-hidden="true" /> Six cherche une autre façon…
            </>
          ) : (
            'Je n’ai pas compris, explique autrement'
          )}
        </button>
        {erreur && (
          <p className={styles.erreur} role="alert">
            {erreur}
          </p>
        )}
      </article>
      <article className={styles.fiche}>
        <h3>À vous</h3>
        <p>{etape.question}</p>
        <label className={styles.champ}>
          <span className={styles.visuelCache}>Votre réponse</span>
          <textarea
            rows={3}
            value={reponse}
            onChange={(e) => setReponse(e.target.value)}
            placeholder="Votre réponse…"
          />
        </label>
        {montree ? (
          <div className={styles.explication} role="status">
            <strong>Réponse attendue :</strong> {etape.reponse}
          </div>
        ) : (
          <button type="button" className={styles.boutonDiscret} onClick={() => setMontree(true)}>
            Voir la réponse
          </button>
        )}
      </article>
      <div className={styles.actionsCentre}>
        {n > 0 && (
          <button type="button" className={styles.boutonDiscret} onClick={() => aller(n - 1)}>
            Étape précédente
          </button>
        )}
        <button type="button" className={styles.boutonPrincipal} onClick={() => aller(n + 1)}>
          {n === g.etapes.length - 1 ? 'Terminer la leçon' : 'Étape suivante'}
        </button>
      </div>
    </section>
  );
}
