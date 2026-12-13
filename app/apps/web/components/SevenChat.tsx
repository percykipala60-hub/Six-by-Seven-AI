'use client';
import { CarteFichier } from './CarteFichier';
import { phraseAccueil } from '@/lib/accueil';
import {
  appliquerCorrection,
  correctionEnDirectAcceptable,
  type CorrectionEnCours,
  morceauACorriger,
} from '@/lib/correction-dictee';
import { ecouterCompte, lireCompte } from '@/lib/compte';
import { fetchAvecReprises } from '@/lib/reconnexion';
import { demandeCao, formatsParDefaut } from '@/lib/routeur-regles';
import { demandeNavigateurInterne } from '@/lib/agent/demande-navigation';
import { useConfirmer } from './Confirmer';
import { copierTexte } from '@/lib/presse-papiers';
import Image from 'next/image';
import { cleHistorique, compteHistorique } from '@/lib/historique-compte';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useLayoutEffect,
} from 'react';
import { mouvementReduit } from '@/lib/accessibilite';
import { lireInstructions, notifierFinReponse } from '@/lib/preferences';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppBar } from './AppBar';
import { Icon } from './Icon';
import { terminalDisponible } from './Terminal';
import { publierFil, publierPieces } from '@/lib/fil-flottant';
import { imagePourEnvoi } from '@/lib/format-image';
import { useRemote } from './RemoteDiscussion';
import { useDiscussionDistante } from '@/lib/remote-distant';
import { useDiscussionsServies } from '@/lib/remote-presence';
import { ChoixOrdinateur } from './ChoixOrdinateur';
import { envoyerTache, ordinateurAppaire } from '@/lib/ordinateurs';
import { supabase } from '@/lib/supabase';
import { ActionsAgent } from './ActionsAgent';
import { PagesOuvertes, reduireApercu } from './PagesOuvertes';
import { TexteMis } from './TexteMis';
import { ajouterActionSix, brancherTerminalSix, ligneAction } from '@/lib/terminal-six';
import type { ActionAgent } from '@/lib/actions-agent';
import {
  lireCommandeDistante,
  type CommandeDistante,
  type EvenementDirect,
  type GenreEvenement,
  type PieceEnvoyee,
} from '@/lib/remote-direct';
import { demanderFichier, publierEspace, SEPARATEUR } from '@/lib/remote-espace';
import {
  imageEnDataUrl,
  lienTelechargement,
  lirePiece,
  ouvrirPiece,
  televerserFichiers,
  televerserPiece,
} from '@/lib/remote-fichiers';
import { lirePptx } from '@/lib/lire-pptx';
import { BoutonRemote, PanneauSession } from './PanneauSession';
import { BoutonPartager } from './BoutonPartager';
import {
  indicesPartages,
  lirePartage,
  mettreAJourPartage,
  partageDeDiscussion,
  retenirPartage,
} from '@/lib/cloud';
import {
  caoIntegree,
  estAppWindows,
  estBureau,
  navigateurIntegre,
  ouvrirVSCodeBureau,
  pontVoixBureau,
  transcrireSurBureau,
} from '@/lib/plateforme';
import { CarteLieux } from './CarteLieux';
import { lireDocx, texteDeBlocs } from '@/lib/docx';
import { NOM_TEXTE_COLLE, extraitTexte, piecesDuCollage } from '@/lib/collage';
import {
  mettreEnFile,
  regrouperFile,
  rendreALaSaisie,
  retirerDeFile,
  type MessageEnFile,
} from '@/lib/file-messages';
import {
  environnementDuDossier,
  lireEnvironnement,
  lireEnvironnements,
  lireEnvironnementsCloud,
  utiliserEnvironnement,
  type Environnement,
} from '@/lib/environnements';
import { changerVersion, jusquA, nouvelleVersion } from '@/lib/versions';
import { ActionsMessage } from './ActionsMessage';
import { CarteEnvironnements, cheminDuFichierAttendu, useEtatEspace } from './ChoixEnvironnement';
import { PlanTaches } from './PlanTaches';
import { Logo } from './Logo';
import { PiecesJointes } from './PiecesJointes';
import { ArtefactPanneau, Artefacts, type ArtefactOuvert, type FichierApercu } from './Artefacts';
import { avecDossier, espaceSurOrdinateur, lireInstructionsDossier } from '@/lib/recuperer';
import { brouillonSite, STYLES_SITE } from '@/lib/styles-site';
import { CREATIONS_ARTEFACTS } from '@/lib/creation-artefacts';
import { THEMES } from '@/lib/presentation';
import { lireCapacites, normaliserCapacites } from '@/lib/capacites';
import { extraireArtefacts, genreArtefact, versionsDe } from '@/lib/artefacts';
import { extrairePdf } from '@/lib/lire-document';
import { lireSkillDefaut, type ChoixSkill } from '@/lib/skills-cosinus';
import { ChoixConduite, ChoixModele } from './ChoixModele';
import { EVENEMENT_QUOTA, JaugeQuota } from './JaugeQuota';
import { CarteLimite, parleDeLimite } from './CarteLimite';
import {
  ajouterALaTacheLocale,
  moteurLocalDisponible,
  reponseMoteurLocal,
} from '@/lib/agent-local';
import { gammePourDemande } from '@/lib/montee-modele';
import type { EtatUsage } from '@/lib/forfaits';
import { ecrireReglagesModele, lireReglagesModele } from '@/lib/reglages-modele';
import { commandesPour, lireCommande, texteCommande, type Commande } from '@/lib/commandes-slash';
import { MenuSlash } from './MenuSlash';
import { ecouterPhrase } from '@/lib/ecoute';
import type { SourceSaisie } from '@/lib/api-schemas';
import { estLangueVoix, type LangueVoix } from '@/lib/langues-voix';
import { lireAvecElevenLabs } from '@/lib/lecture-elevenlabs';
import {
  trouverVoixElevenLabs,
  VOIX_ELEVENLABS_AUTO,
  voixElevenLabsPourLecture,
} from '@/lib/voix-elevenlabs';
import {
  audioMicro,
  bcp47,
  chargerVoix,
  choisirVoix,
  estPhraseFantome,
  lirePreferencesVoix,
  passagesALire,
  texteALire,
} from '@/lib/voix';
import { VoixOrbe, type PhaseVoix } from './VoixOrbe';
import {
  BoutonsVolet,
  adopterBrouillonNav,
  GRAND_VOLET,
  Volet,
  garderOngletVolet,
  lireReglagesVolet,
  type OngletVolet,
} from './Volet';
import { memoireActive } from '@/lib/memoire';
import { entetesCompte } from '@/lib/premium-client';
import { executerEspace, executerOrdinateur, pontOrdinateur } from '@/lib/ordinateur-client';
import {
  CHAT_MAX_BYTES,
  CHAT_MAX_CONTENT,
  CHAT_MAX_MESSAGES,
  type FournisseurChat,
} from '@/lib/api-schemas';
import { detecterOrdre } from '@/lib/seven-ordres';
import type { ChatMessage, ChatResult, PieceAffichee, UsageJetons } from '@/lib/types';
import { lierCitations, type SourceWeb } from '@/lib/agent/sources-web';
import { SourcesWeb } from './SourcesWeb';
import {
  ICONE_PIECE,
  IMAGES_MAX,
  lireImage,
  lireVideo,
  pieceCapture,
  versAffichage,
  type Piece,
} from '@/lib/pieces-jointes';
import {
  titreDe,
  MAX_MSG,
  CLE_BROUILLON_PROJET,
  ecouterChats,
  garderChat,
  garderResume,
  lireChat,
  nouvelId,
  type ModeChat,
} from '@/lib/seven-chats';
import {
  aCompacter,
  couverts,
  extraitAResumer,
  repere,
  type ResumeDiscussion,
} from '@/lib/memoire-discussion';

// Les discussions sont gardées sur l'appareil (lib/seven-chats), tant que la mémoire de Six est active.
// Un document importé (texte ou PDF) est envoyé dans le message : on le borne pour
// rester dans la limite du serveur (20 000 caractères) et raisonnable côté coûts.
const TAILLE_DOC_MAX = 12_000;
/** Discussion Remote que l'ordinateur ne sert plus (Six fermé ou déconnecté, Remote arrêté). */
const INDISPONIBLE =
  'Cette discussion n’est plus disponible : l’ordinateur qui la partageait a fermé Six, s’est déconnecté ou a arrêté le Remote.';
const MAX_FICHIER = 50 * 1024 * 1024;
const MAX_VIDEO = 500 * 1024 * 1024; // lue sur l'appareil, seules quelques images partent
// Document joint sans question : Six dit en bref ce qu'il a compris, sans reproduire le fichier.
const CONSIGNE_DOCUMENT =
  '— Consigne de réponse : en 6 lignes maximum, dis-moi en BREF et clairement ce que tu as compris de ce document : sa nature, son sujet et 3 à 4 points clés en puces. Ne reproduis surtout pas son contenu.';
const encoder = new TextEncoder();

/**
 * Affiche une réponse qui vient d'arriver mot après mot, au lieu d'un bloc qui surgit d'un coup.
 * Durée bornée (environ 2,5 s même pour un long texte) ; rien d'animé si la personne préfère moins
 * d'animations. `onPas` est appelé à chaque étape (le fil suit l'écriture).
 */
function TexteProgressif({ texte, onPas }: { texte: string; onPas?: () => void }) {
  const morceaux = useMemo(() => texte.split(/(\s+)/), [texte]);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (mouvementReduit()) {
      setN(morceaux.length);
      return;
    }
    const pas = Math.max(1, Math.ceil(morceaux.length / 160)); // ~160 étapes au plus
    const t = setInterval(() => {
      setN((x) => {
        const suivant = Math.min(morceaux.length, x + pas);
        if (suivant >= morceaux.length) clearInterval(t);
        return suivant;
      });
    }, 16);
    return () => clearInterval(t);
  }, [morceaux]);
  useEffect(() => {
    onPas?.();
  }, [n, onPas]);
  if (n >= morceaux.length) return <TexteMis texte={texte} />;
  // Pendant l'écriture : la partie visible est cachée aux lecteurs d'écran, qui lisent la réponse
  // entière une seule fois (sinon le fil, annoncé à voix haute, répéterait chaque étape).
  return (
    <>
      <div aria-hidden="true">
        <TexteMis texte={morceaux.slice(0, n).join('')} />
      </div>
      <span className="sr">{texte}</span>
    </>
  );
}

function preparerRequete(historique: ChatMessage[], content: string): string {
  const dernier: ChatMessage = { role: 'user', content };
  // Les aperçus des pièces jointes restent sur l'appareil : seuls le rôle et le texte partent au serveur.
  const serialiser = (messages: ChatMessage[]) =>
    JSON.stringify({ messages: messages.map(({ role, content }) => ({ role, content })) });
  let corps = serialiser([dernier]);
  if (content.length > CHAT_MAX_CONTENT || encoder.encode(corps).length > CHAT_MAX_BYTES) {
    throw new Error('Le message est trop long. Raccourcis-le avant de réessayer.');
  }
  const contexte = [dernier];
  // Les messages vides (pièce jointe seule) sont sautés ; un message très long (un rapport) est raccourci au lieu de
  // couper toute la mémoire de la discussion avant lui.
  const raccourcir = (t: string, max: number) =>
    t.length <= max
      ? t
      : `${t.slice(0, Math.floor(max * 0.7))}
[…]
${t.slice(-Math.floor(max * 0.25))}`;
  for (const message of historique.slice(-(CHAT_MAX_MESSAGES - 1)).reverse()) {
    if (!message.content.trim()) continue;
    let m = { ...message, content: raccourcir(message.content, CHAT_MAX_CONTENT) };
    let candidat = serialiser([m, ...contexte]);
    if (encoder.encode(candidat).length > CHAT_MAX_BYTES) {
      m = { ...message, content: raccourcir(message.content, 1_500) };
      candidat = serialiser([m, ...contexte]);
      if (encoder.encode(candidat).length > CHAT_MAX_BYTES) break;
    }
    contexte.unshift(m);
    corps = candidat;
  }
  return corps;
}

// Web Speech API : la dictée se fait dans le navigateur, aucune clé serveur n'est requise.
// Pris en charge par Chrome, Edge et Safari ; pas par Firefox (on le détecte honnêtement).
interface ReconnaissanceVocale {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type ConstructeurReconnaissance = new () => ReconnaissanceVocale;

function constructeurReconnaissance(): ConstructeurReconnaissance | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (
    (w.SpeechRecognition as ConstructeurReconnaissance | undefined) ??
    (w.webkitSpeechRecognition as ConstructeurReconnaissance | undefined) ??
    null
  );
}

export function dicteeDisponible(): boolean {
  return constructeurReconnaissance() !== null;
}

/** Erreur de micro dont le message s'affiche tel quel. */
class ErreurMicro extends Error {}

const MESSAGE_PAS_DE_MICRO =
  'Aucun micro détecté sur cet appareil. Branchez un micro ou écrivez votre message.';

async function plateforme(): Promise<'ios' | 'android' | 'web'> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    const p = Capacitor.getPlatform();
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}

/** Où réactiver le micro après un refus, selon l'appareil. */
async function messageMicroRefuse(): Promise<string> {
  const p = await plateforme();
  if (p === 'ios')
    return 'Accès au micro refusé. Ouvrez Réglages > Six, activez Micro et Reconnaissance vocale, puis réessayez.';
  if (p === 'android')
    return 'Accès au micro refusé. Ouvrez Paramètres > Applications > Six > Autorisations, activez Micro, puis réessayez.';
  return 'Accès au micro refusé. Autorisez le micro pour ce site : cliquez sur l’icône 🔒 (ou ℹ️) à gauche de l’adresse, puis autorisez le microphone.';
}

/** Message à afficher quand la dictée échoue ('' : arrêtée par la personne, rien à dire). */
async function messageErreurDictee(e: unknown): Promise<string> {
  if (e instanceof ErreurMicro) return e.message;
  const m = e instanceof Error ? e.message : '';
  if (m === 'Dictée arrêtée.') return '';
  if (m === 'refus') return messageMicroRefuse();
  if (m === 'dictée vide') return 'Je n’ai rien entendu. Réessayez en parlant juste après le clic.';
  return 'La dictée a échoué. Réessayez, ou écrivez votre message.';
}

/** Écoute le micro et résout avec le texte dicté selon les réglages de voix. */
function dicterTexte(signal: AbortSignal): Promise<string> {
  const Ctor = constructeurReconnaissance();
  return new Promise((resolve, reject) => {
    if (!Ctor) {
      reject(new Error('non supporté'));
      return;
    }
    const rec = new Ctor();
    rec.lang = bcp47(lirePreferencesVoix().langue);
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let recu = '';
    rec.onresult = (e) => {
      recu = e.results[0]?.[0]?.transcript ?? '';
    };
    const arreter = () => {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.stop();
      reject(new Error('Dictée arrêtée.'));
    };
    signal.addEventListener('abort', arreter, { once: true });
    rec.onerror = (e) => {
      signal.removeEventListener('abort', arreter);
      const code = e?.error ?? '';
      if (code === 'not-allowed') reject(new Error('refus'));
      else if (code === 'service-not-allowed')
        reject(
          new ErreurMicro(
            'Le service de dictée est indisponible dans cette application. La transcription audio doit être configurée sur le serveur.',
          ),
        );
      else if (code === 'no-speech') reject(new Error('dictée vide'));
      else if (code === 'audio-capture') reject(new ErreurMicro(MESSAGE_PAS_DE_MICRO));
      // « network » : soit pas d'Internet, soit un navigateur sans accès au service de reconnaissance vocale
      // (Electron, certains Chromium) ; on ne prétend pas que la connexion est en cause.
      else if (code === 'network')
        reject(
          new ErreurMicro(
            navigator.onLine
              ? 'La dictée de ce navigateur ne répond pas. Réessayez, ou écrivez votre message.'
              : 'Pas de connexion Internet : la dictée ne peut pas fonctionner. Écrivez votre message en attendant.',
          ),
        );
      else reject(new Error('erreur dictée'));
    };
    rec.onend = () => {
      signal.removeEventListener('abort', arreter);
      if (recu) resolve(recu);
      else reject(new Error('dictée vide'));
    };
    try {
      rec.start();
    } catch {
      signal.removeEventListener('abort', arreter);
      reject(new Error('micro indisponible'));
    }
  });
}

/**
 * L'espace « Chat » : la conversation libre avec Six, comme une page dédiée
 * de l'app (même modèle que « Quoi dire ? » ou « Espace jeu »). On discute avec Six
 * comme avec un assistant généraliste ; elle connaît parfaitement son identité et celle de Six.
 * L'historique reste sur l'appareil (localStorage). Trois entrées en plus du texte :
 * import de documents (texte/PDF), messages vocaux (transcription), et ordres de pilotage
 * (« ouvre les réglages ») que Six exécute directement.
 */
/**
 * Écran de discussion, en deux espaces :
 * - « chat » (/chat) : discussion libre avec Six, sans navigateur ni fichiers ;
 * - « sixtouch » (/cosinus) : Six travaille pour toi (agent) ; seul espace avec le volet navigateur et fichiers.
 */
/** Ajoute le texte dicté à ce qui était déjà écrit dans la barre. */
function joindreTexte(avant: string, dit: string): string {
  return avant.trim() ? `${avant.trimEnd()} ${dit}` : dit;
}

