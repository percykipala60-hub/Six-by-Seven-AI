import { demandeEnPlusieursEtapes, demandeRechercheDiscussion } from '@/lib/routeur-regles';
import { fixerReglagesModele } from '@/lib/reglages-modele-serveur';
import { demandeNavigation } from '@/lib/agent/demande-navigation';
import { fixerSpecialite, interpreterEtClasser, specialiteCourante } from '@/lib/routeur';
import { calculerParCode, consigneCalcul } from '@/lib/calcul-code';
import {
  actionSolidWorks,
  CONSIGNE_SANS_ACTION,
  resumeAction,
  resumeCao,
  concernePiece,
  demandePieceAvecCorrection,
  intentionCao,
  pieceALaisserChoisir,
  remarqueSurPiece,
  estNomDObjet,
  objetEnCours,
  reponseSansConstruction,
  modeliser,
  type ResultatCao,
} from '@/lib/agent/cao';
import {
  construirePlan,
  messageConstruction,
  planAConfirmer,
  concevoirEtConstruire,
} from '@/lib/agent/projet-cao';
import {
  chercherFichiers,
  demandeRechercheFichiers,
  messageRecherche,
} from '@/lib/agent/chercher-fichiers';
import { ErreurGithub, publierSurGithub } from '@/lib/github-depot';
import { jetonInstallation } from '@/lib/github-app';
import { demandeOrdinateur, demanderAuClient } from '@/lib/agent/pont-ordinateur';
import { navigateurDuBureau } from '@/lib/agent/navigateur-bureau';
import { creerPontEspace } from '@/lib/agent/pont-espace';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { NextResponse } from 'next/server';
import { fail, guard, providerFail, readJson } from '@/lib/http';
import { CHAT_MAX_BYTES, CHAT_MAX_BYTES_AVEC_IMAGE, ChatBodySchema } from '@/lib/api-schemas';
import { chat } from '@/lib/providers';
import { appelant } from '@/lib/premium';
import { jaugeEnDirect } from '@/lib/usage-forfait';
import { ANNONCE_MONTEE, gammeGratuite, gammePourDemande } from '@/lib/montee-modele';
import { autoriserDemande, budgetTache, depenserCredits, noterUsage } from '@/lib/credits';
import { coutDemande } from '@/lib/forfaits';

import { ProviderError, agentDisponible, fournisseursChat, hasChatAI, modelePetit } from '@/lib/ai';
import { executerAgent } from '@/lib/agent/boucle';
import { espacePourDemande } from '@/lib/agent/outils';
import { demandeLocale, dossierChoisi, espaceAutorise } from '@/lib/espace-travail';
import { utilisateurDeRequete, lireLienGithub, lireLienSupabase } from '@/lib/supabase-serveur';
import { surJetonsAppareil } from '@/lib/appareils-serveur';
import { messagesMemoire } from '@/lib/memoire-discussion';
import { fermerTache, ouvrirTache, prendreMessages } from '@/lib/agent/messages-arrives';
import { executerSql, ouvrir as ouvrirSecret } from '@/lib/supabase-lien';
import {
  ErreurCloud,
  choisirAuto,
  environnementsCloud,
  materialiser,
  synchroniser,
  type EnvironnementCloud,
} from '@/lib/cloud-cosinus';
import { corpusDisponible } from '@/lib/agent/memoire-documents';
import { corrigerIdentite, reponseCreateur } from '@/lib/identite';
import { brouillonSite, QUESTION_PROJET_SITE, styleSiteSansProjet } from '@/lib/styles-site';
import { transcriptionLocaleDisponible } from '@/lib/transcription-locale';
import { modifierTravail, travailDisponible } from '@/lib/travail-serveur';
import { blocInstructions, contexteDuProjet, type Instructions } from '@/lib/travail';
import { mesurerJetons, surCoutDemande } from '@/lib/jetons-serveur';
import type { UsageJetons } from '@/lib/types';

// Calculé à chaque demande : sinon Next fige la réponse au moment de la construction de l'app,
// quand les clés du serveur (deploy/.env) ne sont pas encore chargées, et l'app se croit en démonstration.
export const dynamic = 'force-dynamic';

const SANS_ENVIRONNEMENT =
  'Choisissez d’abord l’environnement de cette discussion : un dossier de l’ordinateur, ou votre Cloud.';
const DOSSIER_REFUSE =
  'Ce dossier de travail est introuvable ou inaccessible. Choisissez un autre dossier pour cette discussion.';

