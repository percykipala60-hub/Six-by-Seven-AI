/**
 * Préférences personnelles gardées sur l'appareil (Réglages → Votre Six, Notifications, Confidentialité).
 * - Instructions : ce que Six doit savoir de vous ; envoyées avec chaque message du Chat et de Cosinus.
 * - Notifications : prévenir à la fin d'une réponse quand l'app est en arrière-plan.
 * - Export : un fichier avec tout ce que Six garde sur cet appareil (mémoire, style, préférences).
 */
import { lireMemoire } from './memoire';
import { loadStyle } from './style';
import { estBureau } from './plateforme';
import {
  demanderNotificationsNatives,
  notificationsNatives,
  notifierNatif,
} from './notifications-natives';

export const INSTRUCTIONS_MAX = 1500;
const CLE_INSTRUCTIONS = 'six-instructions';
const CLE_NOTIFS = 'six-notifications';

export type PrefsNotifications = {
  /** Fin d'une réponse de Six pendant que l'app est en arrière-plan. */
  finReponse: boolean;
};

// 03/12 : les notifications sont un réglage général (autorisé une fois pour toute l'app), actif par défaut.
const NOTIFS_DEFAUT: PrefsNotifications = { finReponse: true };

function lire(cle: string): string | null {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
}
function ecrire(cle: string, valeur: string | null) {
  try {
    if (valeur === null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, valeur);
  } catch {
    /* stockage indisponible : réglage perdu à la fermeture */
  }
}

export function lireInstructions(): string {
  return (lire(CLE_INSTRUCTIONS) ?? '').slice(0, INSTRUCTIONS_MAX);
}
export function ecrireInstructions(texte: string): void {
  const t = texte.trim().slice(0, INSTRUCTIONS_MAX);
  ecrire(CLE_INSTRUCTIONS, t || null);
}

export function lirePrefsNotifications(): PrefsNotifications {
  try {
    const o = JSON.parse(lire(CLE_NOTIFS) ?? '{}') as Partial<PrefsNotifications>;
    return {
      finReponse: typeof o.finReponse === 'boolean' ? o.finReponse : NOTIFS_DEFAUT.finReponse,
    };
  } catch {
    return { ...NOTIFS_DEFAUT };
  }
}
export function ecrirePrefsNotifications(p: PrefsNotifications): void {
  ecrire(CLE_NOTIFS, JSON.stringify(p));
}

/** Autorisation des notifications du navigateur ou de l'app (demandée seulement après un choix de la personne). */
export async function autoriserNotifications(): Promise<boolean> {
  if (notificationsNatives()) return demanderNotificationsNatives();
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/**
 * Contenu d'une notification de fin : le titre de la discussion, puis le début de la réponse (sa première
 * phrase). Sobre, comme une notification de messagerie : pas de « Six a fini son travail ».
 */
export function contenuNotificationFin(
  titre: string | undefined,
  reponse: string,
): { titre: string; texte: string } {
  const plat = reponse
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6} .*$/gm, ' ')
    .replace(/[#*_`>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const phrase = plat.match(/^.{20,}?[.!?…](?=\s|$)/)?.[0] ?? plat;
  const texte = phrase.length > 110 ? `${phrase.slice(0, 109).trimEnd()}…` : phrase;
  return {
    titre: titre?.trim() || 'Six',
    texte: texte || 'Réponse prête.',
  };
}

/** Clic sur une notification : Six revient devant (app de bureau comprise) et ouvre la discussion concernée. */
export function ouvrirDepuisNotification(chemin?: string): void {
  try {
    window.focus();
  } catch {
    /* fenêtre déjà devant */
  }
  const bureau = (
    window as unknown as { sixBureau?: { connexion?: { premierPlan?: () => Promise<unknown> } } }
  ).sixBureau;
  void bureau?.connexion?.premierPlan?.().catch(() => {});
  if (chemin)
    window.dispatchEvent(new CustomEvent('six-bureau', { detail: { type: 'aller', chemin } }));
}

/**
 * Affiche une notification : celle du téléphone dans l'app native (Android, iPhone), sinon celle du navigateur ou de
 * l'ordinateur. Ne fait rien si elle n'est pas autorisée. « chemin » : la page ouverte au clic (ex. /chat?c=…).
 */
export async function envoyerNotification(
  titre: string,
  texte: string,
  tag?: string,
  chemin?: string,
): Promise<boolean> {
  if (notificationsNatives()) return notifierNatif(titre, texte);
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const n = new Notification(titre, {
      body: texte,
      icon: '/icon-192.png',
      ...(tag ? { tag } : {}),
    });
    n.onclick = () => {
      n.close();
      ouvrirDepuisNotification(chemin);
    };
    return true;
  } catch {
    return false;
  }
}

/** Prévient que Six a répondu, seulement si l'app est en arrière-plan et que la personne l'a demandé. */
export function notifierFinReponse(
  reponse: string,
  titre?: string,
  tag?: string,
  chemin?: string,
): void {
  if (typeof document === 'undefined') return;
  // Une autre application peut recouvrir la fenêtre de Six sans masquer son document WebView.
  if (!document.hidden && !(estBureau() && !document.hasFocus())) return;
  if (!lirePrefsNotifications().finReponse) return;
  const contenu = contenuNotificationFin(titre, reponse);
  void envoyerNotification(contenu.titre, contenu.texte, tag, chemin);
}

export function exporterDonneesLocales(): { nom: string; contenu: string } {
  const m = lireMemoire();
  const style = loadStyle();
  const date = new Date().toISOString().slice(0, 10);
  const ligne = (t: number) => new Date(t).toLocaleDateString('fr-FR');
  const parties = [
    `# Mes données Six (${date})`,
    'Ce fichier contient ce que Six garde sur cet appareil. Aucune conversation n’y figure.',
    '## Ce que Six doit savoir de vous',
    lireInstructions() || '_Rien d’écrit._',
    '## Style d’écriture',
    style
      ? [
          `- Registre : ${style.decontracte} / 100 (formel → décontracté)`,
          `- Longueur : ${style.detaille} / 100 (bref → détaillé)`,
          `- Emojis : ${style.emojis ? 'oui' : 'non'}`,
          `- Expressions : ${style.expressions.length ? style.expressions.map((e) => `« ${e} »`).join(', ') : 'aucune'}`,
        ].join('\n')
      : '_Réglages de départ._',
    '## Contacts',
    m.contacts.length
      ? m.contacts.map((c) => `- **${c.nom}** (${ligne(c.vu)}) : ${c.note}`).join('\n')
      : '_Aucune note._',
    '## À suivre',
    m.suivis.length
      ? m.suivis.map((s) => `- ${ligne(s.quand)} — ${s.qui} : ${s.quoi}`).join('\n')
      : '_Rien à suivre._',
    '## Habitudes',
    `${m.choix.length} réponse(s) choisie(s) retenue(s) (nombre de mots, emoji, tu ou vous ; jamais le texte).`,
  ];
  return { nom: `six-mes-donnees-${date}.md`, contenu: `${parties.join('\n\n')}\n` };
}

/** Télécharge un fichier texte créé dans la page. */
export function telechargerTexte(nom: string, contenu: string): void {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