export function SevenChatPage({ mode = 'chat' }: { mode?: ModeChat } = {}) {
  const router = useRouter();
  const sixtouch = mode === 'sixtouch';
  // Téléphone : pas de navigateur (trop encombrant), seulement les fichiers.
  const [telephone, setTelephone] = useState(false);
  // App d'ordinateur (Electron ou Six pour Windows) : environnements, fichiers et outils de l'ordinateur. Le web et
  // le téléphone passent par un ordinateur appairé.
  const [bureau, setBureau] = useState(false);
  // Navigateur intégré : seulement dans l'app qui le fournit (Electron aujourd'hui), jamais sur le site ni le téléphone.
  const [navigateurDispo, setNavigateurDispo] = useState(false);
  const sansNavigateur = telephone || !navigateurDispo;
  // Chat de l'app de bureau : le navigateur interne est là (bouton globe), sans espace de travail.
  const chatNavigateur = !sixtouch && !sansNavigateur;
  // « @ » d'un bloc de code : le code rejoint la barre de saisie (après ce qui y est déjà écrit).
  useEffect(() => {
    const ajouter = (e: Event) => {
      const t = (e as CustomEvent<string>).detail;
      if (typeof t === 'string') setSaisie((avant) => `${avant.trimEnd()}${t}`.replace(/^\n+/, ''));
    };
    window.addEventListener('six-ajouter-saisie', ajouter);
    return () => window.removeEventListener('six-ajouter-saisie', ajouter);
  }, []);
  // Accueil court et varié (selon l'heure), calculé sur l'appareil ; il change à chaque heure.
  const [accueil, setAccueil] = useState(sixtouch ? 'On se met au travail ?' : 'On discute ?');
  useEffect(() => {
    const maj = () =>
      setAccueil(phraseAccueil(sixtouch ? 'cosinus' : 'chat', new Date(), lireCompte().prenom));
    maj();
    const t = setInterval(maj, 60_000);
    const arreter = ecouterCompte(maj);
    return () => {
      clearInterval(t);
      arreter();
    };
  }, [sixtouch]);
  const [fournisseur, setFournisseur] = useState<FournisseurChat | 'auto'>('auto');
  const [fournisseurs, setFournisseurs] = useState<string[]>([]);
  const [skill, setSkill] = useState<ChoixSkill>('auto');
  // Skill de départ : celui choisi dans Réglages → Skills (lu après le premier rendu, comme tout réglage local).
  useEffect(() => setSkill(lireSkillDefaut()), []);
  const base = sixtouch ? '/cosinus' : '/chat';
  // Volet d'outils à droite (navigateur, fichiers). Son onglet ouvert est gardé sur l'appareil : sur grand écran,
  // on le retrouve en revenant dans le Chat (sur téléphone il s'ouvrirait en plein écran, donc on ne le rouvre pas).
  const [volet, setVoletBrut] = useState<OngletVolet | null>(null);
  const setVolet = useCallback((onglet: OngletVolet | null) => {
    setVoletBrut(onglet);
    garderOngletVolet(onglet);
  }, []);
  // Terminal empilé sous le navigateur ou les fichiers (deux panneaux à la fois, comme sur ordinateur).
  const [empile, setEmpile] = useState(false);
  // Le terminal était ouvert avant le panneau du haut : il garde la priorité (la grande part du volet).
  const [terminalDabord, setTerminalDabord] = useState(false);
  const basculerVolet = useCallback(
    (onglet: OngletVolet) => {
      if (onglet === 'terminal') {
        if (!volet) setVolet('terminal');
        else if (volet === 'terminal') setVolet(null);
        else {
          // navigateur ou fichiers ouverts : le terminal s'empile dessous, à sa hauteur réglée
          setTerminalDabord(false);
          setEmpile((e) => !e);
        }
        return;
      }
      if (volet === onglet) {
        // Panneau du haut refermé : le terminal empilé reste, seul.
        setVolet(empile ? 'terminal' : null);
        setEmpile(false);
      } else {
        if (volet === 'terminal') {
          // le terminal ouvert passe dessous mais garde la grande part : le panneau ajouté arrive petit au-dessus
          setEmpile(true);
          setTerminalDabord(true);
        }
        setVolet(onglet);
      }
    },
    [volet, empile, setVolet],
  );
  const fermerVolet = useCallback(() => {
    setVolet(null);
    setEmpile(false);
  }, [setVolet]);
  // Six lance une commande (app de bureau, Cosinus) : elle s'inscrit dans l'onglet « Six » du terminal, sans ouvrir le
  // volet. Six travaille en arrière-plan ; la personne retrouve tout en ouvrant le terminal.
  useEffect(() => {
    if (sixtouch) brancherTerminalSix();
  }, [sixtouch]);
  // App de bureau : les boutons Navigateur, Fichiers et Terminal de la barre du haut ouvrent ou ferment le volet de Cosinus,
  // et la barre montre lequel est ouvert.
  useEffect(() => {
    if (!sixtouch && !chatNavigateur) return;
    const commande = (e: Event) => {
      const d = (e as CustomEvent<{ type?: string; onglet?: string }>).detail;
      // Barre du haut récente (onglets du volet) : un onglet affiché tel quel, ou le volet replié.
      if (d?.type === 'volet-replier') {
        fermerVolet();
        return;
      }
      if (d?.type === 'volet-afficher') {
        if (
          d.onglet === 'navigateur' ||
          (sixtouch && (d.onglet === 'fichiers' || d.onglet === 'terminal'))
        ) {
          setEmpile(false);
          setVolet(d.onglet);
        }
        return;
      }
      if (d?.type !== 'volet') return;
      // Chat : le navigateur seulement (pas d'environnement, donc ni fichiers ni terminal).
      if (d.onglet === 'navigateur') basculerVolet('navigateur');
      else if (sixtouch && (d.onglet === 'fichiers' || d.onglet === 'terminal'))
        basculerVolet(d.onglet);
    };
    window.addEventListener('six-bureau', commande);
    return () => window.removeEventListener('six-bureau', commande);
  }, [sixtouch, chatNavigateur, basculerVolet, fermerVolet, setVolet]);
  // Carte « Ouvrir » d'un lien dans une réponse (CarteLien) : le site s'ouvre dans le navigateur de l'app (volet de
  // droite) quand cette discussion en a un ; sinon la carte l'ouvre elle-même (nouvel onglet).
  useEffect(() => {
    if (!sixtouch && !chatNavigateur) return;
    const ouvrirPage = (e: Event) => {
      const d = (e as CustomEvent<{ url?: string; pris?: boolean }>).detail;
      const nav = (
        window as unknown as { sixBureau?: { navigateur?: { ouvrir?: (u: string) => unknown } } }
      ).sixBureau?.navigateur;
      if (!d?.url || !/^https?:\/\//i.test(d.url) || !nav?.ouvrir || !navigateurIntegre()) return;
      d.pris = true;
      void nav.ouvrir(d.url);
      setVolet('navigateur');
    };
    window.addEventListener('six-ouvrir-page', ouvrirPage);
    return () => window.removeEventListener('six-ouvrir-page', ouvrirPage);
  }, [sixtouch, chatNavigateur, setVolet]);
  useEffect(() => {
    const pont = (window as unknown as { sixBureau?: { signaler?: (e: object) => void } })
      .sixBureau;
    pont?.signaler?.({
      volet: sixtouch || chatNavigateur ? volet : null,
      terminal: sixtouch && empile,
      cosinus: sixtouch,
      // Chat de l'app de bureau : navigateur et panneau de session dans la barre du haut, sans environnement.
      chat: chatNavigateur,
    });
    return () => pont?.signaler?.({ volet: null, cosinus: false });
  }, [volet, empile, sixtouch, chatNavigateur]);
  // Cosinus : étapes de l'agent reçues pendant la tâche en cours, et sa liste de tâches (cochée une à une).
  const [etapesEnCours, setEtapesEnCours] = useState<string[]>([]);
  const [actionsEnCours, setActionsEnCours] = useState<ActionAgent[]>([]);
  // Pages ouvertes par Six pendant la tâche (navigateur de l'app) : une carte chacune sous la réponse.
  const pagesEnCours = useRef<{ url: string; titre?: string; apercu?: string }[]>([]);
  const noterPage = (url: string, titre?: string) => {
    let adresse: URL;
    try {
      adresse = new URL(url);
    } catch {
      return;
    }
    if (adresse.protocol !== 'https:' && adresse.protocol !== 'http:') return;
    const cle = adresse.origin + adresse.pathname;
    const liste = pagesEnCours.current.filter((p) => {
      try {
        const u = new URL(p.url);
        return u.origin + u.pathname !== cle;
      } catch {
        return false;
      }
    });
    const page: { url: string; titre?: string; apercu?: string } = {
      url,
      ...(titre ? { titre } : {}),
    };
    pagesEnCours.current = [...liste, page].slice(-6);
    // Aperçu de la page (image de l'onglet), réduit pour rester léger dans la discussion.
    const pont = (
      window as unknown as {
        sixBureau?: { navigateur?: { capture?: () => Promise<string | null> } };
      }
    ).sixBureau;
    void pont?.navigateur
      ?.capture?.()
      .then((image) => (image ? reduireApercu(image) : null))
      .then((apercu) => {
        if (apercu) page.apercu = apercu;
      })
      .catch(() => {});
  };
  // Discussion en barre flottante (volet large ou plein écran) : conversation dépliée ou non, réduite en bulle ou non.
  const [chatOuvert, setChatOuvert] = useState(false);
  const [chatReduit, setChatReduit] = useState(false);
  // Dès que la discussion devient une barre flottante (volet agrandi, plein écran), la barre s'affiche directement
  // au-dessus de la page : pas besoin d'appuyer sur la bulle.
  useEffect(() => {
    const html = document.documentElement;
    let avant = html.hasAttribute('data-chat-flottant');
    const obs = new MutationObserver(() => {
      const maintenant = html.hasAttribute('data-chat-flottant');
      if (maintenant && !avant) setChatReduit(false);
      avant = maintenant;
    });
    obs.observe(html, { attributes: true, attributeFilter: ['data-chat-flottant'] });
    // Bouton de la discussion posé dans la rangée d'onglets du navigateur (NavigateurNatif) quand elle est réduite.
    const afficher = () => setChatReduit(false);
    window.addEventListener('six-chat-afficher', afficher);
    return () => {
      obs.disconnect();
      window.removeEventListener('six-chat-afficher', afficher);
    };
  }, []);
  // Le dernier touché passe devant (12/12) : la zone où l'on appuie (barre du haut, volet, outils, barre de saisie)
  // s'affiche au-dessus des autres ; un menu ouvert en dernier n'est plus caché derrière un autre.
  useEffect(() => {
    const ZONES = '.appbar, .seven-composer, .seven-outils-flottants, .volet';
    const surAppui = (e: PointerEvent) => {
      const zone = (e.target as Element | null)?.closest?.(ZONES);
      if (!zone || zone.hasAttribute('data-devant')) return;
      document.querySelectorAll('[data-devant]').forEach((z) => z.removeAttribute('data-devant'));
      zone.setAttribute('data-devant', '');
    };
    document.addEventListener('pointerdown', surAppui, true);
    return () => document.removeEventListener('pointerdown', surAppui, true);
  }, []);
  // Hauteur réelle de la barre de saisie : les outils et la conversation flottante se posent juste au-dessus.
  useEffect(() => {
    const barre = document.querySelector<HTMLElement>('.seven-composer');
    if (!barre || typeof ResizeObserver === 'undefined') return;
    const html = document.documentElement;
    const obs = new ResizeObserver(() =>
      html.style.setProperty('--hauteur-saisie', `${barre.offsetHeight}px`),
    );
    obs.observe(barre);
    return () => {
      obs.disconnect();
      html.style.removeProperty('--hauteur-saisie');
    };
  }, []);
  useEffect(() => {
    const html = document.documentElement;
    if (chatOuvert) html.dataset.chatOuvert = '';
    else delete html.dataset.chatOuvert;
    if (chatReduit) html.dataset.chatReduit = '';
    else delete html.dataset.chatReduit;
    return () => {
      delete html.dataset.chatOuvert;
      delete html.dataset.chatReduit;
    };
  }, [chatOuvert, chatReduit]);
  // Barre de saisie posée par-dessus le site (app de bureau, couche flottant.html via NavigateurNatif) : ses actions.
  const envoyerRef = useRef<(texte: string) => void>(() => {});
  const importerRef = useRef<(f: File[]) => Promise<void>>(async () => {});
  useEffect(() => {
    const reduire = () => setChatReduit(true);
    const conversation = () => setChatOuvert((o) => !o);
    const envoyerTexte = (e: Event) => {
      const t = (e as CustomEvent<string>).detail;
      if (typeof t === 'string' && t.trim()) envoyerRef.current(t);
    };
    window.addEventListener('six-chat-reduire', reduire);
    window.addEventListener('six-chat-conversation', conversation);
    window.addEventListener('six-flottant-envoyer', envoyerTexte);
    // Fichiers collés (Ctrl+V), déposés ou choisis dans la barre posée par-dessus le site.
    const fichiers = (e: Event) => {
      const liste = (e as CustomEvent<File[]>).detail;
      if (Array.isArray(liste) && liste.length) void importerRef.current(liste);
    };
    const retirer = (e: Event) => {
      const i = (e as CustomEvent<number>).detail;
      if (Number.isInteger(i)) setPieces((p) => p.filter((_, j) => j !== i));
    };
    window.addEventListener('six-flottant-fichiers', fichiers);
    window.addEventListener('six-flottant-retirer', retirer);
    return () => {
      window.removeEventListener('six-chat-reduire', reduire);
      window.removeEventListener('six-chat-conversation', conversation);
      window.removeEventListener('six-flottant-envoyer', envoyerTexte);
      window.removeEventListener('six-flottant-fichiers', fichiers);
      window.removeEventListener('six-flottant-retirer', retirer);
    };
  }, []);
  const [demandeAccordSql, demanderAccord] = useConfirmer();
  // Le remote privé publie en direct ; on passe par une référence car l'envoi est défini avant lui.
  const remoteRef = useRef<{
    publier: (g: GenreEvenement, d?: EvenementDirect['donnees']) => void;
  }>(null);
  const [planEnCours, setPlanEnCours] = useState<{ texte: string; faite: boolean }[]>([]);
  // Messages envoyés pendant que Six répond : ils partent dans l'ordre dès que la réponse en cours est arrivée.
  const [file, setFile] = useState<MessageEnFile<Piece>[]>([]);
  const fileRef = useRef(file);
  fileRef.current = file;
  // Cosinus : dossier de l'environnement de la discussion (demandé avant de commencer, quand Six tourne en local).
  // Environnement de la discussion (nom + dossiers) ; une ancienne discussion peut n'avoir qu'un dossier.
  const [env, setEnv] = useState<Environnement | undefined>();
  const [dossierAncien, setDossierAncien] = useState('');
  // Environnement cloud : pas de dossier de l'ordinateur, Six travaille sur les fichiers du compte (Supabase).
  const enCloud = env?.type === 'cloud';
  const dossier = enCloud ? '' : (env?.dossiers[0] ?? dossierAncien);
  const lecture = enCloud ? [] : (env?.dossiers.slice(1) ?? []);
  // Ce que montre le volet Fichiers : « cloud:<id> » (Auto : le cloud par défaut), sinon le dossier de travail.
  const vueFichiers = enCloud
    ? `cloud:${
        env?.cloud === 'auto'
          ? (lireEnvironnementsCloud().find((e) => e.parDefaut)?.cloud ?? '')
          : (env?.cloud ?? '')
      }`
    : dossier;
  const espace = useEtatEspace(sixtouch);
  // Cosinus travaille TOUJOURS dans un environnement : un dossier de l'ordinateur ou le Cloud. Une nouvelle
  // discussion reprend le dernier environnement utilisé ; sans environnement, rien ne part.
  const dossierRequis = sixtouch;
  const choixEnvironnement = sixtouch;
  // Pièces jointes en attente dans la barre (carrés) : images, vidéos, documents, capture du navigateur.
  const [pieces, setPieces] = useState<Piece[]>([]);
  // Pièces jointes : la barre posée par-dessus le site (app de bureau) les montre en aperçu.
  useEffect(() => {
    publierPieces(pieces);
    document.documentElement.dataset.piecesJointes = String(pieces.length);
    return () => {
      delete document.documentElement.dataset.piecesJointes;
    };
  }, [pieces]);
  const [attentePieces, setAttentePieces] = useState<PieceAffichee[]>([]);
  // Cosinus sur téléphone et web : pas d'environnement ici, il travaille à travers un ordinateur du compte.
  const viaOrdinateur = sixtouch && !bureau;
  const [envOrdinateur, setEnvOrdinateur] = useState('');
  const viaOrdinateurRef = useRef({ actif: viaOrdinateur, env: envOrdinateur });
  useEffect(() => {
    viaOrdinateurRef.current = { actif: viaOrdinateur, env: envOrdinateur };
  });
  useEffect(() => {
    setBureau(estBureau());
    const nav = navigateurIntegre();
    setNavigateurDispo(nav);
    const terminal = terminalDisponible();
    // Onglet impossible ici : le navigateur sans navigateur intégré, le terminal sans app qui le fournit.
    const impossible = (o: OngletVolet | null) =>
      (o === 'navigateur' && !nav) || (o === 'terminal' && !terminal);
    const mq = window.matchMedia(GRAND_VOLET);
    const lireTaille = () => {
      setTelephone(!mq.matches);
      if (!mq.matches) setVoletBrut((v) => (v === 'navigateur' || v === 'terminal' ? null : v));
      else setVoletBrut((v) => (impossible(v) ? null : v));
    };
    lireTaille();
    if (mq.matches && sixtouch) {
      const onglet = lireReglagesVolet().onglet;
      setVoletBrut(impossible(onglet) ? 'fichiers' : onglet);
    }
    mq.addEventListener('change', lireTaille);
    return () => mq.removeEventListener('change', lireTaille);
  }, [sixtouch]);
  useEffect(() => {
    const html = document.documentElement;
    if (volet) html.dataset.volet = 'ouvert';
    else delete html.dataset.volet;
    return () => {
      delete html.dataset.volet;
    };
  }, [volet]);
  const params = useSearchParams();
  const demandee = params.get('c') ?? ''; // discussion ouverte depuis le menu ; vide : nouvelle discussion
  // Remote : discussion d'un autre appareil du compte (?r=…), affichée ici comme une discussion normale.
  const remoteId = params.get('r') ?? '';
  // App de bureau : une discussion de CET ordinateur ne s'ouvre jamais « à distance » (sinon les photos et le
  // bouton Arrêter partiraient vers lui-même sans être traités) ; elle s'ouvre normalement.
  const remoteLocal = Boolean(remoteId) && estBureau() && Boolean(lireChat(remoteId));
  useEffect(() => {
    if (remoteLocal) router.replace(`/cosinus?c=${encodeURIComponent(remoteId)}`);
  }, [remoteLocal, remoteId, router]);
  const distante = useDiscussionDistante(remoteLocal ? '' : remoteId);
  // L'ordinateur qui la partageait ne la sert plus (Six fermé ou déconnecté, Remote arrêté) : elle s'affiche comme
  // plus disponible et rien n'est envoyé. Quelques secondes de grâce à l'ouverture (présence pas encore reçue).
  const servies = useDiscussionsServies(Boolean(remoteId) && !remoteLocal);
  const [graceRemote, setGraceRemote] = useState(true);
  useEffect(() => {
    setGraceRemote(true);
    if (!remoteId) return;
    const t = setTimeout(() => setGraceRemote(false), 10_000);
    return () => clearTimeout(t);
  }, [remoteId]);
  const remoteIndisponible =
    Boolean(remoteId) &&
    !remoteLocal &&
    distante.trouvee &&
    !graceRemote &&
    servies !== null &&
    !servies.has(remoteId);
  const distanteRef = useRef({ ...distante, indisponible: remoteIndisponible });
  useEffect(() => {
    distanteRef.current = { ...distante, indisponible: remoteIndisponible };
  });
  // Projet de la discussion : celui où elle est rangée, sinon celui de l'adresse (/chat?projet=…, /cosinus?projet=…).
  const projetDemande = params.get('projet') ?? '';
  const modeleSite = params.get('modeleSite');
  const themePptx = params.get('themePptx');
  const creerArtefact = params.get('creerArtefact');
  const avecBrouillonProjet = params.get('brouillon') === '1';
  const brouillonProjet = useRef<{ projetId: string; texte: string } | null>(null);
  const [projetId, setProjetId] = useState('');
  // Artefact ouvert dans le panneau, à côté de la discussion (un seul panneau à droite : il ferme le volet).
  const [artefactOuvert, setArtefactOuvert] = useState<ArtefactOuvert | null>(null);
  const fermerArtefact = useCallback(() => setArtefactOuvert(null), []);
  const ouvrirArtefact = useCallback(
    (a: ArtefactOuvert) => {
      setVolet(null);
      setArtefactOuvert(a);
    },
    [setVolet],
  );
  function ouvrirFichier(nom: string, fichier: FichierApercu) {
    ouvrirArtefact({
      versions: [{ nom: nom.split(/[\\/]/).pop() || 'fichier', contenu: '', langage: '' }],
      version: 0,
      fichier,
    });
  }
  // Lien bleu sous un fichier livré : l'explorateur de Six s'ouvre, déplié et surligné sur ce fichier.
  const [revele, setRevele] = useState<{ chemin: string; n: number } | null>(null);
  function voirDansEnvironnement(chemin: string) {
    setArtefactOuvert(null);
    setVolet('fichiers');
    setRevele({ chemin, n: Date.now() });
  }
  function ouvrirFichierCree(chemin: string, cloud?: string) {
    ouvrirFichier(chemin, {
      url: avecDossier(cloud ? `cloud:${cloud}` : vueFichiers, { f: chemin }),
    });
  }
  useEffect(() => {
    if (volet) setArtefactOuvert(null);
  }, [volet]);
  const envDemande = params.get('e') ?? ''; // Cosinus : nouvelle discussion dans cet environnement
  const dossierDemande = params.get('d') ?? ''; // (ancien lien : dans ce dossier)
  const proprietaire = useRef(compteHistorique());
  const chatId = useRef('');
  // Navigateur de la discussion : historique, onglets et session web propres à chaque discussion (Chat ou Cosinus).
  // Sans message, c'est le brouillon de l'espace (retrouvé en revenant) ; il passe à la discussion au premier message.
  const espaceNav = sixtouch ? 'cosinus' : 'chat';
  const contexteNav = (avecMessages: boolean) =>
    `${espaceNav}:${avecMessages && chatId.current ? chatId.current : 'nouvelle'}`;
  const cleAgent = () => `six-navigateur-agent:${contexteNav(nbMessages.current > 0)}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // 03/12 : plus de « Être prévenu quand Six a fini ? » à chaque discussion — les notifications sont autorisées
  // une fois pour toute l'app (PremierLancement, Réglages → Notifications).
  // Derniers messages pour la conversation affichée dans la couche par-dessus le site (app de bureau).
  const [saisie, setSaisie] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [transcription, setTranscription] = useState<boolean | null>(null);
  const [dernierEchec, setDernierEchec] = useState<{
    texte: string;
    affichage?: string;
    document?: string;
    jointes?: Piece[];
    reprise?: { index: number; pieces?: PieceAffichee[] };
  }>();
  const documentActif = useRef('');
  const [documentAReimporter, setDocumentAReimporter] = useState(false);
  const [enAttente, setEnAttente] = useState(''); // question envoyée, réponse pas encore arrivée
  // La question qui vient de partir s'y affiche aussitôt (enAttente), sans attendre la réponse.
  useEffect(() => {
    publierFil(messages, enAttente);
  }, [messages, enAttente]);
  // Fichiers en cours de lecture sur l'appareil : la saisie reste libre pendant ce temps (et pendant la réponse).
  const [lectures, setLectures] = useState(0);
  // Dictée ou transcription d'un vocal en cours (indépendante de la réponse de Six).
  const [micOccupe, setMicOccupe] = useState(false);
  const [depot, setDepot] = useState(false); // un fichier glissé survole la barre
  const operation = useRef<AbortController | null>(null);
  const operationMicro = useRef<AbortController | null>(null);
  const arretVolontaire = useRef(false); // la personne a touché « Arrêter »
  // « Envoyer maintenant » sur un message en attente : la réponse en cours s'arrête et la file part tout de suite
  // (au lieu de revenir dans la barre de saisie comme après un simple arrêt).
  const passerDevant = useRef(false);
  const messagesRef = useRef<ChatMessage[]>([]);

  async function requete(
    url: string,
    init: RequestInit,
    ref: { current: AbortController | null } = operation,
  ): Promise<Response> {
    const controleur = new AbortController();
    ref.current = controleur;
    const delai = setTimeout(
      () => controleur.abort(new Error('Délai dépassé. Réessayez.')),
      120000,
    );
    try {
      const response = await fetchAvecReprises(url, { ...init, signal: controleur.signal });
      const body = await response.text();
      return new Response(body, { status: response.status, headers: response.headers });
    } catch (error) {
      if (controleur.signal.aborted)
        throw new Error('Demande interrompue ou délai dépassé. Vous pouvez réessayer.', {
          cause: error,
        });
      throw error;
    } finally {
      clearTimeout(delai);
      if (ref.current === controleur) ref.current = null;
    }
  }

  /**
   * Cosinus : la réponse de l'agent arrive en flux (une ligne JSON par étape, puis la fin). Chaque étape s'affiche
   * dès qu'elle arrive. Une tâche d'agent peut durer plusieurs minutes : délai de 5 minutes.
   */
  async function requeteAgent(
    url: string,
    init: RequestInit,
    /** App de bureau : la tâche part au moteur de l'ordinateur (même flux d'événements que /api/chat). */
    source?: (signal: AbortSignal) => Response,
  ): Promise<
    ChatResult & {
      etapes?: string[];
      actions?: ActionAgent[];
      fichiers?: string[];
      cloudFichiers?: string;
      plan?: { texte: string; faite: boolean }[];
    }
  > {
    const controleur = new AbortController();
    operation.current = controleur;
    const delai = setTimeout(
      () => controleur.abort(new Error('Délai dépassé. Réessayez.')),
      300000,
    );
    try {
      const res = source
        ? source(controleur.signal)
        : await fetchAvecReprises(url, { ...init, signal: controleur.signal });
      if (!(res.headers.get('content-type') ?? '').includes('ndjson')) {
        const data = (await res.json().catch(() => ({}))) as ChatResult & { error?: string };
        if (!res.ok) throw new Error(data.error ?? 'Erreur inattendue. Réessayez.');
        return data;
      }
      const lecteur = res.body?.getReader();
      if (!lecteur) throw new Error('Réponse vide. Réessayez.');
      const decodeur = new TextDecoder();
      let reste = '';
      let resultat: Awaited<ReturnType<typeof requeteAgent>> | undefined;
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        reste += decodeur.decode(value, { stream: true });
        const lignes = reste.split('\n');
        reste = lignes.pop() ?? '';
        for (const ligne of lignes) {
          if (!ligne.trim()) continue;
          const o = JSON.parse(ligne) as {
            type: string;
            id?: string;
            args?: Record<string, unknown>;
            texte?: string;
            reponse?: string;
            usage?: UsageJetons;
            forfait?: EtatUsage;
            modele?: string;
            etapes?: string[];
            actions?: ActionAgent[];
            action?: ActionAgent;
            fichiers?: string[];
            cloudFichiers?: string;
            error?: string;
            session?: string;
            url?: string;
            titre?: string;
            taches?: { texte: string; faite: boolean }[];
            plan?: { texte: string; faite: boolean }[];
            nonRecus?: string[];
            sources?: SourceWeb[];
          };
          if (o.type === 'plan' && Array.isArray(o.taches)) {
            setPlanEnCours(o.taches);
            remoteRef.current?.publier('plan', { taches: o.taches });
          }
          // L'agent demande une action sur l'ordinateur : l'app de bureau l'exécute (après l'accord de la personne)
          // et le résultat repart vers l'agent, qui attend.
          if (o.type === 'ordinateur' && typeof o.id === 'string')
            void executerOrdinateur(o.id, o.args);
          // Six en ligne travaille dans un dossier de cet ordinateur : l'app de bureau lit et enregistre pour lui.
          if (o.type === 'espace' && typeof o.id === 'string')
            void executerEspace(o.id, o.args, dossier);
          // Six veut appliquer du SQL dans le projet Supabase de l'environnement : il attend l'accord de la personne.
          if (o.type === 'accord' && typeof o.id === 'string') {
            const id = o.id;
            const a = (o.args ?? {}) as { titre?: string; but?: string; sql?: string };
            const repondre = async (reponse: 'oui' | 'non') => {
              await fetch('/api/chat/ordinateur', {
                method: 'POST',
                headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
                body: JSON.stringify({ id, resultat: reponse }),
              }).catch(() => {});
            };
            demanderAccord({
              titre: a.titre || 'Appliquer ce SQL dans Supabase ?',
              texte: a.but || 'Six veut appliquer ce script dans votre projet Supabase.',
              code: a.sql,
              action: 'Appliquer',
              danger: true,
              onConfirmer: () => repondre('oui'),
              onAnnuler: () => void repondre('non'),
            });
          }
          if (o.type === 'navigateur' && o.session && o.url) {
            sessionStorage.setItem(cleAgent(), JSON.stringify({ session: o.session, url: o.url }));
            // Six navigue en arrière-plan : le volet ne s'ouvre pas tout seul ; en l'ouvrant, la personne trouve
            // l'onglet de Six déjà là, sur la page où il en est.
            window.dispatchEvent(new Event('six-navigateur-agent'));
            // Carte « page ouverte » dans la réponse : la dernière page de chaque adresse, avec son aperçu.
            noterPage(o.url, o.titre);
          }
          if (o.type === 'action' && o.action) {
            const a = o.action;
            setActionsEnCours((l) => [...l, a]);
            remoteRef.current?.publier('action', { action: a });
            // Cosinus dans l'app de bureau : tout ce que Six fait dans l'environnement s'inscrit dans l'onglet « Six »
            // du terminal interne (les commandes y arrivent déjà en direct de l'app de bureau).
            if (sixtouch && a.code && a.genre !== 'note' && a.genre !== 'commande') {
              const ligne = ligneAction(a.code);
              if (ligne) ajouterActionSix(ligne, dossier || '.', a.sortie ?? '', Boolean(a.echec));
            }
          }
          // Messages arrivés trop tard pour la tâche (elle finissait) : ils partent juste après, comme la file.
          if ((o.type === 'fin' || o.type === 'erreur') && o.nonRecus?.length) {
            const tard = o.nonRecus;
            ajoutsRef.current = ajoutsRef.current.filter((a) => !tard.includes(a.texte));
            setAjouts(ajoutsRef.current);
            setFile((f) => tard.reduce((acc, t) => mettreEnFile(acc, t, []), f));
          }
          // La jauge du forfait avance à chaque appel au modèle pendant la tâche.
          if (o.type === 'quota' && o.forfait)
            window.dispatchEvent(new CustomEvent(EVENEMENT_QUOTA, { detail: o.forfait }));
          if (o.type === 'etape' && o.texte) {
            const t = o.texte;
            setEtapesEnCours((e) => [...e, t]);
          } else if (o.type === 'erreur')
            throw new Error(o.error ?? 'Erreur inattendue. Réessayez.');
          else if (o.type === 'fin')
            resultat = {
              reponse: o.reponse ?? '',
              demo: false,
              usage: o.usage,
              modele: o.modele,
              etapes: o.etapes,
              actions: o.actions,
              fichiers: o.fichiers,
              cloudFichiers: o.cloudFichiers,
              plan: o.plan,
              sources: o.sources,
            };
        }
      }
      if (resultat) return resultat;
      throw new Error('La tâche s’est interrompue avant la fin. Réessayez.');
    } catch (error) {
      if (controleur.signal.aborted)
        throw new Error('Demande interrompue ou délai dépassé. Vous pouvez réessayer.', {
          cause: error,
        });
      throw error;
    } finally {
      clearTimeout(delai);
      if (operation.current === controleur) operation.current = null;
    }
  }

  /** Comment le texte de la barre a été saisi (voix du navigateur, du téléphone, transcription) : nul = clavier. */
  const sourceSaisie = useRef<SourceSaisie | null>(null);
  const transcrit = () =>
    (estBureau() ? 'transcription-bureau' : 'transcription-web') as SourceSaisie;
  async function dictee(
    suivi: { surTexte?: (texte: string) => void; silenceMs?: number } = { silenceMs: 2200 },
  ): Promise<string> {
    const controleur = new AbortController();
    operationMicro.current = controleur;
    const delai = setTimeout(() => controleur.abort(), 60000);
    try {
      if ((await plateforme()) !== 'web') {
        const { dicterSurTelephone } = await import('@/lib/dictee-native');
        try {
          // Le niveau du micro anime la sphère du mode vocal (VoixOrbe).
          const dit = await dicterSurTelephone(controleur.signal, {
            ...suivi,
            surNiveau: (niveau) =>
              window.dispatchEvent(new CustomEvent('six-niveau-voix', { detail: niveau })),
          });
          if (dit.trim()) sourceSaisie.current = 'dictee-telephone';
          return dit;
        } catch (e) {
          if (
            e instanceof Error &&
            !['refus', 'Dictée arrêtée.', 'dictée vide'].includes(e.message)
          )
            throw new ErreurMicro(e.message);
          throw e;
        }
      }
      const dit = await dicterTexte(controleur.signal);
      if (dit.trim()) sourceSaisie.current = 'dictee-navigateur';
      return dit;
    } finally {
      clearTimeout(delai);
      if (operationMicro.current === controleur) operationMicro.current = null;
    }
  }
  // Partage en direct : une discussion déjà partagée met son lien à jour après chaque réponse.
  useEffect(() => {
    if (occupe || !messages.length) return;
    const id = partageDeDiscussion(chatId.current);
    if (!id) return;
    const discussion = chatId.current;
    const minuteur = setTimeout(() => {
      void mettreAJourPartage(id, titreDe(messages), messages).then(async (existe) => {
        // Oublié seulement si le lien n'existe vraiment plus (supprimé ou expiré).
        if (!existe && !(await lirePartage(id))) retenirPartage(discussion, null);
      });
    }, 1500);
    return () => clearTimeout(minuteur);
  }, [messages, occupe]);
  const verrouMicro = useRef(false);
  // Dictée : un résultat (transcription finale, correction) qui arrive après un envoi, une annulation ou une nouvelle
  // dictée est ignoré, au lieu de réécrire la barre. Chaque dictée garde le numéro du moment où elle a commencé.
  const generationDictee = useRef(0);
  /** Le micro est relâché tout de suite : la dictée en attente ne touchera plus la barre. */
  function oublierDicteeEnAttente() {
    generationDictee.current++;
    operationMicro.current?.abort();
    setMicOccupe(false);
    setCorrectionDictee(false);
    envoiApresCorrection.current = false;
    finitionVocal.current = false;
    setFinitionVocal(false);
  }
  // Après l'arrêt du micro, la transcription finale se termine : le bouton n'est plus rouge (l'enregistrement est
  // bien arrêté) et un nouveau clic ne fait rien, au lieu d'obliger à appuyer deux fois (12/12).
  const finitionVocal = useRef(false);
  const [finitionVocal_, setFinitionVocalEtat] = useState(false);
  function setFinitionVocal(v: boolean) {
    finitionVocal.current = v;
    setFinitionVocalEtat(v);
  }
  const [memOn, setMemOn] = useState(false); // mémoire de Six active (gate de conservation de l'historique)
  const [enregistre, setEnregistre] = useState(false); // micro en cours d'enregistrement
  const [correctionDictee, setCorrectionDictee] = useState(false); // la dictée se réécrit proprement
  const correctionRef = useRef(false);
  // Envoi demandé pendant la correction : il part dès qu'elle est finie (2 secondes au plus), avec le texte corrigé.
  const envoiApresCorrection = useRef(false);
  const [appel, setAppel] = useState(false);
  const [phaseAppel, setPhaseAppel] = useState<PhaseVoix>('ecoute');
  const appelActif = useRef(false);
  const ecouteAppel = useRef<AbortController | null>(null);
  const toucherSphere = useRef<(() => void) | null>(null);
  const envoiApresVocal = useRef(false);
  const saisieAvantVocal = useRef('');
  const minuterieDirect = useRef(0);
  const enDirect = useRef<AbortController | null>(null);
  const finirLecture = useRef<(() => void) | null>(null);
  const lectureElevenLabs = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      appelActif.current = false;
      window.speechSynthesis?.cancel();
      lectureElevenLabs.current?.abort();
      finirLecture.current?.();
    },
    [],
  );
  const filRef = useRef<HTMLDivElement>(null);
  const [animee, setAnimee] = useState(-1); // index de la réponse en train de s'écrire
  // Le fil suit l'écriture seulement si la personne est déjà en bas : si elle remonte lire, on la
  // laisse tranquille. On fait défiler le fil lui-même, jamais la page (sur iPhone, faire défiler la
  // page déplace tout l'écran, clavier ouvert).
  const suivreFin = useCallback((force = false, doux = false) => {
    const fil = filRef.current;
    if (!fil) return;
    const reste = fil.scrollHeight - fil.scrollTop - fil.clientHeight;
    if (!force && reste >= 120) return;
    // Glissement doux pour une nouvelle bulle ; saut direct pour une longue distance (discussion
    // qu'on ouvre), sinon le glissement est lent ou interrompu et le fil reste en haut.
    const glisser = doux && reste < fil.clientHeight;
    fil.scrollTo({ top: fil.scrollHeight, behavior: glisser ? 'smooth' : 'auto' });
  }, []);
  const champ = useRef<HTMLTextAreaElement>(null);
  // Commandes « / » : un menu au-dessus de la barre tant qu'on tape le nom d'une commande (lib/commandes-slash).
  // Dans le Chat, une méthode choisie ainsi vaut pour le prochain message ; dans Cosinus, elle règle le Focus.
  const [slashActif, setSlashActif] = useState(0);
  const [slashFerme, setSlashFerme] = useState(false);
  const commandesSlash = slashFerme ? null : commandesPour(saisie, sixtouch);
  /**
   * Une commande choisie dans le menu : elle s'écrit dans la barre (« /document ») et la personne écrit ses ordres à
   * la suite ; elle prend effet à l'envoi (lireCommande). Ouvrir un réglage n'attend pas de suite : tout de suite.
   */
  const choisirCommande = (c: Commande) => {
    setSlashActif(0);
    if (c.effet.type === 'ouvrir') {
      setSaisie('');
      router.push(c.effet.cible);
      return;
    }
    setSaisie(`/${c.nom} `);
    requestAnimationFrame(() => {
      const t = champ.current;
      if (!t) return;
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
    });
  };
  // La barre est une carte : le texte en haut, les boutons en bas. Le champ grandit ligne par ligne (8 lignes au
  // plus, puis il défile), mesuré avant l'affichage (pas de saut).
  useLayoutEffect(() => {
    const el = champ.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [saisie]);
  const docInput = useRef<HTMLInputElement>(null);
  const resumes = useRef(new Map<string, ResumeDiscussion>());
  // Tâche d'agent en cours, et messages envoyés pendant qu'elle tourne (reçus par Six sans l'arrêter).
  const tacheRef = useRef<string | null>(null);
  type Ajout = { texte: string; pieces: Piece[] };
  const ajoutsRef = useRef<Ajout[]>([]);
  const [ajouts, setAjouts] = useState<Ajout[]>([]);
  /**
   * « Envoyer maintenant » pendant une tâche : le message est donné à Six, qui le reprend entre deux étapes. Il s'affiche
   * dans la discussion. Si la tâche se terminait déjà, il revient dans la file et part juste après.
   */
  function donnerALaTache(tache: string, texte: string, jointes: Piece[] = []) {
    // Un message (avec ses photos) envoyé pendant le travail part tout de suite ; Six le lit
    // entre deux étapes, sans s'arrêter, et range tout dans l'ordre.
    const ajout: Ajout = { texte, pieces: jointes };
    ajoutsRef.current = [...ajoutsRef.current, ajout];
    setAjouts(ajoutsRef.current);
    const images = jointes.flatMap((p) => p.images).slice(0, IMAGES_MAX);
    void (async () => {
      // Cosinus sur l'ordinateur : le moteur de l'app de bureau lit le message entre deux étapes ; sinon l'agent en
      // ligne (13/12 : sur l'ordinateur, le message attendait la fin de la tâche).
      const recuIci = await ajouterALaTacheLocale(tache, texte, images.map(imagePourEnvoi));
      const recu =
        recuIci ||
        (await fetch('/api/chat/ajout', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
          body: JSON.stringify({
            tache,
            texte,
            ...(images.length
              ? {
                  images: images.map(imagePourEnvoi),
                }
              : {}),
          }),
        })
          .then((r) => r.json() as Promise<{ recu?: boolean }>)
          .then((j) => j.recu === true)
          .catch(() => false));
      if (recu) return;
      ajoutsRef.current = ajoutsRef.current.filter((a) => a !== ajout);
      setAjouts(ajoutsRef.current);
      setFile((f) => mettreEnFile(f, texte, jointes));
    })();
  }

  /** Les messages envoyés pendant le travail, à garder dans la discussion ; la liste repart à vide. */
  function ajoutsRecus(): ChatMessage[] {
    const liste = ajoutsRef.current.map((a) => ({
      role: 'user' as const,
      content: a.texte,
      date: Date.now(),
      ...(a.pieces.length ? { pieces: a.pieces.map(versAffichage) } : {}),
    }));
    ajoutsRef.current = [];
    setAjouts([]);
    return liste;
  }
  const compactage = useRef(false);
  /** « /compacter » : en cours, rien à compacter, ou échec (le message s'efface seul). */
  const [etatCompactage, setEtatCompactage] = useState<'' | 'en-cours' | 'fait' | 'rien' | 'echec'>(
    '',
  );
  /** Change à chaque nouveau résumé : le repère « Discussion compactée » se replace dans le fil. */
  const [, setVersionResume] = useState(0);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunksAudio = useRef<Blob[]>([]);

  // Ouvre la discussion demandée par l'adresse (menu latéral), ou une nouvelle discussion vide.
  useEffect(() => {
    operation.current?.abort();
    const chat = demandee ? lireChat(demandee) : undefined;
    chatId.current = chat?.id ?? nouvelId();
    setProjetId(chat ? (chat.projetId ?? projetDemande) : projetDemande);
    setArtefactOuvert(null);
    setAnimee(-1);
    const historique = chat?.messages ?? [];
    setMessages(historique);
    if (avecBrouillonProjet && !demandee && projetDemande) {
      try {
        const local = sessionStorage.getItem(cleHistorique(CLE_BROUILLON_PROJET));
        if (local) {
          sessionStorage.removeItem(cleHistorique(CLE_BROUILLON_PROJET));
          const d = JSON.parse(local);
          if (d?.projetId === projetDemande && typeof d.texte === 'string')
            brouillonProjet.current = d;
        }
      } catch {
        brouillonProjet.current = null;
      }
    } else {
      brouillonProjet.current = null;
    }
    const style = !chat && STYLES_SITE.find((s) => s.id === modeleSite);
    const theme = !chat && THEMES.find((t) => t.id === themePptx);
    const creation = !chat && CREATIONS_ARTEFACTS.find((t) => t.id === creerArtefact);
    const brouillon = brouillonProjet.current;
    setSaisie(
      style
        ? brouillonSite(style)
        : theme
          ? `Crée une présentation PowerPoint avec le thème « ${theme.nom} » (champ theme : "${theme.id}").\n\nSujet : `
          : ((creation ? creation.texte : undefined) ??
            (brouillon?.projetId === projetDemande ? brouillon.texte : '')),
    );
    setErreur('');
    setDernierEchec(undefined);
    setFile([]);
    setPlanEnCours([]);
    // Environnement : celui de la discussion ; pour une nouvelle, celui demandé, sinon le dernier utilisé.
    const envTrouve = chat
      ? chat.environnement
        ? lireEnvironnement(chat.environnement)
        : chat.dossier
          ? environnementDuDossier(chat.dossier)
          : undefined
      : envDemande
        ? lireEnvironnement(envDemande)
        : dossierDemande
          ? environnementDuDossier(dossierDemande)
          : lireEnvironnements()[0];
    setEnv(envTrouve);
    setDossierAncien(envTrouve ? '' : (chat ? chat.dossier : dossierDemande) || '');
    documentActif.current = '';
    setDocumentAReimporter(
      historique.some((message) => message.role === 'user' && message.content.startsWith('📄 ')),
    );
    setMemOn(memoireActive());
    if (window.matchMedia('(pointer: fine)').matches) champ.current?.focus();
  }, [
    demandee,
    projetDemande,
    envDemande,
    dossierDemande,
    avecBrouillonProjet,
    modeleSite,
    themePptx,
    creerArtefact,
  ]);

  useEffect(() => {
    const controleur = new AbortController();
    void fetch('/api/chat', { signal: controleur.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('État indisponible');
        const etat = (await res.json()) as { transcription: boolean; fournisseurs?: string[] };
        setFournisseurs(etat.fournisseurs ?? []);
        setTranscription(await (pontVoixBureau()?.disponible() ?? etat.transcription));
      })
      .catch(() => {
        if (!controleur.signal.aborted)
          setErreur('Impossible de vérifier la disponibilité de Six.');
      });
    return () => {
      controleur.abort();
      operation.current?.abort();
      const micro = mediaRecorder.current;
      if (micro) {
        micro.onstop = null;
        if (micro.state !== 'inactive') micro.stop();
        micro.stream.getTracks().forEach((piste) => piste.stop());
      }
    };
  }, []);

  // Discussion ouverte effacée depuis le menu : l'écran repart sur une discussion vide.
  // (Le nombre de messages est lu dans une référence : aucun effet de bord pendant le rendu.)
  const nbMessages = useRef(0);
  useEffect(() => {
    nbMessages.current = messages.length;
    messagesRef.current = messages;
  }, [messages]);
  useEffect(
    () =>
      ecouterChats(() => {
        const id = chatId.current;
        // Mémoire coupée : rien n'est gardé, donc une discussion absente de la liste n'a pas été effacée.
        if (!id || nbMessages.current === 0 || !memoireActive() || lireChat(id)) return;
        operation.current?.abort();
        chatId.current = nouvelId();
        documentActif.current = '';
        setMessages([]);
        setDocumentAReimporter(false);
        setDernierEchec(undefined);
        setErreur('');
        if (window.location.search.includes('c=')) router.replace(base);
      }),
    [router, base],
  );

  // Si la mémoire est coupée ou réactivée ailleurs (Réglages), l'écran suit.
  useEffect(() => {
    const lire = () => {
      setMemOn(memoireActive());
      if (!memoireActive()) {
        setMessages([]);
        setDernierEchec(undefined);
        documentActif.current = '';
        setDocumentAReimporter(false);
        operation.current?.abort();
      }
    };
    window.addEventListener('six-memoire', lire);
    return () => window.removeEventListener('six-memoire', lire);
  }, []);

  // Le fil descend vers la réponse quand elle arrive (et vers la question qu'on vient d'envoyer).
  useEffect(() => {
    suivreFin(true, true);
  }, [messages, occupe, suivreFin]);

  function pousser(fil: ChatMessage[]) {
    if (proprietaire.current !== compteHistorique()) return;
    messagesRef.current = fil;
    setMessages(fil);
    garderChat(chatId.current, fil, mode, projetId || undefined, dossier, env?.id);
    if (fil.at(-1)?.role === 'assistant') compacterSiBesoin(chatId.current, fil);
  }

  /** Résumé des messages anciens de cette discussion (gardé avec elle, ou pour cette visite si la mémoire est coupée). */
  function resumeDe(id: string): ResumeDiscussion | undefined {
    return resumes.current.get(id) ?? lireChat(id)?.resume;
  }

  /**
   * Mémoire compactée, en arrière-plan : quand la discussion s'allonge, la partie ancienne est résumée (en reprenant
   * le résumé précédent). Six relit ce résumé au lieu de toute la discussion ; les messages récents partent en entier.
   */
  function compacterSiBesoin(id: string, fil: ChatMessage[], manuel = false, consigne = '') {
    const finir = (etat: 'fait' | 'rien' | 'echec') => {
      if (!manuel) return;
      setEtatCompactage(etat);
      window.setTimeout(() => setEtatCompactage((e) => (e === etat ? '' : e)), 4000);
    };
    if (compactage.current) {
      if (manuel) setEtatCompactage('en-cours');
      return;
    }
    const avant = resumeDe(id);
    const morceau = aCompacter(fil, avant, manuel);
    if (!morceau) return finir('rien');
    compactage.current = true;
    if (manuel) setEtatCompactage('en-cours');
    let reussi = false;
    void (async () => {
      try {
        const res = await fetch('/api/chat/resume', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
          body: JSON.stringify({
            ...(avant ? { resume: avant.texte } : {}),
            ...(consigne ? { consigne: consigne.slice(0, 500) } : {}),
            extrait: extraitAResumer(fil.slice(morceau.de, morceau.a)).slice(-40_000),
          }),
        });
        const j = (await res.json().catch(() => ({}))) as { resume?: string };
        if (!res.ok || !j.resume) return;
        const nouveau: ResumeDiscussion = { texte: j.resume, jusqua: repere(fil[morceau.a - 1]) };
        resumes.current.set(id, nouveau);
        garderResume(id, nouveau);
        setVersionResume((v) => v + 1);
        reussi = true;
      } catch {
        /* hors ligne ou IA indisponible : on réessaiera après la prochaine réponse */
      } finally {
        compactage.current = false;
        finir(reussi ? 'fait' : 'echec');
      }
    })();
  }

  /** Cosinus : l'environnement est choisi (ou changé avant le premier message). */
  function choisirEnvironnement(e: Environnement) {
    setEnv(e);
    setDossierAncien('');
    utiliserEnvironnement(e.id);
    setErreur('');
    champ.current?.focus();
  }

  // Texte venu de la barre posée par-dessus le site (voir envoyerRef) : même envoi que la barre de l'app.
  envoyerRef.current = (t: string) => void envoyer(t);
  /**
   * Envoie un message. « jointes » : les pièces de la barre (par défaut celles en attente). Les documents partent
   * avec la question (ou, sans question, avec une consigne de résumé bref) ; les images (photos, images d'une vidéo,
   * capture du navigateur) partent à côté du texte, avec leur description (repères, instants de la vidéo).
   */
  async function envoyer(
    texte: string,
    affichage?: string,
    document?: string,
    jointes: Piece[] = affichage ? [] : pieces,
    depuisFile = false,
    /** Modifier ou relancer la question n° index : l'ancienne suite devient une version précédente. */
    reprise?: { index: number; pieces?: PieceAffichee[] },
  ) {
    if (enregistre && !depuisFile) return;
    // Message parti : une dictée ou une correction encore en route ne réécrira pas la barre.
    if (!depuisFile) oublierDicteeEnAttente();
    // Téléphone et web : la tâche part vers l'ordinateur appairé ; on suit ensuite sa discussion (Remote).
    if (viaOrdinateurRef.current.actif && !distanteRef.current.actif) {
      const t = texte.trim();
      const appareil = ordinateurAppaire();
      if (!t) return;
      if (!appareil || !viaOrdinateurRef.current.env) {
        setErreur('Choisissez d’abord un ordinateur et un environnement.');
        return;
      }
      setSaisie('');
      const discussion = nouvelId();
      try {
        const sb = await supabase();
        if (!sb) throw Error();
        await envoyerTache(sb, appareil, {
          environnement: viaOrdinateurRef.current.env,
          texte: t,
          discussion,
        });
        sessionStorage.setItem('six-remote-envoi-' + discussion, t);
        router.push(`/cosinus?r=${encodeURIComponent(discussion)}`);
      } catch {
        setSaisie(t);
        setErreur('Message non envoyé. Réessayez.');
      }
      return;
    }
    if (distanteRef.current.actif) {
      const t = texte.trim();
      if (!t && !jointes.length) return;
      if (distanteRef.current.indisponible) {
        setErreur(INDISPONIBLE);
        return;
      }
      // Les photos jointes sur le téléphone partent aussi vers l'ordinateur.
      const envoyees: PieceEnvoyee[] = jointes.map((p) => ({
        genre: p.genre,
        nom: p.nom,
        images: p.images,
        ...(p.apercu ? { apercu: p.apercu } : {}),
        ...(p.texte ? { texte: p.texte.slice(0, 200_000) } : {}),
        ...(p.contexte ? { contexte: p.contexte } : {}),
        ...(p.stockage ? { stockage: p.stockage } : {}),
      }));
      setSaisie('');
      const avant = pieces;
      setPieces([]);
      if (!(await distanteRef.current.envoyer(t, envoyees))) {
        setSaisie(t);
        setPieces(avant);
        setErreur('Message non envoyé. Réessayez.');
      }
      return;
    }
    const docs = jointes.filter((p) => p.genre === 'document');
    const visuels = jointes.filter((p) => p.genre !== 'document');
    const images = visuels.flatMap((p) => p.images);
    const question = texte.trim();
    if (!question && !jointes.length) return;
    // Commande « / » en tête (« /document un rapport… ») : la bulle garde le texte tapé, Six reçoit la commande.
    const slash = lireCommande(question, sixtouch);
    const effet = slash?.commande.effet;
    if (slash && effet) {
      if (effet.type === 'ouvrir') {
        setSaisie('');
        router.push(effet.cible);
        return;
      }
      if (effet.type === 'action') {
        setSaisie('');
        compacterSiBesoin(chatId.current, messagesRef.current, true, slash.suite);
        return;
      }
      if (effet.type === 'modele')
        ecrireReglagesModele({ ...lireReglagesModele(), gamme: effet.gamme });
      if (effet.type === 'conduite')
        ecrireReglagesModele({ ...lireReglagesModele(), conduite: effet.conduite });
      // Un réglage seul (« /pluton ») : il est pris, rien à envoyer. Une méthode seule attend les ordres, et une
      // demande seule aussi tant que la discussion est vide (« /resume » résume ce qui précède, s'il y a quelque chose).
      if (
        !slash.suite &&
        !jointes.length &&
        (effet.type !== 'demande' || !messagesRef.current.length)
      ) {
        if (effet.type === 'modele' || effet.type === 'conduite') setSaisie('');
        return;
      }
    }
    const skillSlash = effet?.type === 'methode' ? effet.skill : undefined;
    const demandeIA = slash ? texteCommande(slash) : question;
    // Six répond encore : le message attend son tour (une petite sécurité : rien ne part sans que la personne le voie),
    // et la barre se libère tout de suite pour la suite. « Envoyer maintenant » le donne à la tâche en cours.
    if (occupe && !affichage) {
      // Un détail ajouté pendant le travail : Six le reçoit entre deux étapes, sans s'arrêter ni recommencer.
      // Avec des pièces jointes, ou si la réponse se termine déjà, il part juste après.
      // Photos et captures aussi (seuls les documents à lire attendent la fin de la tâche).
      const sansDocument = jointes.every((p) => p.genre !== 'document');
      if (tacheRef.current && sansDocument && (question || jointes.length)) {
        donnerALaTache(tacheRef.current, question, jointes);
        setSaisie('');
        setPieces([]);
        return;
      }
      setFile((f) => mettreEnFile(f, texte, jointes));
      setSaisie('');
      setPieces([]);
      return;
    }
    if (dossierRequis && !dossier && !enCloud) {
      setErreur(
        espace.local
          ? 'Choisissez d’abord l’environnement de cette discussion (« Choisir un environnement », au-dessus de la barre de saisie).'
          : 'Choisissez d’abord l’environnement de cette discussion : votre Cloud (connectez-vous à votre compte).',
      );
      return;
    }
    const ancien = messagesRef.current;
    if (images.length > IMAGES_MAX) {
      setErreur(
        `Six lit ${IMAGES_MAX} images au plus par message (ici ${images.length}). Retirez une pièce jointe.`,
      );
      return;
    }
    // Les ordres de navigation (« ouvre les réglages ») restent permis même sans le document.
    if (documentAReimporter && !affichage && !docs.length && !detecterOrdre(texte)) {
      setErreur(
        'Réimporte le document pour continuer cette conversation, ou efface le fil pour commencer une nouvelle discussion.',
      );
      return;
    }
    // Premier message : le brouillon de navigation (pages, onglets, session) devient celui de cette discussion.
    if (!ancien.length && chatId.current) {
      adopterBrouillonNav(espaceNav, chatId.current);
      nbMessages.current = 1;
    }
    // Ce qui part vers l'IA : la question, les documents complets, la description des images.
    let pourIA = demandeIA;
    let docEnvoye = document;
    if (docs.length) {
      docEnvoye = docs.map((d) => `[Document importé : ${d.nom}]\n\n${d.texte ?? ''}`).join('\n\n');
      pourIA = `${docEnvoye}\n\n${demandeIA ? `Ma demande : ${demandeIA}` : CONSIGNE_DOCUMENT}`;
    }
    if (visuels.length) {
      const contextes = visuels.map((p) => p.contexte).filter(Boolean);
      pourIA = [
        pourIA || "Regarde ce que je t'envoie et dis-moi ce que tu en comprends.",
        ...contextes,
      ]
        .join('\n\n')
        .trim();
    }
    // Ce qu'on montre dans la bulle (et garde dans l'historique) : la question, sinon le nom des pièces.
    const etiquettes = jointes.map((p) => `${ICONE_PIECE[p.genre]} ${p.nom}`).join(', ');
    const visible = (affichage ?? (question || etiquettes)).trim();
    const affichees = reprise?.pieces ?? jointes.map(versAffichage);
    const questionAffichee: ChatMessage = {
      role: 'user',
      content: visible,
      date: Date.now(),
      ...(affichees.length ? { pieces: affichees } : {}),
    };
    const version = reprise ? nouvelleVersion(ancien, reprise.index, questionAffichee) : null;
    const messages = version ? version.avant : ancien;
    const fil = [...messages, version ? version.question : questionAffichee].slice(-MAX_MSG);
    if (version) {
      // La suite remplacée disparaît de l'écran pendant la réponse (elle reste gardée comme version précédente).
      messagesRef.current = messages;
      setMessages(messages);
    }
    setDernierEchec(undefined);
    setOccupe(true);
    setErreur('');
    setEnAttente(visible); // la question s'affiche tout de suite, en attendant la réponse
    setAttentePieces(affichees);
    // Le message quitte la barre, comme dans les autres assistants (« Réessayer » le garde en cas d'échec). Un message
    // qui sort de la file ne touche pas à la barre : la personne y écrit peut-être déjà la suite.
    if (!depuisFile) {
      setSaisie('');
      if (!affichage) setPieces([]);
    }
    arretVolontaire.current = false;

    // Pilotage : un ordre (« ouvre les réglages ») navigue directement, sans appel à l'IA.
    // Un message avec document ou pièce jointe ne doit jamais déclencher un ordre.
    const ordre = affichage || jointes.length ? null : detecterOrdre(texte);
    if (ordre) {
      pousser([...fil, { role: 'assistant' as const, content: ordre.reponse }].slice(-MAX_MSG));
      setEnAttente('');
      setAttentePieces([]);
      setOccupe(false);
      router.push(ordre.cible);
      return;
    }

    try {
      // Un document déjà importé plus tôt dans la discussion sert de référence aux questions suivantes.
      const contexteDoc = affichage || docs.length ? '' : documentActif.current;
      // Discussion longue : les messages déjà résumés ne repartent pas, le résumé les remplace.
      const resume = resumeDe(chatId.current);
      const texteSeul = preparerRequete(
        messages.slice(couverts(messages, resume)),
        contexteDoc ? pourIA + '\n\nDocument de référence :\n' + contexteDoc : pourIA,
      );
      // Cosinus : le serveur donne à Six ses consignes d'agent de travail.
      // Chat de l'app de bureau : le navigateur interne existe, Six peut le piloter pour une demande web.
      const fournisseurExplicite = !sixtouch && fournisseur !== 'auto' ? fournisseur : undefined;
      const navigateurChat =
        !sixtouch && !fournisseurExplicite && navigateurIntegre() && !appelActif.current;
      // App de bureau (Electron) ou Six pour Windows : Six peut aussi piloter l'ordinateur (accords demandés par l'app).
      const ordinateurDispo = estBureau() && Boolean(pontOrdinateur()) && !appelActif.current;
      const preferences = lireInstructions();
      // Cosinus dans un dossier de l'ordinateur : son SIX.md (instructions du projet) part avec la demande.
      const instructionsDossier =
        sixtouch && !enCloud && dossier ? await lireInstructionsDossier(dossier) : '';
      // La source de la saisie ne vaut que pour cette demande : la suivante repart du clavier.
      const source = sourceSaisie.current;
      sourceSaisie.current = null;
      // Sous la barre : Mercure / Vénus / Pluton, l'effort et (Cosinus) la façon de faire.
      const { gamme, effort, conduite } = lireReglagesModele();
      // Tâche d'agent : un identifiant pour que les messages envoyés pendant le travail lui parviennent.
      // Partout (Chat, Responsive, Cosinus) : un message ajouté en plein travail ne l'arrête jamais.
      const tacheId = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      tacheRef.current = tacheId;
      ajoutsRef.current = [];
      setAjouts([]);
      const reglagesModele = {
        ...(gamme !== 'venus' ? { gamme } : {}),
        ...(effort !== 'moyen' ? { effort } : {}),
        ...(sixtouch && conduite !== 'auto' ? { conduite } : {}),
        // Chat : méthode choisie avec une commande « / » (« /document … »), pour ce message seulement.
        ...(!sixtouch && skillSlash && skillSlash !== 'auto' ? { skill: skillSlash } : {}),
      };
      const corps =
        Object.keys(reglagesModele).length ||
        resume ||
        source ||
        images.length ||
        sixtouch ||
        projetId ||
        navigateurChat ||
        appelActif.current ||
        preferences ||
        fournisseurExplicite
          ? JSON.stringify({
              ...(JSON.parse(texteSeul) as object),
              ...(resume ? { resume: resume.texte } : {}),
              ...(tacheId ? { tache: tacheId } : {}),
              ...(source ? { saisie: source } : {}),
              ...reglagesModele,
              ...(fournisseurExplicite ? { fournisseur: fournisseurExplicite } : {}),
              ...(preferences ? { preferences } : {}),
              ...(ordinateurDispo ? { ordinateur: true } : {}),
              ...(ordinateurDispo && caoIntegree() ? { cao: true } : {}),
              ...(ordinateurDispo && estAppWindows() ? { ordinateurGestes: true } : {}),
              ...(!sixtouch && projetId ? { projetId } : {}),
              ...(!sixtouch && appelActif.current ? { vocal: true } : {}),
              ...(navigateurChat
                ? {
                    navigateur: true,
                    navigateurSession: JSON.parse(sessionStorage.getItem(cleAgent()) || '{}')
                      .session,
                  }
                : {}),
              ...(sixtouch
                ? {
                    mode: 'sixtouch',
                    skill: skillSlash ?? skill,
                    capacites: normaliserCapacites(lireCapacites()),
                    ...(projetId ? { projetId } : {}),
                    ...(appelActif.current ? { vocal: true } : {}),
                    ...(enCloud && env?.cloud ? { cloud: env.cloud } : dossier ? { dossier } : {}),
                    ...(!enCloud && dossier && espaceSurOrdinateur() ? { pontEspace: true } : {}),
                    ...(instructionsDossier ? { instructionsDossier } : {}),
                    ...(lecture.length ? { dossiersLecture: lecture } : {}),
                    navigateurSession: JSON.parse(sessionStorage.getItem(cleAgent()) || '{}')
                      .session,
                  }
                : {}),
              ...(images.length
                ? {
                    images: images.map(imagePourEnvoi),
                  }
                : {}),
            })
          : texteSeul;
      const initEnvoi: RequestInit = {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
        body: corps,
      };
      setEtapesEnCours([]);
      setActionsEnCours([]);
      pagesEnCours.current = [];
      remoteRef.current?.publier('debut', { texte: affichage ?? texte });
      setPlanEnCours([]);
      let data: ChatResult & {
        error?: string;
        etapes?: string[];
        actions?: ActionAgent[];
        fichiers?: string[];
        cloudFichiers?: string;
        plan?: { texte: string; faite: boolean }[];
      };
      // Cosinus dans l'app de bureau, dossier de l'ordinateur : le moteur d'agent de l'ordinateur fait le travail (le
      // cerveau reste en ligne, compté sur le forfait). Photos ou Cloud : l'agent en ligne, comme avant.
      const surOrdinateur =
        sixtouch &&
        !enCloud &&
        Boolean(dossier) &&
        !images.length &&
        !appelActif.current &&
        // SolidWorks (pièce construite par code) et le navigateur de Cosinus : l'agent en ligne, qui a ces outils.
        !demandeCao(pourIA) &&
        !demandeNavigateurInterne(pourIA) &&
        (await moteurLocalDisponible());
      if (surOrdinateur)
        data = await requeteAgent('', initEnvoi, (signal) =>
          reponseMoteurLocal(
            {
              tache: pourIA,
              dossier,
              // Commencer faible pour finir fort : Pluton si la personne n'est pas satisfaite (lib/montee-modele.ts).
              modele: gammePourDemande(
                gamme,
                pourIA,
                messages.some((m) => m.role === 'assistant'),
              ).gamme,
              discussion: chatId.current,
              // Effort et façon de faire choisis sous la barre : le moteur les applique aussi.
              effort,
              conduite,
              contexte: messages
                .slice(-8)
                .map(
                  (m) => `${m.role === 'user' ? 'Personne' : 'Six'} : ${m.content.slice(0, 1500)}`,
                )
                .join('\n'),
            },
            signal,
            // Les messages envoyés pendant le travail rejoignent cette tâche (donnerALaTache).
            tacheId,
          ),
        );
      else if (sixtouch || navigateurChat) data = await requeteAgent('/api/chat', initEnvoi);
      else {
        const res = await requete('/api/chat', initEnvoi);
        data = (await res.json().catch(() => ({}))) as ChatResult & { error?: string };
        if (!res.ok) throw new Error(data.error ?? 'Erreur inattendue. Réessayez.');
      }
      if (typeof data.reponse !== 'string' || !data.reponse.trim()) {
        throw new Error('Six a renvoyé une réponse vide. Réessayez.');
      }
      // Rapport demandé (routeur) : la réponse arrive aussi comme document joint, prêt à télécharger.
      const formatsRapport = formatsParDefaut(
        question,
        /(?<![\wÀ-ÿ])pdf(?![\wÀ-ÿ])/i.test(question)
          ? ['pdf']
          : /(?<![\wÀ-ÿ])(word|docx)(?![\wÀ-ÿ])/i.test(question)
            ? ['docx']
            : [],
      );
      const reponseSix: ChatMessage = {
        // Un vrai rapport seulement : pas de fichier Word pour un refus ou une réponse de quelques lignes. Et jamais
        // quand Six a travaillé avec ses outils (ordinateur, agent) : le vrai fichier qu'il a créé est joint à la
        // place, et un Word de sa réponse (« le rapport est prêt… ») ne servirait à rien.
        ...(formatsRapport.length &&
        !surOrdinateur &&
        !data.actions?.length &&
        !data.fichiers?.length &&
        data.reponse.length > 1200 &&
        !/je ne peux pas|je n['’]ai pas (les outils|acc[eè]s)/i.test(data.reponse)
          ? { document: formatsRapport.includes('pdf') ? 'pdf' : 'docx' }
          : {}),
        role: 'assistant',
        date: Date.now(),
        content: data.reponse,
        ...(data.usage ? { usage: data.usage } : {}),
        ...(typeof data.modele === 'string' && data.modele ? { modele: data.modele } : {}),
        ...(data.etapes?.length ? { etapes: data.etapes } : {}),
        ...(data.actions?.length ? { actions: data.actions } : {}),
        ...(pagesEnCours.current.length ? { pages: [...pagesEnCours.current] } : {}),
        ...(data.fichiers?.length ? { fichiers: data.fichiers } : {}),
        ...(data.cloudFichiers ? { cloudFichiers: data.cloudFichiers } : {}),
        ...(data.lieux?.length ? { lieux: data.lieux } : {}),
        ...(data.sources?.length ? { sources: data.sources } : {}),
        ...(data.plan?.length ? { plan: data.plan } : {}),
      };
      // Un fichier vient d'être enregistré par l'agent : l'onglet Fichiers se met à jour.
      if (data.fichiers?.length) window.dispatchEvent(new Event('six-espace-maj'));
      // Les messages envoyés pendant le travail restent dans la discussion, à leur place, avant la réponse.
      const suite = [...fil, ...ajoutsRecus(), reponseSix].slice(-MAX_MSG);
      setAnimee(suite.length - 1); // seule la réponse qui arrive s'écrit progressivement
      pousser(suite);
      // Fichiers créés : copiés aussi pour les téléphones du compte (Remote), où ils se téléchargent.
      if (data.fichiers?.length && chatId.current) {
        const cloud = data.cloudFichiers;
        void televerserFichiers(chatId.current, data.fichiers, (f) =>
          avecDossier(cloud ? `cloud:${cloud}` : vueFichiers, { f }),
        ).then((distants) => {
          if (!distants.length) return;
          pousser(
            messagesRef.current.map((x) =>
              x === reponseSix ? { ...x, fichiersDistants: distants } : x,
            ),
          );
        });
      }
      // Un fichier livré (artefact) s'ouvre aussitôt dans le panneau, avec ses versions précédentes.
      const { artefacts } = extraireArtefacts(data.reponse);
      const nouveau =
        artefacts.findLast((a) => genreArtefact(a) === 'presentation') ?? artefacts.at(-1);
      if (nouveau) {
        const toutes = versionsDe(
          suite.filter((x) => x.role === 'assistant').map((x) => x.content),
        ).get(nouveau.nom) ?? [nouveau];
        ouvrirArtefact({ versions: toutes, version: toutes.length - 1 });
      } else if (data.fichiers?.length) ouvrirFichierCree(data.fichiers[0], data.cloudFichiers);
      if (docEnvoye) {
        documentActif.current = docEnvoye;
        setDocumentAReimporter(false);
      }
      notifierFinReponse(
        data.reponse,
        titreDe(suite),
        `six-fin-${chatId.current}`,
        `${window.location.pathname}?c=${encodeURIComponent(chatId.current)}`,
      );
      remoteRef.current?.publier('fin', { texte: data.reponse });
      return data.reponse;
    } catch (e) {
      remoteRef.current?.publier('erreur', {
        texte: e instanceof Error ? e.message : 'Erreur inattendue.',
      });
      // « Envoyer maintenant » : la demande interrompue reste dans la discussion (elle ne disparaît plus) ; Six voit
      // qu'elle a été coupée et le nouveau message part juste après, avec elle en mémoire.
      const interrompue = passerDevant.current && !version;
      if (interrompue)
        pousser(
          [
            ...fil,
            ...ajoutsRecus(),
            {
              role: 'assistant' as const,
              content: 'Interrompu : vous avez envoyé un nouveau message.',
              date: Date.now(),
            },
          ].slice(-MAX_MSG),
        );
      else {
        setDernierEchec({ texte, affichage, document, jointes, reprise });
        // Messages donnés à une tâche qui a échoué : ils reviennent dans la barre, rien n'est perdu.
        const perdus = ajoutsRecus().map((m) => m.content);
        if (perdus.length) setSaisie((s) => [...perdus, s].filter(Boolean).join(' '));
      }
      // Modification ou relance qui échoue : la question corrigée reste affichée, sans réponse, avec « Réessayer »
      // (12/12 : la discussion revenait à l'ancienne question, la correction semblait perdue). Les anciennes
      // versions restent accessibles par les flèches.
      if (version && !interrompue) {
        messagesRef.current = fil;
        setMessages(fil);
      }
      // Échec ou arrêt : les messages en attente reviennent dans la barre au lieu de partir sans contexte.
      const enFile = fileRef.current;
      if (enFile.length && !passerDevant.current) {
        setFile([]);
        setSaisie((s) => rendreALaSaisie(enFile, s, []).texte);
        setPieces((p) => rendreALaSaisie(enFile, '', p).pieces);
      }
      // Arrêt demandé par la personne : pas de message d'erreur, juste « Réessayer ».
      setErreur(
        arretVolontaire.current
          ? ''
          : e instanceof Error
            ? e.message
            : 'Six ne répond pas pour le moment. Réessayez.',
      );
    } finally {
      tacheRef.current = null;
      setEnAttente('');
      setAttentePieces([]);
      setPlanEnCours([]);
      setOccupe(false);
    }
  }

  const envoyerPendantAppel = useRef<(texte: string) => Promise<string | undefined>>(
    async () => undefined,
  );
  useEffect(() => {
    envoyerPendantAppel.current = (texte) => envoyer(texte, undefined, undefined, [], true);
  });

  function raccrocher() {
    appelActif.current = false;
    ecouteAppel.current?.abort();
    toucherSphere.current?.();
    operation.current?.abort();
    window.speechSynthesis?.cancel();
    lectureElevenLabs.current?.abort();
    finirLecture.current?.();
    finirLecture.current = null;
    setAppel(false);
  }

  async function lireReponse(texte: string, langueDetectee?: LangueVoix): Promise<void> {
    const synthese = window.speechSynthesis;
    const prefs = lirePreferencesVoix();
    const langue = prefs.langue === 'auto' ? (langueDetectee ?? 'auto') : prefs.langue;
    const distante = voixElevenLabsPourLecture(prefs.voix, langue);
    if (distante) {
      if (!appelActif.current) return;
      const aLire = texteALire(texte);
      if (!aLire) return;
      const ctl = new AbortController();
      lectureElevenLabs.current = ctl;
      try {
        await lireAvecElevenLabs(aLire, distante.selection, prefs.vitesse, ctl.signal);
      } catch (e) {
        if (!ctl.signal.aborted)
          throw new Error(
            `Six ne peut pas lire avec ElevenLabs. ${e instanceof Error ? e.message : ''}`.trim(),
            { cause: e },
          );
      } finally {
        if (lectureElevenLabs.current === ctl) lectureElevenLabs.current = null;
      }
      return;
    }
    if (!synthese || typeof SpeechSynthesisUtterance === 'undefined')
      throw new Error('Six ne peut pas lire sa réponse à voix haute sur cet appareil.');
    const voixChoisie = choisirVoix(await chargerVoix(), { ...prefs, langue });
    if (!appelActif.current) return;
    // Par passages : un seul bloc très long se coupe sur certains appareils, phrase par phrase la voix hache.
    const morceaux = passagesALire(texte);
    await new Promise<void>((resolve, reject) => {
      let termine = false;
      const finir = () => {
        if (termine) return;
        termine = true;
        finirLecture.current = null;
        resolve();
      };
      finirLecture.current = finir;
      if (!morceaux.length) return finir();
      function lireMorceau(index: number) {
        const morceau = morceaux[index];
        if (!morceau || termine || !appelActif.current) return finir();
        const voix = new SpeechSynthesisUtterance(morceau);
        voix.lang = voixChoisie?.lang ?? bcp47(langue);
        if (voixChoisie) voix.voice = voixChoisie;
        voix.rate = prefs.vitesse;
        voix.onend = () => lireMorceau(index + 1);
        voix.onerror = (e) => {
          if (e.error === 'interrupted' || e.error === 'canceled' || !appelActif.current) finir();
          else {
            termine = true;
            finirLecture.current = null;
            reject(
              new Error(
                'Six ne peut pas lire sa réponse dans cette langue. Vérifiez les voix installées sur cet appareil.',
              ),
            );
          }
        };
        synthese.speak(voix);
      }
      lireMorceau(0);
    });
  }

  /** Transcription d'une phrase du mode vocal par le serveur de Six. */
  async function transcrireAudio(audio: Blob, signal?: AbortSignal) {
    const langue = lirePreferencesVoix().langue;
    const form = new FormData();
    form.append('audio', audio);
    form.append('langue', langue);
    const res =
      (await transcrireSurBureau(audio, langue)) ??
      (await fetch('/api/chat/transcription', {
        method: 'POST',
        headers: await entetesCompte(),
        body: form,
        signal,
      }));
    const data = (await res.json().catch(() => ({}))) as {
      texte?: string;
      langue?: LangueVoix;
      error?: string;
    };
    if (!res.ok)
      throw new Error(data.error ?? 'Six n’a pas pu transcrire votre phrase. Réessayez.');
    return {
      texte: typeof data.texte === 'string' ? data.texte.trim() : '',
      langue: estLangueVoix(data.langue) && data.langue !== 'auto' ? data.langue : undefined,
    };
  }

  async function lancerAppel() {
    if (appelActif.current) return raccrocher();
    if (occupe || enregistre) return;
    const prefs = lirePreferencesVoix();
    if (
      prefs.voix !== VOIX_ELEVENLABS_AUTO &&
      !trouverVoixElevenLabs(prefs.voix) &&
      (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined')
    ) {
      setErreur('La lecture vocale n’est pas disponible sur cet appareil.');
      return;
    }
    const bureau = estBureau();
    const moteurRequis = bureau || ((await plateforme()) === 'web' && !dicteeDisponible());
    let parMoteur = false;
    if (moteurRequis || prefs.langue === 'auto') {
      const pret = await (
        pontVoixBureau()?.disponible() ??
        fetch('/api/chat', { cache: 'no-store' })
          .then((r) => (r.ok ? (r.json() as Promise<{ transcription?: boolean }>) : null))
          .then((d) => d?.transcription === true)
      ).catch(() => false);
      parMoteur = pret;
      if (moteurRequis && !pret) {
        setErreur(
          bureau
            ? 'Le mode vocal est indisponible pour le moment.'
            : 'Le mode vocal est indisponible pour le moment.',
        );
        return;
      }
    }
    setErreur('');
    appelActif.current = true;
    setAppel(true);
    // Le modèle se charge pendant que la personne dit sa première phrase (sinon la première réponse attend).
    void fetch('/api/chat/prechauffer', { method: 'POST' }).catch(() => {});
    try {
      while (appelActif.current) {
        if (lirePreferencesVoix().declenchement === 'toucher') {
          setPhaseAppel('attente');
          await new Promise<void>((resolve) => {
            toucherSphere.current = resolve;
          });
          toucherSphere.current = null;
          if (!appelActif.current) break;
        }
        setPhaseAppel('ecoute');
        let phrase: string;
        let langueDetectee: LangueVoix | undefined;
        if (parMoteur) {
          ecouteAppel.current = new AbortController();
          const resultat = await ecouterPhrase(transcrireAudio, ecouteAppel.current.signal);
          phrase = resultat?.texte ?? '';
          langueDetectee = resultat?.langue;
          if (phrase) sourceSaisie.current = transcrit();
          if (!appelActif.current) break;
          // Personne n'a parlé, ou Whisper a « entendu » une phrase fantôme sur un bruit : Six continue d'écouter.
          if (!phrase || estPhraseFantome(phrase)) continue;
        } else {
          try {
            phrase = (await dictee()).trim();
          } catch (e) {
            // Téléphone : personne n'a parlé pendant un moment, Six continue d'écouter (il ne raccroche pas).
            if (appelActif.current && e instanceof Error && e.message === 'dictée vide') continue;
            throw e;
          }
          if (!appelActif.current) break;
          if (!phrase) throw new Error('Je n’ai rien entendu. Réessayez.');
        }
        setPhaseAppel('reflechit');
        const reponse = await envoyerPendantAppel.current(phrase);
        if (!appelActif.current || !reponse) break;
        setPhaseAppel('parle');
        await lireReponse(reponse, langueDetectee);
        // Petite pause avant de réécouter : le micro ne doit pas capter la fin de la voix de Six.
        await new Promise((r) => setTimeout(r, 450));
      }
    } catch (e) {
      if (appelActif.current) {
        setErreur(
          e instanceof Error && (e.message.startsWith('Six ne peut pas lire') || parMoteur)
            ? e.message
            : await messageErreurDictee(e),
        );
      }
    } finally {
      raccrocher();
    }
  }
  // App de bureau : tâche envoyée par un téléphone appairé (?tache=…). La discussion prend l'identifiant choisi par
  // le téléphone, son Remote privé est activé (le téléphone la suit en direct), puis la tâche part.
  const tacheId = params.get('tache') ?? '';
  // Discussion démarrée depuis le téléphone (tâche envoyée à cet ordinateur) : son Remote s'active tout seul.
  const [depuisTelephone, setDepuisTelephone] = useState(false);
  useEffect(() => {
    if (tacheId) setDepuisTelephone(true);
  }, [tacheId]);
  const [, setRelance] = useState(0);
  useEffect(() => {
    if (!tacheId || !sixtouch) return;
    let fini = false;
    void (async () => {
      const sb = await supabase();
      if (!sb) return;
      const { data } = await sb
        .from('six_ordinateur_demandes')
        .select('donnees')
        .eq('id', tacheId)
        .maybeSingle();
      const d = (data as { donnees?: { texte?: string; discussion?: string } } | null)?.donnees;
      if (fini || !d?.texte || !d.discussion) return;
      // Laisse d'abord l'adresse ouvrir une nouvelle discussion dans l'environnement demandé.
      await new Promise((r) => setTimeout(r, 400));
      if (fini) return;
      chatId.current = d.discussion;
      await sb.from('six_remotes').upsert(
        {
          discussion: d.discussion,
          titre: d.texte.slice(0, 80),
          public_lecture: false,
          messages: [],
        },
        { onConflict: 'proprietaire,discussion', ignoreDuplicates: true },
      );
      setRelance((n) => n + 1); // le Remote relit la discussion et commence à publier
      await new Promise((r) => setTimeout(r, 1500));
      if (fini) return;
      void envoyer(d.texte);
      void sb.from('six_ordinateur_demandes').update({ etat: 'fini' }).eq('id', tacheId);
      router.replace(envDemande ? `/cosinus?e=${encodeURIComponent(envDemande)}` : '/cosinus');
    })();
    return () => {
      fini = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois par tâche reçue
  }, [tacheId]);

  // La réponse est arrivée : toute la file part en un tour. Plusieurs messages deviennent une liste de tâches
  // que Six traite dans l'ordre (lib/file-messages.ts) ; un seul message part tel quel.
  useEffect(() => {
    if (occupe || !file.length) return;
    passerDevant.current = false;
    const groupe = regrouperFile(file);
    setFile([]);
    void envoyer(groupe.texte, groupe.affichage, undefined, groupe.pieces, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- envoyer change à chaque rendu ; seul l'état compte
  }, [occupe, file]);

  // — Pièces jointes (bouton +) : préparées sur l'appareil, puis montrées en carrés dans la barre. Elles partent avec
  // le prochain message. Images réduites, vidéos découpées en images, documents lus (texte ou PDF). —
  importerRef.current = (f: File[]) => importerFichiers(f);
  async function importerFichiers(liste: FileList | File[] | null) {
    const fichiers = Array.from(liste ?? []).filter(
      (f) =>
        !f.webkitRelativePath
          .split('/')
          .some(
            (partie) =>
              partie.startsWith('.') || ['node_modules', 'dist', 'build'].includes(partie),
          ),
    );
    if (!fichiers.length) return;
    if (fichiers.length + pieces.length > 100) {
      setErreur('Ajoutez au plus 100 fichiers à la fois. Choisissez un sous-dossier plus petit.');
      return;
    }
    // La lecture se fait à côté de la réponse en cours : on peut joindre ou coller à tout moment.
    setLectures((n) => n + fichiers.length);
    setErreur('');
    const nouvelles: Piece[] = [];
    for (const fichier of fichiers) {
      try {
        const chemin = await cheminDuFichierAttendu(fichier);
        const estVideo =
          fichier.type.startsWith('video/') ||
          /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(fichier.name);
        const estImage =
          fichier.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|svg)$/i.test(fichier.name);
        if (fichier.size > (estVideo ? MAX_VIDEO : MAX_FICHIER))
          throw new Error(`le fichier dépasse ${estVideo ? '500' : '50'} Mo.`);
        const nom = fichier.webkitRelativePath || fichier.name;
        // Photos et vidéos : comme tout fichier, l'original est gardé dans le stockage privé du compte (50 Mo au
        // plus) ; Six lit l'aperçu, la personne rouvre l'original depuis la conversation, sur tous ses appareils.
        if (estImage || estVideo) {
          const [lue, stockage] = await Promise.all([
            estImage ? lireImage(fichier) : lireVideo(fichier),
            televerserPiece(fichier, fichier.name),
          ]);
          nouvelles.push({
            ...lue,
            nom,
            ...(chemin ? { chemin } : {}),
            ...(stockage ? { stockage } : {}),
          });
        } else {
          const estPdf = fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name);
          const estDocx = /\.docx$/i.test(fichier.name);
          // Tout type de fichier est accept\u00E9. Six lit le texte qu'il peut (PDF, Word, PowerPoint, texte) ; pour les
          // autres (binaire, CAO\u2026), il sait qu'un fichier est joint, et le fichier lui-m\u00EAme voyage intact.
          const estPptx = /\.pptx$/i.test(fichier.name);
          const resume = `[Fichier joint : ${fichier.name}, ${Math.max(1, Math.round(fichier.size / 1024))} ko. Son contenu n'est pas lisible directement.]`;
          let texte = '';
          try {
            texte = estPdf
              ? await extrairePdf(fichier)
              : estDocx
                ? texteDeBlocs(await lireDocx(await fichier.arrayBuffer()))
                : estPptx
                  ? (await lirePptx(await fichier.arrayBuffer()))
                      .map((d) => `Diapositive ${d.numero} : ${d.titre}\n${d.lignes.join('\n')}`)
                      .join('\n\n')
                  : await fichier.text();
          } catch {
            texte = '';
          }
          if (texte.includes('\0') || texte.includes('\uFFFD') || !texte.trim()) texte = resume;
          const stockage = await televerserPiece(fichier, fichier.name);
          while (encoder.encode(JSON.stringify(texte)).length > TAILLE_DOC_MAX)
            texte = `${texte.slice(0, Math.floor(texte.length * 0.8))}\n\n[… document tronqué]`;
          nouvelles.push({
            id: nouvelId(),
            genre: 'document',
            nom: fichier.webkitRelativePath || fichier.name,
            texte,
            images: [],
            ...(chemin ? { chemin } : {}),
            ...(stockage ? { stockage } : {}),
            ...(fichier.name === NOM_TEXTE_COLLE ? { extrait: extraitTexte(texte) } : {}),
          });
        }
      } catch (e) {
        setErreur(
          `Lecture de « ${fichier.name} » impossible : ${e instanceof Error ? e.message : 'réessayez.'}`,
        );
      } finally {
        setLectures((n) => Math.max(0, n - 1));
      }
    }
    setPieces((p) => [...p, ...nouvelles]);
    if (docInput.current) docInput.current.value = '';
    champ.current?.focus();
  }

  // — Message vocal : enregistrement navigateur, transcription serveur, envoi auto. —
  /** Message vocal : la flèche arrête l'enregistrement, le fait transcrire et l'envoie aussitôt. */
  function envoyerAudioVocal() {
    envoiApresVocal.current = true;
    mediaRecorder.current?.stop(); // la fin de l'enregistrement déclenche la transcription (onstop)
  }

  async function basculerMicro() {
    if (appelActif.current || finitionVocal.current) return;
    if (enregistre) {
      mediaRecorder.current?.stop(); // la fin déclenche la transcription dans onstop (texte dans la barre)
      return;
    }
    // Dictée en cours (téléphone, navigateur) : toucher le micro la termine, le texte déjà dit est gardé.
    if (micOccupe && operationMicro.current) {
      operationMicro.current.abort();
      return;
    }
    // Transcription finale encore en cours (moteur de l'ordinateur) : le micro se coupe tout de suite, le texte de
    // l'aperçu reste dans la barre.
    if (micOccupe && estBureau()) {
      oublierDicteeEnAttente();
      return;
    }
    if (micOccupe || verrouMicro.current) return;
    const generation = ++generationDictee.current;
    setErreur('');
    verrouMicro.current = true;
    if ((await plateforme()) !== 'web') {
      setMicOccupe(true);
      let texte = '';
      // Les mots s'écrivent dans la barre pendant qu'on parle, à la suite de ce qui y était déjà.
      const avant = saisie.trim() ? `${saisie.trimEnd()} ` : '';
      try {
        texte = await dictee({
          surTexte: (t) => setSaisie(avant + corrigerEnDirect(t, (x) => setSaisie(avant + x))),
          silenceMs: 3200,
        });
      } catch (e) {
        setSaisie((s) => (s.trim() ? s : avant.trimEnd()));
        setErreur(await messageErreurDictee(e));
      } finally {
        verrouMicro.current = false;
        setMicOccupe(false);
      }
      // Le texte dicté reste dans la barre : la personne le relit, puis l'envoie avec la flèche.
      // Sur téléphone, le clavier ne remonte pas tout seul (03/12 : il montait et descendait à chaque dictée).
      if (texte.trim() && generation === generationDictee.current) {
        const brut = texte.trim();
        const dit = finirCorrectionEnDirect(brut);
        setSaisie(avant + dit);
        if (window.matchMedia('(pointer: fine)').matches) champ.current?.focus();
        corrigerALaFin(brut, dit);
      }
      return;
    }
    verrouMicro.current = false;
    let serviceVocal = transcription;
    if (estBureau() && serviceVocal !== true) {
      verrouMicro.current = true;
      try {
        const pont = pontVoixBureau();
        if (pont) serviceVocal = await pont.disponible();
        else {
          const res = await fetch('/api/chat', { signal: AbortSignal.timeout(5000) });
          if (res.ok) serviceVocal = (await res.json()).transcription === true;
        }
        setTranscription(serviceVocal);
      } catch {
        /* Le message de disponibilité ci-dessous permet de réessayer. */
      } finally {
        verrouMicro.current = false;
      }
    }
    if (serviceVocal !== true) {
      if (serviceVocal === null) {
        setErreur('Vérification du service vocal en cours. Réessayez dans quelques secondes.');
        return;
      }
      if (estBureau()) {
        setErreur('La dictée est indisponible pour le moment.');
        return;
      }
      if (!dicteeDisponible()) {
        setErreur('La dictée est indisponible pour le moment.');
        return;
      }
      verrouMicro.current = true;
      setMicOccupe(true);
      let texte = '';
      try {
        texte = await dictee();
      } catch (e) {
        setErreur(await messageErreurDictee(e));
      } finally {
        verrouMicro.current = false;
        setMicOccupe(false);
      }
      // Le texte dicté arrive dans la barre : la personne le relit, puis l'envoie avec la flèche.
      if (texte.trim() && generation === generationDictee.current) {
        const dit = texte.trim();
        setSaisie((avant) => (avant.trim() ? `${avant.trimEnd()} ${dit}` : dit));
        champ.current?.focus();
        corrigerALaFin(dit);
      }
      return;
    }

    // Le micro navigateur n'existe qu'en contexte sécurisé (HTTPS ou localhost).
    // En HTTP simple (adresse IP, preview distante) : on l'explique au lieu d'un échec opaque.
    if (!window.isSecureContext || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      setErreur(
        window.isSecureContext
          ? 'Ce navigateur ne permet pas le micro. Ouvrez Six en HTTPS ou sur localhost.'
          : 'Le micro demande une connexion sécurisée : ouvre Six en HTTPS, pas en HTTP.',
      );
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setErreur(
        'Ce navigateur ne sait pas enregistrer de vocal. Mettez-le à jour ou écrivez votre message.',
      );
      return;
    }

    verrouMicro.current = true;
    let flux: MediaStream | undefined;
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: audioMicro() });
      chunksAudio.current = [];
      const mr = new MediaRecorder(flux);
      mediaRecorder.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksAudio.current.push(e.data);
      };
      mr.onerror = () => {
        setEnregistre(false);
        mr.stream.getTracks().forEach((t) => t.stop());
        setErreur('Enregistrement interrompu. Réessayez.');
      };
      mr.onstop = () => {
        mr.stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(minuterieDirect.current);
        enDirect.current?.abort();
        setEnregistre(false);
        const blob = new Blob(chunksAudio.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size === 0) {
          setErreur('Je n’ai reçu aucun son. Réessayez en parlant après le clic.');
          return;
        }
        void envoyerVocal(blob, envoiApresVocal.current, generation);
      };
      envoiApresVocal.current = false;
      saisieAvantVocal.current = champ.current?.value ?? '';
      // Transcription en direct : toutes les 1,5 s, ce qui a déjà été dit est transcrit et s'affiche dans la barre,
      // mot à mot, pour voir les erreurs tout de suite. Le texte final remplace cet aperçu à l'arrêt.
      mr.start(500);
      minuterieDirect.current = window.setInterval(() => void transcrireEnDirect(mr), 1500);
      setEnregistre(true);
    } catch (e) {
      flux?.getTracks().forEach((piste) => piste.stop());
      const nom = e instanceof DOMException ? e.name : '';
      if (nom === 'NotAllowedError' || nom === 'SecurityError')
        setErreur(await messageMicroRefuse());
      else if (nom === 'NotFoundError' || nom === 'OverconstrainedError')
        setErreur(MESSAGE_PAS_DE_MICRO);
      else setErreur('Le micro n’a pas répondu. Réessayez, ou écrivez votre message en attendant.');
    } finally {
      verrouMicro.current = false;
    }
  }

  /** Aperçu de la transcription pendant la dictée (une seule demande à la fois). */
  async function transcrireEnDirect(mr: MediaRecorder) {
    if (enDirect.current || mr.state !== 'recording' || !chunksAudio.current.length) return;
    const controleur = new AbortController();
    enDirect.current = controleur;
    try {
      const form = new FormData();
      const audio = new Blob(chunksAudio.current, { type: mr.mimeType || 'audio/webm' });
      const langue = lirePreferencesVoix().langue;
      form.append('audio', audio);
      form.append('langue', langue);
      const res =
        (await transcrireSurBureau(audio, langue, true)) ??
        (await fetch('/api/chat/transcription', {
          method: 'POST',
          headers: await entetesCompte(),
          body: form,
          signal: controleur.signal,
        }));
      const data = (await res.json().catch(() => ({}))) as { texte?: string };
      if (
        !controleur.signal.aborted &&
        res.ok &&
        data.texte &&
        !estPhraseFantome(data.texte) &&
        mr.state === 'recording'
      )
        setSaisie(
          joindreTexte(
            saisieAvantVocal.current,
            corrigerEnDirect(data.texte.trim(), (x) => {
              if (mr.state === 'recording') setSaisie(joindreTexte(saisieAvantVocal.current, x));
            }),
          ),
        );
    } catch {
      /* aperçu seulement : le texte final arrive à l'arrêt */
    } finally {
      if (enDirect.current === controleur) enDirect.current = null;
    }
  }

  async function envoyerVocal(
    blob: Blob,
    envoyerApres = false,
    generation = generationDictee.current,
  ) {
    const perimee = () => generation !== generationDictee.current;
    setMicOccupe(true);
    setFinitionVocal(true);
    setErreur('');
    let texte = '';
    try {
      const form = new FormData();
      const langue = lirePreferencesVoix().langue;
      form.append('audio', blob);
      form.append('langue', langue);
      const res =
        (await transcrireSurBureau(blob, langue)) ??
        (await requete(
          '/api/chat/transcription',
          { method: 'POST', headers: await entetesCompte(), body: form },
          operationMicro,
        ));
      const data = (await res.json().catch(() => ({}))) as { texte?: string; error?: string };
      if (!res.ok || !data.texte) throw new Error(data.error ?? 'Transcription impossible.');
      texte = data.texte.trim();
      sourceSaisie.current = transcrit();
    } catch (e) {
      // Pas de moteur vocal sur le serveur : on retombe sur la dictée du navigateur (Web Speech API).
      const msg = e instanceof Error ? e.message : '';
      const serveurIndispo =
        msg.includes('indisponible') || msg.includes('Transcription impossible');
      if (serveurIndispo && dicteeDisponible()) {
        setErreur('');
        try {
          texte = (await dictee()).trim();
        } catch (err) {
          setErreur(await messageErreurDictee(err));
          return;
        }
      } else
        setErreur(
          e instanceof Error ? e.message : 'Transcription impossible. Réessayez ou écrivez.',
        );
    } finally {
      setFinitionVocal(false);
      if (!perimee()) setMicOccupe(false);
    }
    // Envoyé, annulé ou nouvelle dictée entre-temps : ce texte ne réécrit pas la barre.
    if (perimee()) return;
    if (!texte || estPhraseFantome(texte)) {
      setSaisie(saisieAvantVocal.current);
      return;
    }
    const brut = texte;
    texte = finirCorrectionEnDirect(texte);
    const complet = joindreTexte(saisieAvantVocal.current, texte);
    if (envoyerApres) {
      setSaisie(complet);
      void envoyer(complet, undefined, undefined, pieces, true);
      return;
    }
    // Micro réappuyé : le texte reste dans la barre, à relire ou corriger avant d'envoyer.
    setSaisie(complet);
    champ.current?.focus();
    corrigerALaFin(brut, texte);
  }

  /**
   * Correction de fin de dictée : le texte dicté s'affiche tel quel, puis se réécrit proprement dans la barre
   * (orthographe, ponctuation, mots mal entendus, hésitations), sans changer ce que la personne a dit
   * (lib/correction-dictee.ts). Si elle a déjà modifié la barre entre-temps, on n'y touche pas.
   */
  /** Le texte corrigé par Six, ou null (hors ligne, trop long, rien à corriger : la dictée reste telle quelle). */
  async function demanderCorrection(
    texte: string,
    source: typeof sourceSaisie.current,
    signal: AbortSignal,
  ): Promise<string | null> {
    try {
      const res = await fetch('/api/chat/corriger-dictee', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await entetesCompte()) },
        body: JSON.stringify({ texte, ...(source ? { saisie: source } : {}) }),
        signal,
      });
      const j = (await res.json().catch(() => ({}))) as { texte?: string; corrige?: boolean };
      return res.ok && j.corrige && j.texte ? j.texte : null;
    } catch {
      return null;
    }
  }

  /**
   * Correction pendant la dictée (13/12) : le début déjà dit est corrigé par morceaux, une demande à la fois
   * (lib/correction-dictee.ts). Renvoie le texte à afficher tout de suite ; quand un morceau revient corrigé,
   * `afficher` remet la barre à jour sans attendre le prochain aperçu.
   */
  const correctionDirect = useRef<{
    generation: number;
    c: CorrectionEnCours | null;
    enCours: boolean;
    dernier: string;
    actif: boolean;
  } | null>(null);
  function corrigerEnDirect(brut: string, afficher: (texte: string) => void): string {
    const generation = generationDictee.current;
    if (correctionDirect.current?.generation !== generation)
      correctionDirect.current = { generation, c: null, enCours: false, dernier: '', actif: true };
    const e = correctionDirect.current;
    e.dernier = brut;
    const morceau = e.enCours || !e.actif ? null : morceauACorriger(brut, e.c);
    if (morceau) {
      e.enCours = true;
      // Début de l'aperçu changé entre-temps : tout est repris depuis le début, sans l'ancienne correction.
      const avant = morceau.jusqua === morceau.nouveau ? undefined : e.c?.propre;
      void demanderCorrection(
        morceau.nouveau,
        sourceSaisie.current,
        AbortSignal.timeout(4000),
      ).then((propre) => {
        e.enCours = false;
        // Correction douteuse ou absente : la phrase est gardée telle quelle, elle n'est pas redemandée.
        const phrase =
          propre && correctionEnDirectAcceptable(morceau.nouveau, propre)
            ? propre
            : morceau.nouveau;
        e.c = { brut: morceau.jusqua, propre: avant ? `${avant} ${phrase}` : phrase };
        if (phrase !== morceau.nouveau && e.actif && correctionDirect.current === e)
          afficher(appliquerCorrection(e.dernier, e.c));
      });
    }
    return appliquerCorrection(brut, e.c);
  }
  /** Fin de dictée : le texte final garde le début déjà corrigé, puis passe par la correction de fin. */
  function finirCorrectionEnDirect(texte: string): string {
    const e = correctionDirect.current;
    correctionDirect.current = null;
    if (!e || e.generation !== generationDictee.current) return texte;
    e.actif = false;
    return appliquerCorrection(texte, e.c);
  }

  // `affiche` : ce qui est dans la barre (début déjà corrigé pendant la dictée). La correction de fin repart toujours
  // de la dictée brute entière, avec tout son contexte, et remplace ce qui est affiché.
  function corrigerALaFin(dit: string, affiche = dit) {
    const source = sourceSaisie.current;
    const generation = generationDictee.current;
    if (dit.split(/\s+/).length < 3) return;
    setCorrectionDictee(true);
    correctionRef.current = true;
    // 2 secondes au plus (12/12) : au-delà, la dictée reste telle quelle et l'envoi n'attend plus.
    const delai = new AbortController();
    const minuterie = setTimeout(() => delai.abort(), 2000);
    void (async () => {
      try {
        const propre = await demanderCorrection(dit, source, delai.signal);
        if (propre && generation === generationDictee.current)
          setSaisie((s) => (s.includes(affiche) ? s.replace(affiche, propre) : s));
      } finally {
        clearTimeout(minuterie);
        correctionRef.current = false;
        if (generation === generationDictee.current) setCorrectionDictee(false);
        if (envoiApresCorrection.current) {
          envoiApresCorrection.current = false;
          // Le texte corrigé est d'abord affiché, puis le message part.
          setTimeout(() => champ.current?.form?.requestSubmit(), 60);
        }
      }
    })();
  }

  // Export PDF d'une réponse : le PDF est construit sur l'appareil (jsPDF, chargé à la demande).
  async function exporterMessage(m: ChatMessage) {
    setErreur('');
    const discussion = chatId.current;
    try {
      const { construirePdfSeven } = await import('@/lib/pdf-seven');
      const pdf = await construirePdfSeven([m], 'Réponse de Six');
      if (chatId.current === discussion)
        ouvrirFichier('Réponse de Six.pdf', { blob: pdf.output('blob') });
    } catch {
      setErreur('Export PDF impossible sur cet appareil. Réessayez.');
    }
  }

  // Versions de chaque fichier livré dans la discussion (même nom = nouvelle version).
  const versions = useMemo(
    () => versionsDe(messages.filter((m) => m.role === 'assistant').map((m) => m.content)),
    [messages],
  );
  // — Actions sur les messages : relancer, modifier, partir d'ici, Word. —
  const [edition, setEdition] = useState<{ index: number; texte: string } | null>(null);
  function relancer(i: number) {
    const m = messagesRef.current[i];
    if (!m || m.role !== 'user' || occupe) return;
    setEdition(null);
    void envoyer(m.content, undefined, undefined, [], true, { index: i, pieces: m.pieces });
  }
  /** Téléphone : l'ordinateur relance le message n de son fil. */
  function relancerDistant(i: number) {
    const m = distanteRef.current.messages[i];
    if (!m || m.role !== 'user' || distanteRef.current.occupe) return;
    void distanteRef.current
      .commander({ c: 'relancer', i, contenu: m.content.slice(0, 500) })
      .then((ok) => !ok && setErreur('Demande non envoyée à l’ordinateur. Réessayez.'));
  }
  function validerEdition() {
    if (edition && remoteId) {
      const m = distanteRef.current.messages[edition.index];
      const texte = edition.texte.trim();
      if (!m || !texte || distanteRef.current.occupe) return;
      setEdition(null);
      void distanteRef.current
        .commander({ c: 'modifier', i: edition.index, contenu: m.content.slice(0, 500), texte })
        .then((ok) => !ok && setErreur('Modification non envoyée à l’ordinateur. Réessayez.'));
      return;
    }
    if (!edition || occupe) return;
    const m = messagesRef.current[edition.index];
    const texte = edition.texte.trim();
    if (!m || !texte) return;
    setEdition(null);
    void envoyer(texte, undefined, undefined, [], true, { index: edition.index, pieces: m.pieces });
  }
  /** Nouvelle discussion qui reprend celle-ci jusqu'à ce message (même dossier pour Cosinus). */
  function bifurquer(i: number) {
    if (!memoireActive()) {
      setErreur(
        'Activez la mémoire de Six (Réglages → Votre Six) pour garder une nouvelle discussion.',
      );
      return;
    }
    const id = nouvelId();
    garderChat(id, jusquA(messagesRef.current, i), mode, projetId || undefined, dossier, env?.id);
    router.push(`${base}?c=${encodeURIComponent(id)}`);
  }
  /** Le Chat comme Cosinus produisent un fichier Word à partir d'une réponse (sans agent). */
  async function telechargerWord(m: ChatMessage) {
    setErreur('');
    const discussion = chatId.current;
    try {
      const nom = titreDe(messagesRef.current) || 'Réponse de Six';
      const r = await fetch('/api/document', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contenu: m.content, nom }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? 'Création du document Word impossible.');
      }
      const blob = await r.blob();
      if (chatId.current === discussion) ouvrirFichier(`${nom}.docx`, { blob });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Création du document Word impossible.');
    }
  }

  // Partager la discussion : lien gratuit, en lecture seule, qui suit la discussion en direct.
  const usageDiscussion = messages.reduce<UsageJetons | undefined>((total, message) => {
    if (!message.usage) return total;
    return {
      entree: (total?.entree ?? 0) + message.usage.entree,
      sortie: (total?.sortie ?? 0) + message.usage.sortie,
    };
  }, undefined);
  const modeleActif = messages.findLast((message) => message.role === 'assistant')?.modele;
  const partage = (
    <BoutonPartager
      titre={titreDe(messages)}
      messages={messages}
      discussion={chatId.current}
      onErreur={setErreur}
    />
  );

  // File d'attente montrée au téléphone (texte seul).
  const fileDistante = useMemo(
    () =>
      file.map((m) => ({
        id: m.id,
        texte: m.texte || m.pieces.map((p) => p.nom).join(', '),
      })),
    [file],
  );
  /** Ce que le téléphone demande pour cette discussion (lib/remote-direct.ts, CommandeDistante). */
  function executerCommandeDistante(c: CommandeDistante) {
    if (c.c === 'retirer') return setFile((f) => retirerDeFile(f, c.id));
    if (c.c === 'maintenant') {
      const m = file.find((x) => x.id === c.id);
      if (!m) return;
      setFile((f) => retirerDeFile(f, c.id));
      // Tâche finie entre-temps : le message part comme un nouveau message.
      if (occupe && tacheRef.current) donnerALaTache(tacheRef.current, m.texte, m.pieces);
      else void envoyer(m.texte, undefined, undefined, m.pieces);
      return;
    }
    // Le message n du fil montré au téléphone : retrouvé ici, et vérifié (même début de texte).
    const i = indicesPartages(messagesRef.current, true)[c.i];
    const m = i === undefined ? undefined : messagesRef.current[i];
    if (!m || m.role !== 'user' || m.content.slice(0, 500) !== c.contenu || occupe) return;
    if (c.c === 'relancer') relancer(i);
    else void envoyer(c.texte, undefined, undefined, [], true, { index: i, pieces: m.pieces });
  }

  const remote = useRemote({
    // Cosinus seulement (le Chat suit déjà le compte partout, et se partage avec son bouton « Partager ») ;
    // activable dès l'ouverture, même sans message.
    discussion: remoteId || !sixtouch ? null : chatId.current,
    // Créée sur l'ordinateur : Remote éteint par défaut (la personne l'allume si elle veut). Démarrée depuis le
    // téléphone : il s'active tout seul, pour qu'elle la suive là-bas.
    auto: sixtouch && bureau && !remoteId && depuisTelephone,
    messages,
    titre: titreDe(messages),
    // Les messages du téléphone rejoignent la file comme ceux tapés ici (pendant un enregistrement vocal, ils
    // attendent sur le serveur).
    disponible: !enregistre,
    file: fileDistante,
    recevoir: async (texte, recues) => {
      // Commande du téléphone (relancer, modifier, file d'attente) : exécutée ici, rien n'est envoyé à Six.
      const commande = lireCommandeDistante(texte);
      if (commande) {
        executerCommandeDistante(commande);
        return true;
      }
      // Photos envoyées depuis le téléphone : elles partent à Six avec le message, comme si on les avait jointes ici.
      // Elles arrivent par le stockage privé du compte : on les relit en images pour Six.
      const jointes: Piece[] = await Promise.all(
        (recues ?? []).map(async (p) => {
          const images = (
            await Promise.all(
              (Array.isArray(p.images) ? p.images.slice(0, 8) : []).map(imageEnDataUrl),
            )
          ).filter((i): i is string => Boolean(i));
          const apercu = p.apercu ? await imageEnDataUrl(p.apercu) : null;
          return {
            id: nouvelId(),
            genre: p.genre as Piece['genre'],
            nom: p.nom,
            images,
            ...(apercu ? { apercu } : images[0] ? { apercu: images[0] } : {}),
            ...(p.texte ? { texte: p.texte } : {}),
            ...(p.contexte ? { contexte: p.contexte } : {}),
            ...(p.stockage ? { stockage: p.stockage } : {}),
          };
        }),
      );
      // Photo seule (le téléphone met « Pièce jointe » faute de texte) : elle part sans question inventée.
      void envoyer(
        texte === 'Pièce jointe' && jointes.length ? '' : texte,
        undefined,
        undefined,
        jointes,
      );
      return true;
    },
    travail: occupe,
    // Arrêt demandé depuis le téléphone : la réponse en cours s'arrête et les messages en attente aussi.
    arreter: () => {
      arretVolontaire.current = true;
      setFile([]);
      operation.current?.abort();
    },
  });
  useEffect(() => {
    remoteRef.current = remote;
  });
  // App de bureau, dossier de l'ordinateur : la liste de ses fichiers part vers les téléphones du compte, et les
  // fichiers qu'ils demandent leur sont envoyés (lib/remote-espace.ts).
  const avecFil = messages.length > 0;
  useEffect(() => {
    if (!estBureau() || remoteId || !sixtouch || !avecFil) return;
    let fini = false;
    // Tous les environnements locaux de l'ordinateur (pas seulement celui de la discussion) : le téléphone voit
    // tout l'espace de travail, même depuis une discussion « Sans dossier ».
    const locaux = () => {
      const l = lireEnvironnements()
        .filter((e) => e.type !== 'cloud' && e.dossiers[0])
        .map((e) => ({ nom: e.nom, dossier: e.dossiers[0] }));
      if (dossier && !enCloud && !l.some((e) => e.dossier === dossier))
        l.unshift({ nom: env?.nom || 'Espace de travail', dossier });
      return l;
    };
    const publier = async () => {
      const id = chatId.current;
      if (!id || fini) return;
      const envs = [];
      for (const e of locaux()) {
        try {
          const r = await fetch(avecDossier(e.dossier, {}), { cache: 'no-store' });
          const j = (await r.json()) as {
            fichiers?: { chemin: string; taille: number; maj: number }[];
          };
          if (j.fichiers) envs.push({ ...e, fichiers: j.fichiers });
        } catch {
          /* dossier indisponible : on passe au suivant */
        }
      }
      if (envs.length) await publierEspace(id, { envs, maj: Date.now() });
    };
    // Les fichiers demandés par un téléphone sont envoyés par PresenceBureau (toutes discussions confondues).
    // La ligne du remote est créée quelques instants après le premier message : première publication un peu après.
    const debut = setTimeout(() => void publier(), 4000);
    const liste = setInterval(() => void publier(), 60_000);
    const maj = () => void publier();
    window.addEventListener('six-espace-maj', maj);
    return () => {
      fini = true;
      clearTimeout(debut);
      clearInterval(liste);
      window.removeEventListener('six-espace-maj', maj);
    };
  }, [remoteId, sixtouch, dossier, enCloud, env?.nom, avecFil]);
  const fil = remoteId ? distante.messages : messages;
  /** Le repère « Discussion compactée » se place avant le premier message qui n'est pas dans le résumé. */
  const resumesJusqua = remoteId ? 0 : couverts(fil, resumeDe(chatId.current));
  // En entrant dans une discussion (ou quand son fil arrive), on va au message le plus récent ; on recommence un
  // peu après, le temps que les images et les cartes prennent leur hauteur.
  const entree = `${demandee}|${remoteId}`;
  const filCharge = fil.length > 0;
  useEffect(() => {
    if (!filCharge) return;
    const minuteries = [0, 150, 500, 1200].map((ms) => setTimeout(() => suivreFin(true), ms));
    return () => minuteries.forEach(clearTimeout);
  }, [entree, filCharge, suivreFin]);
  const occupeVue = remoteId ? distante.occupe : occupe;
  const planVue = remoteId ? distante.plan : planEnCours;
  const actionsVue = remoteId ? distante.actions : actionsEnCours;
  const ouvrirDansVSCode = async () => {
    const ouvrir = ouvrirVSCodeBureau();
    if (!ouvrir) return;
    try {
      if ((await ouvrir(dossier)) !== 'indisponible') return;
    } catch {
      /* Le lancement du protocole est indisponible. */
    }
    setErreur('Impossible d’ouvrir le dossier. Vérifiez que Visual Studio Code est installé.');
  };
  // App Electron ou Six pour Windows : les deux savent ouvrir le dossier dans VS Code.
  const vscodeDispo = sixtouch && bureau && !enCloud && !telephone && Boolean(ouvrirVSCodeBureau());
  const vscodeRef = useRef(ouvrirDansVSCode);
  vscodeRef.current = ouvrirDansVSCode;
  // App de bureau : VS Code est dans la barre du haut de la fenêtre (sixBureau version 2).
  useEffect(() => {
    const commande = (e: Event) => {
      if ((e as CustomEvent<{ type?: string }>).detail?.type === 'vscode') void vscodeRef.current();
    };
    window.addEventListener('six-bureau', commande);
    return () => window.removeEventListener('six-bureau', commande);
  }, []);
  useEffect(() => {
    const pont = (window as unknown as { sixBureau?: { signaler?: (e: object) => void } })
      .sixBureau;
    pont?.signaler?.({ vscode: vscodeDispo });
  }, [vscodeDispo]);
  const panneauSession = (
    <PanneauSession
      cosinus={sixtouch && bureau}
      environnement={env?.nom}
      dossier={dossier}
      cloud={enCloud}
      usage={usageDiscussion}
      // Téléphone (Remote) : la discussion de l'ordinateur, avec sa mesure.
      messages={remoteId ? distante.messages : messages}
      modele={
        remoteId ? distante.messages.findLast((m) => m.role === 'assistant')?.modele : modeleActif
      }
      // « Résumer maintenant » : ici, ou à l'ordinateur depuis le téléphone (commande /compacter).
      onResumer={() =>
        remoteId
          ? void distante.envoyer('/compacter')
          : compacterSiBesoin(chatId.current, messagesRef.current, true)
      }
      depot={enCloud ? env?.depot : undefined}
      sorties={[...versions.values()].map((liste) => liste[liste.length - 1])}
      occupe={occupe}
      enFile={file.length}
      remote={remote}
      onOuvrirSortie={(nom) => {
        const liste = versions.get(nom);
        if (liste?.length) ouvrirArtefact({ versions: liste, version: liste.length - 1 });
      }}
    />
  );

  // Nouvelle discussion (bouton du panneau, ou menu de l'icône de l'app de bureau près de l'horloge).
  const nouvelleDiscussion = () => {
    operation.current?.abort();
    chatId.current = nouvelId();
    setMessages([]);
    setSaisie('');
    setErreur('');
    setDernierEchec(undefined);
    setFile([]);
    documentActif.current = '';
    setDocumentAReimporter(false);
    setArtefactOuvert(null);
    setProjetId('');
    // Cosinus : une nouvelle discussion reste dans l'environnement en cours.
    if (sixtouch && env) router.replace(`${base}?e=${encodeURIComponent(env.id)}`);
    else if (
      demandee ||
      projetDemande ||
      dossierDemande ||
      envDemande ||
      modeleSite ||
      themePptx ||
      creerArtefact
    )
      router.replace(base);
    champ.current?.focus();
  };
  const nouvelleRef = useRef(nouvelleDiscussion);
  useEffect(() => {
    nouvelleRef.current = nouvelleDiscussion;
  });
  useEffect(() => {
    const commande = (e: Event) => {
      if ((e as CustomEvent<{ type?: string }>).detail?.type === 'nouvelle') nouvelleRef.current();
    };
    window.addEventListener('six-bureau', commande);
    return () => window.removeEventListener('six-bureau', commande);
  }, []);

  return (
    <main className="screen seven-screen">
      {demandeAccordSql}
      <AppBar
        page={sixtouch ? 'sixtouch' : 'seven-ai'}
        titre={sixtouch ? 'Cosinus' : 'Chat'}
        chatActif={messages.length ? chatId.current : undefined}
        onNouvelle={nouvelleDiscussion}
        outils={
          <div className="seven-outils-ligne">
            {/* Téléphone (12/12) : la jauge du forfait monte ici, en rondelle, à gauche du dossier ; elle quitte la
                  barre de saisie. */}
            {telephone && <JaugeQuota occupe={occupeVue} enHaut />}
            {messages.length > 0 && partage}
            {sixtouch && <BoutonsVolet ouvert={volet} onBasculer={basculerVolet} sansNavigateur />}
          </div>
        }
      />
      {(sixtouch || chatNavigateur || messages.length > 0) && (
        <div className="seven-outils-flottants seven-outils-ligne">
          {messages.length > 0 && <div className="volet-boutons">{partage}</div>}
          <BoutonRemote remote={remote} />
          {panneauSession}
          {sixtouch && bureau && !enCloud && !telephone && ouvrirVSCodeBureau() && (
            <div className="volet-boutons vscode-boite">
              <button
                type="button"
                className="volet-bouton"
                aria-label="Ouvrir le dossier dans VS Code"
                title="Ouvrir dans VS Code"
                onClick={() => void ouvrirDansVSCode()}
              >
                <Image src="/visual-studio-code.svg" alt="" width={19} height={19} unoptimized />
              </button>
            </div>
          )}
          {sixtouch && (
            <BoutonsVolet
              ouvert={volet}
              onBasculer={basculerVolet}
              sansNavigateur={sansNavigateur}
              empile={empile}
            />
          )}
          {/* Chat de l'app de bureau : le navigateur seulement (pas d'espace de travail ni de fichiers). */}
          {chatNavigateur && (
            <BoutonsVolet ouvert={volet} onBasculer={basculerVolet} seulement={['navigateur']} />
          )}
        </div>
      )}
      {(sixtouch || chatNavigateur) && volet && (
        <Volet
          revele={revele}
          contexte={contexteNav(messages.length > 0)}
          onglet={volet}
          onOnglet={setVolet}
          onFermer={fermerVolet}
          messages={messages}
          onExporter={(m) => void exporterMessage(m)}
          onJoindre={(fichiers) => void importerFichiers(fichiers)}
          sansNavigateur={sansNavigateur}
          dossier={vueFichiers}
          dossiers={enCloud ? [] : (env?.dossiers ?? (dossier ? [dossier] : []))}
          espaceDistant={
            remoteId
              ? {
                  nom: 'Espace de travail de l’ordinateur',
                  // Chaque environnement de l'ordinateur devient un dossier de premier niveau.
                  fichiers: distante.espace?.envs
                    ? distante.espace.envs.flatMap((e) =>
                        e.fichiers.map((f) => ({ ...f, chemin: `${e.nom}/${f.chemin}` })),
                      )
                    : null,
                  ouvrir: async (chemin) => {
                    const e = distante.espace?.envs?.find((x) => chemin.startsWith(`${x.nom}/`));
                    if (!e) return false;
                    const stockage = await demanderFichier(
                      remoteId,
                      `${e.dossier}${SEPARATEUR}${chemin.slice(e.nom.length + 1)}`,
                    );
                    if (!stockage) return false;
                    // Affiché dans Six (aperçu centré) ; ouvert à part seulement s'il ne peut pas être lu ici.
                    const nom = chemin.split('/').pop() || 'fichier';
                    const blob = await lirePiece(stockage);
                    if (!blob) return ouvrirPiece(stockage, nom);
                    ouvrirFichier(nom, { blob });
                    return true;
                  },
                }
              : undefined
          }
          empile={empile}
          terminalDabord={terminalDabord}
          onFermerTerminal={() => setEmpile(false)}
          onAnnoter={(description, capture) =>
            // Chaque repère remplace la capture précédente dans la barre (une seule capture, toujours à jour).
            void pieceCapture(description, capture).then((piece) =>
              setPieces((p) => [...p.filter((x) => x.genre !== 'capture'), piece]),
            )
          }
        />
      )}
      {artefactOuvert && (
        <ArtefactPanneau
          versions={artefactOuvert.versions}
          version={artefactOuvert.version}
          fichier={artefactOuvert.fichier}
          onFermer={fermerArtefact}
        />
      )}
      {/* Mode vocal : la discussion laisse la place à une sphère qui réagit à la voix. */}
      {appel && (
        <VoixOrbe
          phase={phaseAppel}
          onTerminer={raccrocher}
          onToucher={() => toucherSphere.current?.()}
        />
      )}
      <div className="seven-fil" ref={filRef} aria-live="polite" hidden={appel}>
        {fil.length === 0 && !occupeVue && (
          <div className="seven-vide">
            <span className="six-vide-logo" aria-hidden="true">
              <Logo label="" />
            </span>
            {sixtouch ? (
              <>
                <h1>{accueil}</h1>
                {viaOrdinateur ? (
                  <ChoixOrdinateur
                    environnement={envOrdinateur}
                    onEnvironnement={setEnvOrdinateur}
                  />
                ) : (
                  <>
                    {choixEnvironnement && (
                      <CarteEnvironnements
                        actuel={env}
                        defaut={espace.defaut}
                        onChoisi={choisirEnvironnement}
                      />
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <h1>{accueil}</h1>
              </>
            )}
          </div>
        )}
        {fil.map((m, i) => {
          const creation = m.role === 'assistant' ? extraireArtefacts(m.content) : null;
          const texte = creation?.texte ?? m.content;
          return (
            <Fragment key={i}>
              {i > 0 && i === resumesJusqua && (
                <div className="seven-compacte" role="separator">
                  <span>
                    Discussion compactée : Six relit un résumé des messages au-dessus, sans les
                    oublier
                  </span>
                </div>
              )}
              <div className={`seven-msg ${m.role}${m.epingle ? ' epingle' : ''}`} data-message={i}>
                {m.epingle && (
                  <span className="seven-epingle" aria-label="Message épinglé">
                    <Icon name="epingle" size={12} stroke={2} /> Épinglé
                  </span>
                )}
                {m.role === 'assistant' && (
                  <span className="six-msg-logo" aria-hidden="true">
                    <Logo label="" small />
                  </span>
                )}
                {m.pieces && <PiecesJointes pieces={m.pieces} petit />}
                {m.plan && m.plan.length > 0 && <PlanTaches taches={m.plan} replie />}
                {m.pages && m.pages.length > 0 && (
                  <PagesOuvertes
                    pages={m.pages}
                    onOuvrir={(url) => {
                      // Le navigateur de l'app s'ouvre sur cette page (volet de droite). Même chose pour la carte
                      // « Ouvrir » d'un lien dans une réponse (CarteLien, événement six-ouvrir-page).
                      const nav = (
                        window as unknown as {
                          sixBureau?: { navigateur?: { ouvrir?: (u: string) => unknown } };
                        }
                      ).sixBureau?.navigateur;
                      if (nav?.ouvrir && navigateurIntegre()) {
                        void nav.ouvrir(url);
                        setVolet('navigateur');
                      } else window.open(url, '_blank', 'noopener');
                    }}
                  />
                )}
                {m.actions && m.actions.length > 0 ? (
                  <ActionsAgent actions={m.actions} />
                ) : (
                  m.etapes &&
                  m.etapes.length > 0 && (
                    <details className="six-etapes">
                      <summary>
                        {m.etapes.length} étape{m.etapes.length > 1 ? 's' : ''} de travail
                      </summary>
                      <ol>
                        {m.etapes.map((e, k) => (
                          <li key={k}>{e}</li>
                        ))}
                      </ol>
                    </details>
                  )
                )}
                {edition?.index === i ? (
                  <form
                    className="seven-edition"
                    onSubmit={(e) => {
                      e.preventDefault();
                      validerEdition();
                    }}
                  >
                    <textarea
                      // eslint-disable-next-line jsx-a11y/no-autofocus -- « Modifier » vient d'être choisi
                      autoFocus
                      value={edition.texte}
                      aria-label="Modifier le message"
                      rows={Math.min(8, Math.max(2, edition.texte.split('\n').length))}
                      onChange={(e) => setEdition({ index: i, texte: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEdition(null);
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          validerEdition();
                        }
                      }}
                    />
                    <div className="seven-edition-boutons">
                      <button type="button" onClick={() => setEdition(null)}>
                        Annuler
                      </button>
                      <button type="submit" disabled={!edition.texte.trim() || occupeVue}>
                        Envoyer
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="seven-bulle">
                    {i === animee && m.role === 'assistant' ? (
                      <TexteProgressif texte={lierCitations(texte, m.sources)} onPas={suivreFin} />
                    ) : m.role === 'assistant' ? (
                      <TexteMis texte={lierCitations(texte, m.sources)} />
                    ) : (
                      texte
                    )}
                  </div>
                )}
                {creation && creation.artefacts.length > 0 && (
                  <Artefacts
                    fichiers={creation.artefacts}
                    versions={versions}
                    ouvert={artefactOuvert}
                    onOuvrir={ouvrirArtefact}
                  />
                )}
                {edition?.index !== i && remoteId && i < distante.nbRecus && (
                  // Téléphone (13/12) : les mêmes gestes que sur l'ordinateur, qui relance ou modifie lui-même.
                  <ActionsMessage
                    message={m}
                    occupe={occupeVue}
                    onCopier={() => copierTexte(m.content).catch(() => {})}
                    onRelancer={
                      m.role === 'user'
                        ? () => relancerDistant(i)
                        : fil[i - 1]?.role === 'user'
                          ? () => relancerDistant(i - 1)
                          : undefined
                    }
                    onModifier={() => setEdition({ index: i, texte: m.content })}
                  />
                )}
                {edition?.index !== i && !remoteId && (
                  <ActionsMessage
                    message={m}
                    occupe={occupe}
                    onCopier={() => copierTexte(m.content).catch(() => {})}
                    onRelancer={
                      m.role === 'user'
                        ? () => relancer(i)
                        : messages[i - 1]?.role === 'user'
                          ? () => relancer(i - 1)
                          : undefined
                    }
                    onModifier={() => setEdition({ index: i, texte: m.content })}
                    onBifurquer={() => bifurquer(i)}
                    onVersion={(sens) => pousser(changerVersion(messagesRef.current, i, sens))}
                    onEpingler={() =>
                      pousser(
                        messagesRef.current.map((x, j) =>
                          j === i ? { ...x, epingle: !x.epingle } : x,
                        ),
                      )
                    }
                  />
                )}
                {m.role === 'assistant' && m.document && !m.fichiers?.length && (
                  <div className="six-fichiers-crees cartes">
                    <CarteFichier
                      chemin={`${(titreDe([m]) || 'Rapport').slice(0, 60)}.${m.document}`}
                      onApercu={() =>
                        void (m.document === 'pdf' ? exporterMessage(m) : telechargerWord(m))
                      }
                      onTelecharger={() =>
                        void (m.document === 'pdf' ? exporterMessage(m) : telechargerWord(m))
                      }
                    />
                  </div>
                )}
                {m.fichiers && m.fichiers.length > 0 && (
                  <div className="six-fichiers-crees cartes">
                    {m.fichiers.map((f) => (
                      <CarteFichier
                        key={f}
                        chemin={f}
                        url={avecDossier(m.cloudFichiers ? `cloud:${m.cloudFichiers}` : dossier, {
                          f,
                        })}
                        onApercu={() => ouvrirFichierCree(f, m.cloudFichiers)}
                        onVoirDansEnvironnement={
                          sixtouch ? () => voirDansEnvironnement(f) : undefined
                        }
                      />
                    ))}
                  </div>
                )}
                {/* Téléphone (Remote) : les fichiers créés sur l'ordinateur se téléchargent ici. */}
                {!m.fichiers?.length && m.fichiersDistants && m.fichiersDistants.length > 0 && (
                  <div className="six-fichiers-crees">
                    {m.fichiersDistants.map((f) => (
                      <button
                        key={f.stockage}
                        type="button"
                        className="six-fichier-cree six-fichier-telecharger"
                        title={`Télécharger ${f.nom}`}
                        onClick={() =>
                          void lienTelechargement(f).then((lien) => {
                            if (lien) window.location.href = lien;
                            else setErreur('Fichier indisponible pour le moment.');
                          })
                        }
                      >
                        <Icon name="down" size={14} stroke={2} />
                        <span>{f.nom}</span>
                      </button>
                    ))}
                  </div>
                )}
                {m.role === 'assistant' && m.lieux && m.lieux.length > 0 && (
                  <CarteLieux lieux={m.lieux} />
                )}
                {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
                  <SourcesWeb sources={m.sources} />
                )}
              </div>
            </Fragment>
          );
        })}
        {etatCompactage && (
          <p className={`seven-compactage ${etatCompactage}`} role="status">
            {etatCompactage === 'en-cours'
              ? 'Compactage de la discussion…'
              : etatCompactage === 'fait'
                ? 'Discussion compactée : Six garde l’essentiel et libère de la place.'
                : etatCompactage === 'rien'
                  ? 'Rien à compacter pour l’instant : la discussion est encore courte.'
                  : 'Le compactage n’a pas abouti. Réessayez dans un instant.'}
          </p>
        )}

        {enAttente && (
          <div className="seven-msg user">
            <PiecesJointes pieces={attentePieces} petit />
            <div className="seven-bulle">{enAttente}</div>
          </div>
        )}
        {/* Envoyés pendant le travail : Six les a reçus et les prend en compte sans s'arrêter. */}
        {ajouts.map((a, i) => (
          <div key={`ajout-${i}`} className="seven-msg user">
            {a.pieces.length > 0 && <PiecesJointes pieces={a.pieces.map(versAffichage)} petit />}
            {a.texte && <div className="seven-bulle">{a.texte}</div>}
          </div>
        ))}
        {occupeVue && (
          <div className="seven-msg assistant">
            <span className="six-msg-logo" aria-hidden="true">
              <Logo label="" small />
            </span>
            {planVue.length > 0 && <PlanTaches taches={planVue} enCours />}
            {actionsVue.length > 0 && <ActionsAgent actions={actionsVue} enCours />}
            <div className="six-attente" role="status">
              <span className="six-attente-texte">
                {sixtouch
                  ? (etapesEnCours.at(-1) ?? 'Six réfléchit à la tâche…')
                  : 'Six prépare sa réponse…'}
              </span>
              {/* Mini vague : trois voiles qui ondulent en décalé, fondus aux deux bouts (comme la vague du fond). */}
              <svg className="six-attente-vague" viewBox="0 0 120 18" aria-hidden="true">
                <defs>
                  <linearGradient id="six-vague-fondu" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0" stopColor="currentColor" stopOpacity="0" />
                    <stop offset="0.25" stopColor="currentColor" stopOpacity="1" />
                    <stop offset="0.75" stopColor="currentColor" stopOpacity="1" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <g stroke="url(#six-vague-fondu)">
                  <path
                    className="v1"
                    d="M-40 9 C -30 2, -20 2, -10 9 S 10 16, 20 9 S 40 2, 50 9 S 70 16, 80 9 S 100 2, 110 9 S 130 16, 140 9 S 160 2, 170 9"
                  />
                  <path
                    className="v2"
                    d="M-40 9 C -30 4, -20 4, -10 9 S 10 14, 20 9 S 40 4, 50 9 S 70 14, 80 9 S 100 4, 110 9 S 130 14, 140 9 S 160 4, 170 9"
                  />
                  <path
                    className="v3"
                    d="M-40 9 C -30 6, -20 6, -10 9 S 10 12, 20 9 S 40 6, 50 9 S 70 12, 80 9 S 100 6, 110 9 S 130 12, 140 9 S 160 6, 170 9"
                  />
                </g>
              </svg>
            </div>
          </div>
        )}
        {/* App de bureau : les demandes d'accord de Six s'affichent ici, comme un message (AccordBureau). */}
        <div id="accord-discussion" className="accord-discussion" />
        {remoteIndisponible && erreur !== INDISPONIBLE && (
          <p role="status" className="seven-erreur">
            {INDISPONIBLE}
          </p>
        )}
        {erreur && (
          <p role="alert" className="seven-erreur">
            {erreur}
          </p>
        )}
        {/* Fin de session ou de semaine (ou Six arrêté juste avant) : crédits ou forfait supérieur, toujours proposés. */}
        {!occupe &&
          (parleDeLimite(erreur) ||
            (messages.at(-1)?.role === 'assistant' && parleDeLimite(messages.at(-1)?.content))) && (
            <CarteLimite />
          )}
        {dernierEchec && !occupe && (
          <button
            type="button"
            className="six-reessayer"
            onClick={() =>
              void envoyer(
                dernierEchec.texte,
                dernierEchec.affichage,
                dernierEchec.document,
                dernierEchec.jointes,
                Boolean(dernierEchec.reprise),
                dernierEchec.reprise,
              )
            }
          >
            Réessayer le dernier envoi
          </button>
        )}
        {documentAReimporter && (
          <p role="status">
            Réimporte le document pour reprendre les questions sur son contenu. Son texte est
            conservé uniquement pendant cette visite.
          </p>
        )}
        {!memOn && (
          <p className="seven-note-demo">
            Mémoire désactivée : Six oublie la discussion à chaque visite. Active-la dans Réglages →
            Mémoire pour garder vos conversations.
          </p>
        )}
      </div>

      {/* Barre flottante (volet large) : voir la conversation au-dessus, ou réduire en bulle. */}
      <div className="chat-flottant-outils">
        <button type="button" aria-expanded={chatOuvert} onClick={() => setChatOuvert((o) => !o)}>
          <Icon name={chatOuvert ? 'down' : 'up'} size={14} stroke={2} />
          {chatOuvert ? 'Masquer la conversation' : 'Voir la conversation'}
        </button>
        <button
          type="button"
          aria-label="Réduire la discussion"
          title="Réduire"
          onClick={() => setChatReduit(true)}
        >
          <Icon name="reduire" size={14} stroke={2} />
        </button>
      </div>
      <button
        type="button"
        className="chat-bulle"
        aria-label="Afficher la discussion"
        title="Afficher la discussion"
        onClick={() => setChatReduit(false)}
      >
        <Icon name="chat" size={20} stroke={1.8} />
      </button>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dépôt d'un fichier en option ; le bouton « + » reste accessible au clavier */}
      <form
        className={`seven-composer${depot ? ' depot' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (appelActif.current) return;
          // Dictée en cours de correction : l'envoi attend la fin (2 secondes au plus), puis part tout seul.
          if (correctionRef.current) {
            envoiApresCorrection.current = true;
            return;
          }
          void envoyer(saisie);
        }}
        // Glisser-déposer un document sur la barre : il rejoint les pièces jointes, même pendant la réponse.
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDepot(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDepot(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDepot(false);
          void importerFichiers(e.dataTransfer.files);
        }}
      >
        {projetId && (
          <p className="seven-projet">
            Contexte du projet actif · <a href="/projets">Mes projets</a>
          </p>
        )}
        {remoteId && distante.file.length > 0 && (
          // Téléphone (13/12) : la file d'attente de l'ordinateur, avec les mêmes gestes qu'ici.
          <ul className="seven-file" aria-label="Messages en attente">
            {distante.file.map((m) => (
              <li key={m.id} className="seven-msg user seven-file-msg">
                <div className="seven-bulle">{m.texte}</div>
                <div className="actions-message user seven-file-gestes">
                  <button
                    type="button"
                    aria-label="Modifier ce message : il revient dans la barre de saisie"
                    title="Modifier"
                    onClick={() => {
                      void distante.commander({ c: 'retirer', id: m.id }).then((ok) => {
                        if (!ok) return setErreur('Demande non envoyée à l’ordinateur. Réessayez.');
                        setSaisie((s) => (s.trim() ? `${s.trimEnd()} ${m.texte}` : m.texte));
                        champ.current?.focus();
                      });
                    }}
                  >
                    <Icon name="pencil" size={15} stroke={1.8} />
                  </button>
                  <button
                    type="button"
                    aria-label="Retirer ce message de la file"
                    title="Retirer"
                    onClick={() =>
                      void distante
                        .commander({ c: 'retirer', id: m.id })
                        .then(
                          (ok) =>
                            !ok && setErreur('Demande non envoyée à l’ordinateur. Réessayez.'),
                        )
                    }
                  >
                    <Icon name="x" size={15} stroke={1.8} />
                  </button>
                  {occupeVue && (
                    <button
                      type="button"
                      className="seven-file-maintenant"
                      aria-label="Envoyer maintenant : Six reçoit ce message sans arrêter son travail"
                      title="Envoyer maintenant (Six le prend en compte sans s’arrêter)"
                      onClick={() =>
                        void distante
                          .commander({ c: 'maintenant', id: m.id })
                          .then(
                            (ok) =>
                              !ok && setErreur('Demande non envoyée à l’ordinateur. Réessayez.'),
                          )
                      }
                    >
                      Envoyer maintenant
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {file.length > 0 && (
          <ul className="seven-file" aria-label="Messages en attente">
            {/* Message en attente : affiché comme un message envoyé, ses gestes dessous (12/12). */}
            {file.map((m) => (
              <li key={m.id} className="seven-msg user seven-file-msg">
                <div className="seven-bulle">
                  {m.texte || m.pieces.map((p) => p.nom).join(', ')}
                  {m.texte && m.pieces.length > 0 && (
                    <span className="seven-file-pieces">
                      {' '}
                      · {m.pieces.length} pièce{m.pieces.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <div className="actions-message user seven-file-gestes">
                  <button
                    type="button"
                    aria-label="Modifier ce message : il revient dans la barre de saisie"
                    title="Modifier"
                    onClick={() => {
                      setFile((f) => retirerDeFile(f, m.id));
                      setSaisie((s) => rendreALaSaisie([m], s, []).texte);
                      setPieces((p) => rendreALaSaisie([m], '', p).pieces);
                      champ.current?.focus();
                    }}
                  >
                    <Icon name="pencil" size={15} stroke={1.8} />
                  </button>
                  <button
                    type="button"
                    aria-label="Retirer ce message de la file"
                    title="Retirer"
                    onClick={() => setFile((f) => retirerDeFile(f, m.id))}
                  >
                    <Icon name="x" size={15} stroke={1.8} />
                  </button>
                  {occupe && tacheRef.current && m.pieces.every((p) => p.genre !== 'document') && (
                    <button
                      type="button"
                      className="seven-file-maintenant"
                      aria-label="Envoyer maintenant : Six reçoit ce message sans arrêter son travail"
                      title="Envoyer maintenant (Six le prend en compte sans s’arrêter)"
                      onClick={() => {
                        // Jamais d'arrêt : Six reçoit le message entre deux étapes (complète, corrige ou ajoute une
                        // étape) ; si la réponse se termine déjà, il revient dans la file et part juste après.
                        if (!tacheRef.current) return;
                        setFile((f) => retirerDeFile(f, m.id));
                        donnerALaTache(tacheRef.current, m.texte, m.pieces);
                      }}
                    >
                      Envoyer maintenant
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {/* Outils du navigateur (repères) : petite barre posée sur la barre de saisie, placée ici par le volet. */}
        <div id="six-outils-volet" className="seven-outils-volet" />
        <div className="seven-capsule carte">
          {commandesSlash && (
            <MenuSlash
              commandes={commandesSlash}
              actif={Math.min(slashActif, Math.max(0, commandesSlash.length - 1))}
              onChoisir={choisirCommande}
              onSurvol={setSlashActif}
            />
          )}
          <button
            type="button"
            className="seven-doc"
            aria-label="Joindre des fichiers (images, vidéos, PDF, Word, texte)"
            title="Joindre des fichiers"
            disabled={enregistre}
            onClick={() => docInput.current?.click()}
          >
            <Icon name="plus" size={22} stroke={1.75} />
          </button>
          <input
            ref={docInput}
            type="file"
            accept={undefined}
            multiple
            className="seven-doc-input"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => void importerFichiers(e.target.files)}
          />
          <PiecesJointes
            pieces={pieces}
            enLecture={lectures}
            onRetirer={(i) => setPieces((p) => p.filter((_, j) => j !== i))}
          />
          <textarea
            ref={champ}
            rows={1}
            value={saisie}
            onChange={(e) => {
              // Barre vidée à la main : ce qui sera écrit ensuite est tapé au clavier.
              if (!e.target.value.trim()) sourceSaisie.current = null;
              setSaisie(e.target.value);
              setSlashActif(0);
              setSlashFerme(false);
            }}
            onKeyDown={(e) => {
              // Menu des commandes « / » : flèches, Entrée ou Tab pour choisir, Échap pour fermer.
              if (commandesSlash && !e.nativeEvent.isComposing) {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setSlashFerme(true);
                  return;
                }
                const n = commandesSlash.length;
                if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  e.preventDefault();
                  setSlashActif((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
                  return;
                }
                if (n && ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab')) {
                  e.preventDefault();
                  const c = commandesSlash[Math.min(slashActif, n - 1)];
                  if (c) choisirCommande(c);
                  return;
                }
              }
              // Entrée envoie, Maj+Entrée passe à la ligne.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            disabled={appel}
            placeholder={
              enregistre
                ? 'Je vous écoute… (micro : écrire ici, flèche : envoyer)'
                : 'Demander à Six, ou « / » pour les commandes'
            }
            aria-label="Demander à Six"
            aria-busy={correctionDictee || undefined}
            data-correction={correctionDictee ? '' : undefined}
            title={correctionDictee ? 'Six remet la dictée au propre…' : undefined}
            enterKeyHint="send"
            onPaste={(e) => {
              // Coller une capture, un fichier ou un long texte : il rejoint les pièces jointes (lib/collage).
              const collees = piecesDuCollage(
                Array.from(e.clipboardData.files),
                e.clipboardData.getData('text'),
              );
              if (!collees) return;
              e.preventDefault();
              void importerFichiers(collees);
            }}
          />
          <ChoixModele
            skill={skill}
            onSkill={setSkill}
            avecSkills={sixtouch}
            desactive={enregistre || appel}
            fournisseur={fournisseur}
            fournisseurs={fournisseurs}
            onFournisseur={setFournisseur}
          />
          {sixtouch && <ChoixConduite desactive={enregistre || appel} />}
          <span className="seven-carte-espace" aria-hidden="true" />
          <JaugeQuota occupe={occupeVue} />
          {/* Pendant la réponse : « Arrêter », et l'envoi reste possible (le message attend son tour). Sinon, micro
              tant que le champ est vide ; dès qu'on écrit, il laisse la place au bouton d'envoi. */}
          {occupeVue && !enregistre && (
            <button
              type="button"
              className="seven-arreter"
              aria-label="Arrêter la réponse"
              title="Arrêter"
              onClick={() => {
                if (remoteId) return void distante.arreter();
                arretVolontaire.current = true;
                operation.current?.abort();
              }}
            >
              <span className="seven-arreter-carre" aria-hidden="true" />
            </button>
          )}
          {(saisie.trim() || pieces.length) && !enregistre ? (
            <>
              {/* Du texte est déjà écrit : on peut encore dicter, la suite s'ajoute (comme avant l'envoi). */}
              <button
                type="button"
                className={`seven-mic${micOccupe && !finitionVocal_ ? ' rec' : ''}${finitionVocal_ ? ' finition' : ''}`}
                aria-pressed={micOccupe && !finitionVocal_}
                aria-busy={finitionVocal_ || undefined}
                aria-label={micOccupe ? 'Terminer la dictée' : 'Dicter la suite'}
                title={micOccupe ? 'Terminer la dictée' : 'Dicter : le texte s’ajoute à la suite'}
                disabled={appel}
                onClick={() => void basculerMicro()}
              >
                <Icon name="mic" size={20} stroke={1.9} />
              </button>
              <button
                type="submit"
                className="seven-envoyer"
                disabled={lectures > 0}
                aria-label={occupe ? 'Envoyer après la réponse en cours' : 'Envoyer'}
                title={occupe ? 'Envoyer après la réponse en cours' : 'Envoyer'}
              >
                <Icon name="up" size={18} stroke={2} />
              </button>
            </>
          ) : occupeVue && !enregistre ? null : (
            <>
              {!enregistre && (
                <button
                  type="button"
                  className={`seven-vocal${appel ? ' actif' : ''}`}
                  aria-label={appel ? 'Terminer la conversation vocale' : 'Parler avec Six'}
                  title={appel ? 'Terminer la conversation vocale' : 'Parler avec Six (mode vocal)'}
                  disabled={micOccupe && !appel}
                  onClick={() => void lancerAppel()}
                >
                  <Icon name={appel ? 'x' : 'vocal'} size={20} stroke={1.9} />
                </button>
              )}
              <button
                type="button"
                className={`seven-mic${enregistre || (micOccupe && !finitionVocal_) ? ' rec' : ''}${finitionVocal_ ? ' finition' : ''}`}
                aria-pressed={enregistre || (micOccupe && !finitionVocal_)}
                aria-busy={finitionVocal_ || undefined}
                aria-label={
                  enregistre || micOccupe
                    ? 'Arrêter et écrire le texte dans la barre'
                    : 'Dicter un message'
                }
                title={
                  enregistre || micOccupe ? 'Arrêter : le texte s’écrit dans la barre' : 'Dicter'
                }
                onClick={() => void basculerMicro()}
              >
                <Icon name="mic" size={20} stroke={1.9} />
              </button>
              {enregistre && (
                <button
                  type="button"
                  className="seven-envoyer"
                  aria-label="Envoyer le message vocal"
                  title="Envoyer"
                  onClick={envoyerAudioVocal}
                >
                  <Icon name="up" size={18} stroke={2} />
                </button>
              )}
            </>
          )}
        </div>
        <div className="seven-sous-barre">
          <select
            className="six-modele-site"
            aria-label="Modèles de sites web"
            disabled={occupe || enregistre || appel}
            value=""
            onChange={(e) => {
              const style = STYLES_SITE.find((s) => s.id === e.target.value);
              if (!style) return;
              setSaisie((avant) => {
                const projet = avant.replace(
                  /^Crée un site web avec le style « [^»]+ » \([a-z-]+\)\.\n\nProjet : /,
                  '',
                );
                return brouillonSite(style, projet);
              });
              champ.current?.focus();
            }}
          >
            <option value="">Modèles de sites</option>
            <optgroup label="Figma Community">
              {STYLES_SITE.filter((s) => s.source).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom} · {s.source?.auteur}
                </option>
              ))}
            </optgroup>
            <optgroup label="Six">
              {STYLES_SITE.filter((s) => !s.source).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        <p className="seven-mention">
          Six peut se tromper : vérifiez les informations importantes.
        </p>
      </form>
    </main>
  );
}