export async function GET() {
  return NextResponse.json(
    {
      demo: !hasChatAI(),
      fournisseurs: fournisseursChat(),
      agent: agentDisponible(),
      transcription: await transcriptionLocaleDisponible(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export function POST(req: Request) {
  // Jetons comptés par appareil du compte (Réglages → Appareils connectés), sur le forfait unique.
  return mesurerJetons(
    (lireUsage, lireModele) => traiterChat(req, lireUsage, lireModele),
    surJetonsAppareil(req),
  );
}

async function traiterChat(
  req: Request,
  lireUsage: () => UsageJetons | undefined,
  lireModele: () => string | undefined,
) {
  const blocked = await guard(req, true);
  if (blocked) return blocked;
  // Des images (capture d'écran, images d'une vidéo) peuvent accompagner le message : le corps peut alors être plus gros, mais le texte de la
  // discussion garde sa limite habituelle (CHAT_MAX_BYTES).
  const b = await readJson(req, CHAT_MAX_BYTES_AVEC_IMAGE);
  if (!b) return fail(400, 'Requête illisible ou trop volumineuse. Raccourcissez votre message.');
  const parsed = ChatBodySchema.safeParse(b);
  if (!parsed.success) return fail(400, 'Les messages du chat sont invalides.');
  const tailleTexte = new TextEncoder().encode(
    JSON.stringify({ messages: parsed.data.messages }),
  ).length;
  if (tailleTexte > CHAT_MAX_BYTES)
    return fail(400, 'Requête illisible ou trop volumineuse. Raccourcissez votre message.');
  const a = await appelant(req);
  // Question telle que tapée : elle seule décide s'il faut naviguer ou piloter l'ordinateur.
  const dernierMessage = parsed.data.messages.at(-1);
  const questionBrute = dernierMessage?.content ?? '';
  const [choixSite, clarification] = parsed.data.messages.slice(-3, -1);
  const styleRepris =
    choixSite?.role === 'user' &&
    clarification?.role === 'assistant' &&
    clarification.content === QUESTION_PROJET_SITE
      ? styleSiteSansProjet(choixSite.content)
      : undefined;
  if (dernierMessage && styleRepris && !styleSiteSansProjet(questionBrute))
    dernierMessage.content = brouillonSite(styleRepris, questionBrute);
  // Le chef (lib/routeur.ts) choisit le spécialiste de cette demande ; tout ce qui suit l'utilise.
  // Règles d'abord ; si elles ne reconnaissent rien, le modèle chef local (s'il est configuré) tranche.
  const lireEnv = (n: string) => process.env[n];
  // Six Interprète traduit la façon de parler (oral, dictée, fautes, « j'insiste » : avec la demande d'avant) ; le
  // spécialiste reçoit cette traduction en plus des mots de la personne.
  const avant = parsed.data.messages
    .slice(0, -1)
    .findLast((m) => m.role === 'user')
    ?.content.slice(0, 400);
  const { specialite, comprise, suite } = await interpreterEtClasser(
    dernierMessage?.content ?? questionBrute,
    lireEnv,
    fetch,
    questionBrute.length <= 300 ? avant : undefined,
    parsed.data.saisie, // dictée du navigateur, du téléphone, voix transcrite par l'app de bureau, ou clavier
  );
  fixerSpecialite(specialite);
  // Commencer faible pour finir fort : Vénus par défaut, Pluton quand la personne n'est pas satisfaite de la réponse
  // précédente (lib/montee-modele.ts) ; Six le dit, car cette demande compte davantage sur le forfait.
  // Pluton n'existe que pour les forfaits payants : un compte gratuit reste sur Vénus, même s'il choisit Pluton
  // (le menu le montre indisponible), et ne monte jamais.
  const { gamme, montee } =
    a.forfait === 'gratuit'
      ? { gamme: gammeGratuite(parsed.data.gamme), montee: false }
      : gammePourDemande(
          parsed.data.gamme,
          questionBrute,
          parsed.data.messages.some((m) => m.role === 'assistant'),
        );
  fixerReglagesModele({
    gamme,
    effort: parsed.data.effort,
    conduite: parsed.data.conduite,
    // Compte sans premium : modèle léger partout, pièces SolidWorks comprises (lib/agent/cao.ts).
    premium: a.illimite,
  });
  // Discussion longue : le résumé des messages anciens (fait en arrière-plan) passe en tête, avant les messages récents.
  // Six le relit au lieu de toute la discussion (lib/memoire-discussion.ts).
  if (parsed.data.resume) parsed.data.messages.unshift(...messagesMemoire(parsed.data.resume));
  // Message qui continue le précédent (« va sur » puis « solide », « et en PDF ») : une seule demande, à traiter
  // comme telle, au lieu de repartir comme si c'était une nouvelle phrase.
  if (dernierMessage && suite)
    dernierMessage.content = `${dernierMessage.content}

(Ce message continue le précédent de la personne : les deux forment UNE seule demande.)`;
  if (dernierMessage && traductionUtile(questionBrute, comprise))
    dernierMessage.content = `${dernierMessage.content}

(Six Interprète — ce que la personne veut dire : ${comprise})`;
  const fournisseur = parsed.data.fournisseur;
  if (fournisseur && parsed.data.mode === 'sixtouch')
    return fail(400, 'Cosinus utilise la sélection automatique du fournisseur.');
  if (fournisseur && !fournisseursChat().includes(fournisseur))
    return fail(
      503,
      `${fournisseur === 'claude' ? 'Claude' : 'OpenRouter'} est indisponible sur ce serveur.`,
    );
  // Instructions de la personne (des données, pas des ordres qui changeraient les règles de Six), avant sa demande :
  // - Six (Réglages → Votre Six) : celles du compte, mêmes sur tous les appareils ; sinon celles de l'appareil ;
  // - Cosinus : les consignes globales du compte (tous les projets) et le SIX.md du dossier de travail.
  {
    const cosinus = parsed.data.mode === 'sixtouch';
    let duCompte: Instructions | null = null;
    if (a.utilisateur && travailDisponible()) {
      const id = a.utilisateur.id;
      duCompte = await modifierTravail((e) => e.instructions?.[id] ?? null).catch(() => null);
    }
    const bloc = blocInstructions({
      six: duCompte?.six || parsed.data.preferences,
      cosinus: cosinus ? duCompte?.cosinus : undefined,
      dossier: cosinus ? parsed.data.instructionsDossier : undefined,
    });
    const dernier = parsed.data.messages.at(-1);
    if (bloc && dernier) dernier.content = `${bloc}\n\nDemande actuelle :\n${dernier.content}`;
  }
  // Projet (Responsive, Chat et Cosinus) : son contexte et ses documents, lus sur le serveur, précèdent la demande.
  if (parsed.data.projetId) {
    if (!a.utilisateur) return fail(401, 'Connectez-vous pour utiliser ce projet.');
    const proprietaire = a.utilisateur.id;
    try {
      const projet = await modifierTravail((e) =>
        e.projets.find((p) => p.id === parsed.data.projetId && p.proprietaire === proprietaire),
      );
      if (!projet) return fail(404, 'Projet introuvable.');
      const dernier = parsed.data.messages.at(-1);
      if (!dernier) return fail(400, 'Demande vide.');
      dernier.content = `${contexteDuProjet(projet)}\n\nDemande actuelle :\n${dernier.content}`;
    } catch {
      return fail(503, 'Le contexte du projet est temporairement indisponible.');
    }
  }
  // Limites du forfait (session de 5 h et semaine), sur le coût réel de chaque appel au modèle ; une fois la
  // limite atteinte, les crédits d'utilisation du compte prennent le relais.
  const acces = await autoriserDemande(a);
  if (!acces.ok) return fail(402, acces.message);
  // Petit modèle local : Six décide à sa place par des règles (pièces, calculs, recherches…). Claude ou un autre
  // grand modèle : rien de tout ça, la demande va à l'agent et c'est lui qui choisit ses outils.
  const petit = modelePetit();
  const payeur = acces.credits ? a.utilisateur : null;
  // Dépense de cette demande (millièmes de dollar), pour le budget de la tâche et la jauge en direct.
  let depense = 0;
  let surDepense: ((total: number) => void) | null = null;
  surCoutDemande((entree, sortie, modele, brut) => {
    const cout = coutDemande(modele, entree, sortie, brut);
    depense += cout;
    surDepense?.(depense);
    void (payeur ? depenserCredits(payeur.id, cout) : noterUsage(a, cout));
  });
  /**
   * Une tâche d'agent commence : son budget (ce qui reste du forfait, ou des crédits ; plafonné) est relu avant chaque
   * étape, et la jauge de l'app avance en direct à chaque appel au modèle.
   */
  const preparerBudget = async (envoyer: (o: unknown) => void) => {
    const depart = depense;
    const [reste, jauge] = await Promise.all([
      budgetTache(a, acces),
      jaugeEnDirect(a.cle, a.forfait, false).catch(() => null),
    ]);
    if (jauge && !payeur) surDepense = (total) => envoyer({ type: 'quota', forfait: jauge(total) });
    return () => reste - (depense - depart);
  };
  // Spécialiste des calculs (local) : le calcul est fait par un programme Python exécuté, pas de tête.
  if (petit && specialiteCourante() === 'calcul' && dernierMessage) {
    const calcul = await calculerParCode(questionBrute, lireEnv);
    if (calcul)
      dernierMessage.content = `${consigneCalcul(calcul)}\n\nDemande actuelle :\n${dernierMessage.content}`;
  }
  // Spécialiste de l'arrière-plan (local, Windows) : une pièce demandée est construite pour de vrai dans
  // SolidWorks, par code, mesurée et vérifiée ; la réponse s'appuie sur ces mesures.
  // Seulement pour une demande faite depuis l'ordinateur lui-même, dans un dossier autorisé de l'espace.
  let pieceConstruite = false;
  let pieceTentee = false; // une pièce a été lancée dans SolidWorks (réussie ou non : la consigne le dit)
  // Correction courte juste après une demande de pièce (« j'ai dit 23 mm », « 45 ») : on reconstruit vraiment, avec
  // la demande d'origine (sinon le modèle de conversation « refait » la pièce de tête, sans rien construire).
  const demandePiece = petit
    ? demandePieceAvecCorrection(parsed.data.messages, questionBrute)
    : null;
  if (demandePiece && specialiteCourante() !== 'arriere_plan') fixerSpecialite('arriere_plan');
  // Recherche de fichiers DEMANDÉE (« va dans le dossier X, cherche-moi le fichier Y ») : seulement là où la
  // personne le dit, sur son ordinateur ; le chercheur ne fouille jamais ses fichiers de lui-même.
  const rechercheFichiers =
    petit && demandeLocale(req) ? demandeRechercheFichiers(questionBrute) : null;
  if (rechercheFichiers)
    return NextResponse.json({
      reponse: messageRecherche(rechercheFichiers, await chercherFichiers(rechercheFichiers)),
      demo: false,
    });
  // Actions simples sur SolidWorks (fermer…) : faites par code et vérifiées, pas en cliquant.
  const actionSw =
    petit && dernierMessage && demandeLocale(req)
      ? await actionSolidWorks(
          questionBrute,
          lireEnv,
          parsed.data.messages.slice(0, -1).map((m) => m.content),
        )
      : null;
  // La réponse d'une action ou d'une pièce est écrite par Six à partir de ce qui s'est VRAIMENT passé, pas par le
  // petit modèle de conversation (il déformait les mesures, oubliait le résultat ou inventait « j'ai créé »).
  if (actionSw) return NextResponse.json({ reponse: resumeAction(actionSw), demo: false });
  // Pièce : construire seulement sur une vraie demande. Une question ou une négation (« je n'ai pas demandé de
  // modéliser ») repart en conversation ; un assemblage complexe ou une demande sans cote reçoit une réponse honnête.
  const textePiece = demandePiece ?? questionBrute;
  let coteLibre = false;
  // Aussi les objets complexes demandés (« fais un drone S500 ») : sinon le modèle répondait « j'ai créé le drone ».
  // « oui » après un plan de pièces : chaque pièce est construite, mesurée et vérifiée, puis Six fait le bilan.
  const piecesValidees =
    petit && demandeLocale(req) ? planAConfirmer(parsed.data.messages, questionBrute) : null;
  if (piecesValidees) {
    const dossierPlan = parsed.data.pontEspace
      ? ''
      : await espaceAutorise(req, parsed.data.dossier).catch(() => '');
    const faites = await construirePlan(piecesValidees, lireEnv, dossierPlan || undefined);
    return NextResponse.json({ reponse: messageConstruction(faites), demo: false });
  }
  // « Invente » / « va voir sur internet » après « quelles dimensions ? » : Six s'informe sur l'objet demandé
  // juste avant et propose un plan de pièces avec des cotes, à valider (au lieu de répondre qu'il ne peut pas).
  const pieceLibre =
    petit && demandeLocale(req) ? pieceALaisserChoisir(parsed.data.messages, questionBrute) : null;
  const dossierCao = async () =>
    parsed.data.pontEspace
      ? undefined
      : (await espaceAutorise(req, parsed.data.dossier).catch(() => '')) || undefined;
  // Remarque sur la pièce qu'il vient de faire (« c'est une sphère », « il suffit d'un quart de cercle ») : Six la
  // reconstruit lui-même avec la remarque, au lieu de laisser l'agent répondre qu'il ne peut pas.
  const remarque =
    petit && !pieceLibre && demandeLocale(req) && process.platform === 'win32'
      ? remarqueSurPiece(parsed.data.messages, questionBrute)
      : null;
  if (remarque) {
    const piece = await modeliser(remarque, lireEnv, await dossierCao());
    if (piece)
      return NextResponse.json({
        reponse: `Merci, c'est noté. ${resumeCao(piece, remarque)}`,
        demo: false,
      });
  }
  const objetSeul =
    petit && !pieceLibre && !remarque && demandeLocale(req) && estNomDObjet(questionBrute)
      ? objetEnCours([...parsed.data.messages, { role: 'user', content: '' }])
      : null;
  if (objetSeul && objetSeul !== questionBrute && /^Fais /.test(objetSeul)) {
    const bilan = await concevoirEtConstruire(objetSeul, lireEnv, await dossierCao());
    if (bilan) return NextResponse.json({ reponse: bilan, demo: false });
  }
  if (pieceLibre) {
    const bilan = await concevoirEtConstruire(pieceLibre, lireEnv, await dossierCao());
    return NextResponse.json({
      reponse: bilan ?? reponseSansConstruction('hors_portee', pieceLibre),
      demo: false,
    });
  }
  const plusieursEtapes = demandeEnPlusieursEtapes(questionBrute);
  if (petit && !plusieursEtapes && concernePiece(textePiece) && demandeLocale(req)) {
    const intention = intentionCao(textePiece);
    if (intention === 'construire') fixerSpecialite('arriere_plan');
    else if (intention === 'pas_une_demande') fixerSpecialite('conversation');
    else if (intention === 'hors_portee') {
      // Objet complexe : le chercheur s'informe, le chef découpe, le modélisateur construit — entre eux, sans
      // redemander à la personne ; elle reçoit le bilan (sources, cotes choisies, mesures).
      const bilan = await concevoirEtConstruire(textePiece, lireEnv, await dossierCao());
      return NextResponse.json({
        reponse: bilan ?? reponseSansConstruction(intention, textePiece),
        demo: false,
      });
    } else {
      // Forme simple sans cotes : Six choisit des cotes courantes et construit (il le dit dans son bilan).
      fixerSpecialite('arriere_plan');
      coteLibre = true;
    }
  }
  if (
    petit &&
    !actionSw &&
    specialiteCourante() === 'arriere_plan' &&
    !plusieursEtapes &&
    dernierMessage &&
    demandeLocale(req)
  ) {
    const dossierLocal = parsed.data.pontEspace
      ? ''
      : await espaceAutorise(req, parsed.data.dossier).catch(() => '');
    const piece = await modeliser(
      coteLibre
        ? `${demandePiece ?? questionBrute}\n(Aucune cote donnée : choisis des dimensions courantes et réalistes, en mm.)`
        : (demandePiece ?? questionBrute),
      lireEnv,
      dossierLocal || undefined,
    );
    pieceConstruite = Boolean(piece?.resultat.ok);
    pieceTentee = Boolean(piece);
    if (piece)
      return NextResponse.json({
        reponse: resumeCao(piece, demandePiece ?? questionBrute),
        demo: false,
      });
  }
  if (!parsed.data.projetId && styleSiteSansProjet(questionBrute))
    return NextResponse.json({ reponse: QUESTION_PROJET_SITE, demo: false });
  const identite = reponseCreateur(questionBrute);
  if (identite) return NextResponse.json({ reponse: identite, demo: !hasChatAI() });
  // Cosinus avec une IA capable d'agir (Claude ou IA locale) : l'agent utilise ses outils et la réponse arrive en
  // flux NDJSON, une ligne par étape ({type:'etape'}), puis la fin ({type:'fin'}) ou une erreur ({type:'erreur'}).
  // Chat de l'app de bureau : une demande qui passe par le web (ouvrir un site, chercher, cliquer…) est confiée à
  // l'agent avec le navigateur interne, sans espace de travail ni fichiers.
  const derniereQuestion = parsed.data.messages.at(-1)?.content ?? '';
  // Tâche de l'agent : les messages envoyés pendant le travail y sont déposés (lib/agent/messages-arrives.ts).
  const tache = parsed.data.tache;
  // App de bureau, compte connecté : Six peut piloter l'ordinateur (le résultat de chaque action revient du même
  // compte, voir lib/agent/pont-ordinateur.ts).
  const compte = a.utilisateur?.id;
  // Pièce déjà construite par code : pas besoin de piloter la souris pour cette demande.
  const ordinateurPermis =
    parsed.data.ordinateur === true && Boolean(compte) && !process.env.VERCEL && !pieceConstruite;
  // Honnêteté : une action sur l'ordinateur demandée alors que Six n'a aucun moyen de la faire ici (Chat dans le
  // navigateur, pas d'app de bureau) ne doit jamais être annoncée comme faite (« SolidWorks est fermé » inventé).
  // Une pièce demandée mais jamais lancée dans SolidWorks (non reconnue, ordinateur distant…) : idem, jamais
  // « j'ai créé » (cas réel : « fais une sphère… » a reçu « J'ai créé la sphère » sans rien construire).
  const sansMoyenDAgir =
    !pieceConstruite &&
    !pieceTentee &&
    ((!ordinateurPermis &&
      (specialiteCourante() === 'ordinateur' ||
        (specialiteCourante() === 'arriere_plan' && parsed.data.mode !== 'sixtouch'))) ||
      (concernePiece(questionBrute) && !ordinateurPermis));
  if (sansMoyenDAgir && dernierMessage)
    dernierMessage.content = `${CONSIGNE_SANS_ACTION}\n\nDemande actuelle :\n${dernierMessage.content}`;
  if (process.env.NODE_ENV !== 'production' && parsed.data.ordinateur)
    console.info(`[ordinateur] demandé par l'app de bureau ; compte connecté : ${Boolean(compte)}`);
  // SolidWorks sur cet ordinateur : l'agent peut construire une pièce lui-même (outil modeliser_piece), au lieu
  // de répondre qu'il ne peut pas ouvrir SolidWorks quand la phrase n'a pas été reconnue comme une demande de pièce.
  // Six en ligne : le serveur écrit la pièce (Claude) et l'app de bureau la construit dans le SolidWorks de la
  // personne (apps/bureau/cao.cjs) ; aucune clé ni aucun modèle sur l'ordinateur.
  // La photo jointe au message (l'objet à modéliser) va aussi au modélisateur : il voit ce que la personne montre.
  const images = [...(parsed.data.images ?? [])];
  /** Messages reçus en plein travail : leurs photos rejoignent celles que voit le modélisateur. */
  const recevoirArrivees = (tache: string) => {
    const m = prendreMessages(tache);
    for (const a of m) if (a.images?.length) images.unshift(...a.images);
    images.splice(8);
    return m;
  };
  /**
   * Navigateur interne de l'agent. Six en ligne dans l'app de bureau : celui de l'app (le serveur n'en a pas), chaque
   * geste passant par le pont de l'ordinateur. Six local : Edge ou Chrome de l'ordinateur (lib/navigateur-distant.ts).
   * Ailleurs (Six en ligne dans un navigateur web) : aucun, plutôt qu'un outil qui échoue à chaque essai.
   */
  const navigateurAgent = (envoyer: (o: unknown) => void) => {
    const surEtat = (etat: { session: string; url: string; titre?: string }) =>
      envoyer({ type: 'navigateur', ...etat });
    if (ordinateurPermis && compte)
      return {
        session: parsed.data.navigateurSession,
        surEtat,
        agir: navigateurDuBureau((args) =>
          demanderAuClient(compte, envoyer, args, req.signal, 'ordinateur', 60_000),
        ),
      };
    if (demandeLocale(req)) return { session: parsed.data.navigateurSession, surEtat };
    return undefined;
  };
  const outilCao = (dossier?: string, envoyer?: (o: unknown) => void) => {
    if (demandeLocale(req) && process.platform === 'win32')
      return {
        modeliser: async (d: string) => {
          const p = await modeliser(d, lireEnv, dossier, fetch, true, undefined, images);
          return p ? resumeCao(p, d) : 'SolidWorks n’a pas pu construire cette pièce ici.';
        },
      };
    if (
      !envoyer ||
      !ordinateurPermis ||
      parsed.data.cao !== true ||
      !compte ||
      !lireEnv('ANTHROPIC_API_KEY')
    )
      return undefined;
    return {
      modeliser: async (d: string) => {
        let raison = '';
        const p = await modeliser(
          d,
          lireEnv,
          dossier,
          fetch,
          true,
          async (programme) => {
            const texte = await demanderAuClient(
              compte,
              envoyer,
              { action: 'cao', programme, ...(dossier ? { dossier } : {}) },
              req.signal,
              'ordinateur',
              240_000,
            );
            try {
              return JSON.parse(texte) as ResultatCao;
            } catch {
              raison = texte; // refus, SolidWorks absent, délai dépassé : on s'arrête là
              return null;
            }
          },
          images,
        );
        return p
          ? resumeCao(p, d)
          : `SolidWorks n’a pas pu construire cette pièce${raison ? ` : ${raison}` : '.'}`;
      },
    };
  };
  const ordinateurPour = (envoyer: (o: unknown) => void) =>
    ordinateurPermis && compte
      ? {
          demander: (args: Record<string, unknown>) =>
            demanderAuClient(compte, envoyer, args, req.signal),
          gestes: parsed.data.ordinateurGestes === true,
        }
      : undefined;
  // Question qui demande de s'informer sur internet (recherche demandée, information récente, sources) : Six cherche,
  // lit plusieurs pages en même temps et cite ses sources [n], comme un moteur de réponse. Sur toutes les versions de
  // l'app (web, iPhone, Android, Six pour Windows), pas seulement dans l'app de bureau qui a un navigateur interne :
  // les recherches et les lectures de pages se font alors sur le serveur.
  const rechercheEnLigne =
    parsed.data.mode !== 'sixtouch' &&
    !sansMoyenDAgir &&
    (specialiteCourante() === 'recherche' || demandeRechercheDiscussion(parsed.data.messages));
  if (
    parsed.data.mode !== 'sixtouch' &&
    !fournisseur &&
    parsed.data.vocal !== true &&
    !process.env.VERCEL &&
    agentDisponible() &&
    ((parsed.data.navigateur === true &&
      (!petit ||
        demandeNavigation(questionBrute) ||
        specialiteCourante() === 'recherche' ||
        plusieursEtapes ||
        (ordinateurPermis &&
          (demandeOrdinateur(questionBrute) || concernePiece(questionBrute))))) ||
      rechercheEnLigne)
  ) {
    const messages = parsed.data.messages;
    const encodeur = new TextEncoder();
    const flux = new ReadableStream<Uint8Array>({
      async start(c) {
        if (tache) ouvrirTache(tache); // les messages envoyés pendant le travail arrivent ici
        const envoyer = (o: unknown) => c.enqueue(encodeur.encode(`${JSON.stringify(o)}\n`));
        try {
          const budget = await preparerBudget(envoyer);
          if (montee) envoyer({ type: 'etape', texte: ANNONCE_MONTEE });
          const r = await executerAgent({
            budget,
            historique: messages.slice(0, -1),
            question: derniereQuestion,
            images: parsed.data.images,
            premium: a.illimite,
            recherche: rechercheEnLigne,
            ctx: {
              espace: '', // le Chat n'a pas d'espace de travail
              // Le Chat génère (pièces, documents…) et agit dans le navigateur interne, jamais sur l'ordinateur : ça,
              // c'est Cosinus, l'agent complet.
              ordinateur: undefined,
              cao: outilCao(undefined, envoyer),
              navigateur: navigateurAgent(envoyer),
            },
            surEtape: (texte) => envoyer({ type: 'etape', texte }),
            surAction: (action) => envoyer({ type: 'action', action }),
            annulation: req.signal,
            arrivees: () => (tache ? recevoirArrivees(tache) : []),
          });
          envoyer({
            type: 'fin',
            // Messages arrivés trop tard pour cette tâche : l'app les envoie ensuite, rien n'est perdu.
            nonRecus: tache ? fermerTache(tache) : [],
            reponse: corrigerIdentite(r.reponse),
            etapes: r.etapes,
            actions: r.actions,
            ...(r.sources?.length ? { sources: r.sources } : {}),
            usage: lireUsage(),
            modele: lireModele(),
          });
        } catch (e) {
          envoyer({
            type: 'erreur',
            error: e instanceof ProviderError ? e.message : 'Erreur inattendue. Réessayez.',
            nonRecus: tache ? fermerTache(tache) : [],
          });
        } finally {
          c.close();
        }
      },
    });
    return new Response(flux, {
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      },
    });
  }

  if (parsed.data.mode === 'sixtouch' && agentDisponible()) {
    const messages = parsed.data.messages;
    const derniere = messages[messages.length - 1];
    const encodeur = new TextEncoder();
    // Environnement cloud : ses fichiers sont copiés dans un dossier temporaire, l'agent y travaille, puis ce qui
    // a changé repart dans le Cloud (lib/cloud-cosinus.ts). Demande un compte connecté.
    let cloud: {
      jeton: string;
      userId: string;
      env: EnvironnementCloud;
      dossier: string;
      avant: Map<string, string>;
    } | null = null;
    if (parsed.data.cloud) {
      const u = await utilisateurDeRequete(req);
      const jeton = /^Bearer\s+(\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
      if (!u || !jeton)
        return fail(401, 'Connectez-vous à votre compte Six pour travailler dans le Cloud.');
      try {
        const envs = await environnementsCloud(jeton, u.id);
        const env =
          parsed.data.cloud === 'auto'
            ? choisirAuto(envs, derniere.content)
            : envs.find((e) => e.id === parsed.data.cloud);
        if (!env) return fail(404, 'Environnement cloud introuvable.');
        cloud = { jeton, userId: u.id, env, ...(await materialiser(jeton, env.id)) };
      } catch (e) {
        return fail(400, e instanceof ErreurCloud ? e.message : 'Cloud indisponible.');
      }
    }
    // Fichiers et anciens documents de la personne : seulement en local (voir lib/agent/outils.ts).
    const espaceServeur = cloud ? cloud.dossier : await espacePourDemande(req, parsed.data.dossier);
    // Six en ligne, dossier sur l'ordinateur : l'app de bureau fait le lien (dossier temporaire ici).
    const viaPont = Boolean(
      !cloud && parsed.data.dossier && !espaceServeur && parsed.data.pontEspace && compte,
    );
    const temporaire = viaPont ? await mkdtemp(nodePath.join(tmpdir(), 'six-pont-')) : '';
    const espace = espaceServeur || temporaire;
    if (!cloud && parsed.data.dossier && !espace) return fail(400, DOSSIER_REFUSE);
    // Cosinus ne travaille jamais sans environnement (dossier de l'ordinateur ou Cloud).
    if (!cloud && !parsed.data.dossier) return fail(400, SANS_ENVIRONNEMENT);
    // Autres dossiers de l'environnement : lisibles par Six (jamais modifiés), seulement en local.
    const lecture =
      espace && !cloud
        ? (await Promise.all((parsed.data.dossiersLecture ?? []).map(dossierChoisi))).filter(
            Boolean,
          )
        : [];
    const flux = new ReadableStream<Uint8Array>({
      async start(c) {
        if (tache) ouvrirTache(tache); // les messages envoyés pendant le travail arrivent ici
        const envoyer = (o: unknown) => c.enqueue(encodeur.encode(`${JSON.stringify(o)}\n`));
        try {
          if (cloud)
            envoyer({
              type: 'etape',
              texte: `Six travaille dans le Cloud : « ${cloud.env.nom} »${cloud.env.depot_github ? ` (${cloud.env.depot_github})` : ''}`,
            });
          const budget = await preparerBudget(envoyer);
          if (montee) envoyer({ type: 'etape', texte: ANNONCE_MONTEE });
          const r = await executerAgent({
            budget,
            historique: messages.slice(0, -1),
            question: derniere.content,
            skill: parsed.data.skill,
            capacites: parsed.data.capacites,
            recherche: demandeRechercheDiscussion(messages),
            images: parsed.data.images,
            premium: a.illimite,
            ctx: {
              espace,
              ...(viaPont && compte
                ? { pont: creerPontEspace(compte, envoyer, temporaire, req.signal) }
                : {}),
              ordinateur: cloud ? undefined : ordinateurPour(envoyer),
              cao: cloud ? undefined : outilCao(espace || undefined, envoyer),
              // Environnement relié à un projet Supabase : Six y applique du SQL, après l'accord de la personne.
              ...(cloud?.env.supabase_projet && compte
                ? {
                    supabase: {
                      projet: cloud.env.supabase_projet,
                      appliquer: async (sql: string, but: string) => {
                        const projet = cloud?.env.supabase_projet ?? '';
                        const reponse = await demanderAuClient(
                          compte,
                          envoyer,
                          { titre: 'Appliquer ce SQL dans Supabase ?', but, sql, projet },
                          req.signal,
                          'accord',
                        );
                        if (reponse !== 'oui')
                          return 'La personne a refusé ce script : ne l’applique pas et demande-lui ce qu’elle souhaite.';
                        const chiffre = await lireLienSupabase(compte);
                        if (!chiffre)
                          return 'Supabase n’est pas relié : la personne doit le relier dans Réglages → Plug-ins.';
                        return executerSql(
                          ouvrirSecret(chiffre, `supabase:${compte}`),
                          projet,
                          sql,
                        );
                      },
                    },
                  }
                : {}),
              horsDossier: { toutLePc: false, chemins: lecture },
              corpus: !cloud && !viaPont && Boolean(espace) && (await corpusDisponible()),
              ...(espace && !cloud && !process.env.VERCEL
                ? { navigateur: navigateurAgent(envoyer) }
                : {}),
            },
            surEtape: (texte) => envoyer({ type: 'etape', texte }),
            surPlan: (taches) => envoyer({ type: 'plan', taches }),
            surAction: (action) => envoyer({ type: 'action', action }),
            annulation: req.signal,
            arrivees: () => (tache ? recevoirArrivees(tache) : []),
          });
          envoyer({
            type: 'fin',
            // Messages arrivés trop tard pour cette tâche : l'app les envoie ensuite, rien n'est perdu.
            nonRecus: tache ? fermerTache(tache) : [],
            reponse:
              corrigerIdentite(r.reponse) ||
              'Travail terminé, mais Six n’a pas écrit de résumé. Regardez vos fichiers.',
            etapes: r.etapes,
            actions: r.actions,
            fichiers: r.fichiers,
            cloudFichiers: cloud?.env.id,
            plan: r.plan,
            ...(r.sources?.length ? { sources: r.sources } : {}),
            usage: lireUsage(),
            modele: lireModele(),
          });
        } catch (e) {
          envoyer({
            type: 'erreur',
            error: e instanceof ProviderError ? e.message : 'Erreur inattendue. Réessayez.',
            nonRecus: tache ? fermerTache(tache) : [],
          });
        }
        if (temporaire) await rm(temporaire, { recursive: true, force: true }).catch(() => {});
        if (cloud) {
          const travail = cloud;
          // Ce que Six a créé ou modifié repart dans le Cloud ; le dossier temporaire est effacé.
          await synchroniser(
            cloud.jeton,
            cloud.userId,
            cloud.env.id,
            cloud.dossier,
            cloud.avant,
            // Environnement relié à un dépôt GitHub : le travail de Six y est aussi enregistré, en un commit.
            cloud.env.depot_github
              ? async (changes) => {
                  const env = travail.env;
                  try {
                    const lien = await lireLienGithub(travail.userId);
                    if (!lien) throw new ErreurGithub('Reliez GitHub dans Réglages → Plug-ins.');
                    const url = await publierSurGithub(
                      await jetonInstallation(lien.installation_id),
                      env.depot_github ?? '',
                      env.branche ?? '',
                      changes,
                      `Six : ${derniere.content.replace(/\s+/g, ' ').slice(0, 72)}`,
                    );
                    if (url)
                      envoyer({
                        type: 'etape',
                        texte: `Travail enregistré sur GitHub (${env.depot_github}) : ${url}`,
                      });
                  } catch (e) {
                    envoyer({
                      type: 'etape',
                      texte: `Pas d’enregistrement sur GitHub : ${e instanceof Error ? e.message : 'erreur'}`,
                    });
                  }
                }
              : undefined,
          ).catch(() =>
            envoyer({
              type: 'etape',
              texte: 'Attention : la copie des résultats vers le Cloud a échoué.',
            }),
          );
        }
        c.close();
      },
    });
    return new Response(flux, {
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      },
    });
  }
  try {
    const resultat = await chat(
      parsed.data.messages,
      a.illimite,
      parsed.data.images,
      parsed.data.mode,
      parsed.data.skill,
      parsed.data.vocal === true,
      fournisseur,
    );
    return NextResponse.json({
      ...resultat,
      ...(montee ? { reponse: `${resultat.reponse}\n\n_${ANNONCE_MONTEE}_` } : {}),
      usage: lireUsage(),
      modele: lireModele(),
    });
  } catch (e) {
    return providerFail(e);
  }
}

/** La traduction n'est ajoutée que si elle dit autre chose que les mots de la personne. */
function traductionUtile(question: string, comprise: string): boolean {
  const n = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return Boolean(comprise) && n(comprise) !== n(question);
}
