import { createHmac, timingSafeEqual } from 'node:crypto';
import { PRODUIT } from '@/lib/marque';
import { LIEN_CONDITIONS, LIEN_CONFIDENTIALITE, SITE } from '@/lib/liens';
import { nomPropre } from '@/lib/nom-appareil';

/**
 * E-mails de connexion de Six, envoyés par l'app elle-même (« Send Email Hook » de Supabase) :
 * Supabase nous transmet chaque demande signée, on vérifie la signature, on applique la limite
 * par personne, puis on envoie par Resend depuis noreply@sixbysevenai.com.
 */

export type ActionEmail =
  | 'signup'
  | 'magiclink'
  | 'recovery'
  | 'reauthentication'
  | 'invite'
  | 'email_change'
  | 'email'
  | 'password_changed_notification';

export type DemandeEmail = {
  user: { id: string; email: string };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: ActionEmail;
    site_url: string;
  };
};

/* ---------- Limite par personne ---------- */

/** Au plus 5 e-mails par heure et 10 par jour pour une même adresse (en plus d'1 par minute côté Supabase). */
export const LIMITE_HEURE = 5;
export const LIMITE_JOUR = 10;
const HEURE = 3_600_000;
const JOUR = 24 * HEURE;
const envois = new Map<string, number[]>();

/** Vrai si cette adresse a déjà reçu trop d'e-mails ; sinon compte celui-ci. */
export function limiteAtteinte(email: string, maintenant = Date.now()): boolean {
  const cle = email.trim().toLowerCase();
  const recents = (envois.get(cle) ?? []).filter((t) => maintenant - t < JOUR);
  const derniereHeure = recents.filter((t) => maintenant - t < HEURE).length;
  if (derniereHeure >= LIMITE_HEURE || recents.length >= LIMITE_JOUR) {
    envois.set(cle, recents);
    return true;
  }
  recents.push(maintenant);
  envois.set(cle, recents);
  // Ménage : la table ne grossit pas indéfiniment.
  if (envois.size > 10_000) {
    for (const [k, v] of envois) if (!v.some((t) => maintenant - t < JOUR)) envois.delete(k);
  }
  return false;
}

/** Pour les tests. */
export function oublierEnvois(): void {
  envois.clear();
}

/* ---------- Signature Supabase (Standard Webhooks) ---------- */

/**
 * Vérifie l'en-tête webhook-signature : HMAC-SHA256 de « id.horodatage.corps » avec le secret
 * du hook (« v1,whsec_<base64> »). Refuse aussi les demandes de plus de 5 minutes.
 */
export function signatureValide(
  corps: string,
  entetes: { id: string | null; horodatage: string | null; signature: string | null },
  secret: string,
  maintenant = Date.now(),
): boolean {
  const { id, horodatage, signature } = entetes;
  if (!id || !horodatage || !signature || !secret) return false;
  const t = Number(horodatage);
  if (!Number.isFinite(t) || Math.abs(maintenant / 1000 - t) > 300) return false;
  const brut = secret.replace(/^v1,/, '').replace(/^whsec_/, '');
  const cle = Buffer.from(brut, 'base64');
  const attendu = createHmac('sha256', cle).update(`${id}.${horodatage}.${corps}`).digest();
  return signature.split(' ').some((morceau) => {
    const [version, valeur] = morceau.split(',');
    if (version !== 'v1' || !valeur) return false;
    const recu = Buffer.from(valeur, 'base64');
    return recu.length === attendu.length && timingSafeEqual(recu, attendu);
  });
}

/* ---------- Contenu des e-mails ---------- */

/*
 * Ton : vouvoiement, phrases courtes et claires, une seule action par e-mail. Les e-mails de code ne contiennent
 * aucun lien (on n'apprend pas aux gens à cliquer sur des liens reçus) ; seul l'e-mail de réinitialisation en a un.
 */

/** Logo de l'app, en PNG hébergé sur le site (beaucoup de boîtes mail n'affichent pas le SVG). */
const LOGO = 'https://app.sixbysevenai.com/icon-192.png';

const POLICE = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const p = (texte: string) =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#1f2328">${texte}</p>`;

/**
 * Mise en page sobre, inspirée des e-mails de GitHub (12/12) : fond blanc, logo centré, titre, un cadre fin gris clair
 * qui contient le message et la signature de l'équipe, puis un pied de page gris discret hors du cadre.
 */
function page(titre: string, contenu: string, securite: string): string {
  return (
    `<div style="background:#ffffff;padding:32px 12px;font-family:${POLICE};color:#1f2328">` +
    `<div style="max-width:544px;margin:0 auto">` +
    `<div style="text-align:center;margin:0 0 24px"><img src="${LOGO}" width="40" height="40" alt="${PRODUIT}" ` +
    `style="display:inline-block;width:40px;height:40px;border:0;border-radius:10px"></div>` +
    `<h1 style="margin:0 0 20px;font-size:24px;font-weight:400;line-height:1.3;text-align:center;color:#1f2328">${titre}</h1>` +
    `<div style="border:1px solid #d1d9e0;border-radius:6px;padding:24px">` +
    p('Bonjour,') +
    contenu +
    `<p style="margin:16px 0 0;font-size:16px;line-height:1.5;color:#1f2328">Merci,<br>L’équipe ${PRODUIT}</p>` +
    `</div>` +
    `<p style="margin:24px 0 0;font-size:12px;line-height:1.6;color:#59636e;text-align:center">${securite}</p>` +
    `<p style="margin:16px 0 0;font-size:12px;line-height:1.6;text-align:center">` +
    lienPied(APP, `Ouvrir ${PRODUIT}`) +
    ` <span style="color:#d1d9e0">·</span> ` +
    lienPied(SITE, 'Aide') +
    ` <span style="color:#d1d9e0">·</span> ` +
    lienPied(LIEN_CONFIDENTIALITE, 'Confidentialité') +
    ` <span style="color:#d1d9e0">·</span> ` +
    lienPied(LIEN_CONDITIONS, 'Conditions') +
    `</p>` +
    `<p style="margin:12px 0 0;font-size:12px;line-height:1.6;color:#818b98;text-align:center">` +
    `Cet e-mail a été envoyé automatiquement par ${PRODUIT}. Merci de ne pas y répondre.</p>` +
    `</div></div>`
  );
}

/** Adresse de l'app (les liens du pied et des avis y mènent). */
const APP = (process.env.SITE_APP_URL || 'https://app.sixbysevenai.com').replace(/\/$/, '');

const lienPied = (href: string, texte: string) =>
  `<a href="${echapper(href)}" style="color:#0969da;text-decoration:none">${texte}</a>`;

/** Conseils en texte simple, sans encadré (12/12 : la personne n'aime pas les cadres) : un intertitre et une liste. */
const conseils = (titre: string, lignes: string[]) =>
  `<p style="margin:8px 0 4px;font-size:15px;font-weight:600;color:#1f2328">${titre}</p>` +
  `<ul style="margin:0 0 16px;padding:0 0 0 20px;font-size:15px;line-height:1.6;color:#1f2328">` +
  lignes.map((l) => `<li>${l}</li>`).join('') +
  `</ul>`;

/** Bouton principal, sobre (vert, coins à 6 px, comme GitHub). */
const bouton = (href: string, texte: string) =>
  `<p style="margin:4px 0 20px"><a href="${echapper(href)}" style="display:inline-block;padding:10px 20px;` +
  `border-radius:6px;background:#1f883d;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none">${texte}</a></p>`;

function blocCode(code: string): string {
  return (
    `<p style="margin:8px 0 24px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;` +
    `font-size:32px;font-weight:600;letter-spacing:10px;color:#1f2328">${echapper(code)}</p>`
  );
}

/**
 * Objet d'un e-mail de code : le code y figure (12/12). Le téléphone le repère alors dès l'arrivée de l'e-mail et le
 * propose au-dessus du clavier (« Depuis Mail »), comme un code reçu par SMS, sans ouvrir l'e-mail.
 */
const objetCode = (code: string, quoi: string) => `${code} est votre code ${PRODUIT} ${quoi}`;

const VALIDITE_CODE = p(
  'Ce code est valable 10 minutes et ne peut être utilisé qu’une seule fois.',
);
const CONFIDENTIEL =
  'Pour votre sécurité, ne communiquez ce code à personne. Six ne vous le demandera jamais par message ou par téléphone.';

/** Lien de vérification Supabase (réinitialisation du mot de passe). */
function lienVerification(
  urlSupabase: string,
  d: DemandeEmail['email_data'],
  type: string,
): string {
  const u = new URL('/auth/v1/verify', urlSupabase);
  u.searchParams.set('token', d.token_hash);
  u.searchParams.set('type', type);
  if (d.redirect_to) u.searchParams.set('redirect_to', d.redirect_to);
  return u.toString();
}

/** Objet et contenu en français pour chaque type d'e-mail. Null : type non utilisé par Six. */
export function composerEmail(
  d: DemandeEmail['email_data'],
  urlSupabase: string,
): { objet: string; html: string } | null {
  switch (d.email_action_type) {
    case 'signup':
      return {
        objet: objetCode(d.token, 'de vérification'),
        html: page(
          'Confirmez votre adresse e-mail',
          p(
            'Merci d’avoir créé votre compte Six. Pour l’activer, saisissez le code de vérification suivant dans l’application :',
          ) +
            blocCode(d.token) +
            VALIDITE_CODE +
            conseils('Et ensuite ?', [
              'Responsive vous aide à répondre à vos messages, avec le bon ton.',
              'Le Chat répond à vos questions et vous aide à écrire.',
              'Cosinus travaille pour vous sur votre ordinateur, avec votre accord à chaque étape.',
            ]),
          `${CONFIDENTIEL} Si vous n’êtes pas à l’origine de cette inscription, vous pouvez ignorer cet e-mail : aucun compte ne sera activé.`,
        ),
      };
    case 'magiclink':
    case 'email':
      return {
        objet: objetCode(d.token, 'de connexion'),
        html: page(
          'Votre code de connexion',
          p(
            'Une connexion à votre compte Six vient d’être demandée. Pour la terminer, saisissez le code suivant dans l’application :',
          ) +
            blocCode(d.token) +
            VALIDITE_CODE +
            conseils('Pour votre sécurité', [
              'Ce code ne sert qu’à vous connecter : ne le donnez à personne, même à quelqu’un qui dit travailler pour Six.',
              'Sur téléphone, le code est proposé tout seul au-dessus du clavier : touchez-le pour le remplir.',
              'Vous voyez la liste de vos appareils connectés dans Réglages → Appareils.',
            ]),
          `${CONFIDENTIEL} Si vous n’avez pas essayé de vous connecter, nous vous recommandons de modifier votre mot de passe dans Réglages, rubrique Compte.`,
        ),
      };
    case 'reauthentication':
      return {
        objet: objetCode(d.token, 'pour modifier votre mot de passe'),
        html: page(
          'Confirmez la modification de votre mot de passe',
          p(
            'Vous avez demandé à modifier le mot de passe de votre compte Six. Pour confirmer, saisissez le code suivant dans l’application :',
          ) +
            blocCode(d.token) +
            VALIDITE_CODE +
            conseils('Un bon mot de passe', [
              'Au moins 8 caractères, que vous n’utilisez nulle part ailleurs.',
              'Une phrase courte et facile à retenir vaut mieux qu’un mot compliqué.',
            ]),
          `${CONFIDENTIEL} Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe ne sera pas modifié.`,
        ),
      };
    case 'recovery':
      return {
        objet: 'Réinitialisation de votre mot de passe',
        html: page(
          'Réinitialisez votre mot de passe',
          p(
            'Nous avons reçu une demande de réinitialisation du mot de passe de votre compte Six. Pour choisir un nouveau mot de passe, utilisez le bouton ci-dessous :',
          ) +
            `<p style="margin:4px 0 20px"><a href="${echapper(lienVerification(urlSupabase, d, 'recovery'))}" ` +
            `style="display:inline-block;padding:10px 20px;border-radius:6px;background:#1f883d;color:#ffffff;` +
            `font-weight:600;font-size:15px;text-decoration:none">Choisir un nouveau mot de passe</a></p>` +
            p('Ce lien est valable 10 minutes et ne peut être utilisé qu’une seule fois.'),
          'Si vous n’avez pas demandé cette réinitialisation, ignorez cet e-mail : votre mot de passe actuel reste inchangé.',
        ),
      };
    case 'password_changed_notification':
      return {
        objet: 'Votre mot de passe Six a été modifié',
        html: page(
          'Mot de passe modifié',
          p(
            'Le mot de passe de votre compte Six vient d’être modifié. Vos autres appareils restent connectés.',
          ) +
            p('Si c’était vous, il n’y a rien à faire.') +
            bouton(`${APP}/`, 'Ouvrir Six'),
          'Si vous n’êtes pas à l’origine de cette modification, réinitialisez immédiatement votre mot de passe depuis l’application et contactez notre équipe.',
        ),
      };
    default:
      return null;
  }
}

/* ---------- Envoi par Resend ---------- */

export async function envoyerParResend(
  cle: string,
  a: string,
  objet: string,
  html: string,
): Promise<boolean> {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_EXPEDITEUR || `${PRODUIT} <noreply@sixbysevenai.com>`,
      to: [a],
      subject: objet,
      html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    // Raison du refus dans le journal du serveur (domaine non vérifié, clé invalide…), sans clé ni adresse e-mail.
    const d = (await r.json().catch(() => ({}))) as { name?: string; message?: string };
    const raison = `${d.name ?? ''} ${d.message ?? ''}`
      .replace(/[^\s@]+@[^\s@]+/g, '[e-mail]')
      .slice(0, 200);
    console.warn(`[e-mail] Resend a refusé l'envoi (${r.status}) : ${raison.trim()}`);
  }
  return r.ok;
}

/* ---------- Avis de connexion (envoyé par Six lui-même, pas par Supabase) ---------- */

/**
 * Avis « Nouvelle connexion » : un simple message, comme GitHub, sans « Était-ce vous ? Oui / Non » (12/12 : retiré à
 * la demande de la personne). Envoyé seulement pour les connexions que Six gère lui-même (mot de passe, code
 * e-mail) : pour Google et Apple, c'est le fournisseur qui prévient de ses propres connexions.
 */
export function composerAlerteConnexion(a: { methode: string; appareil: string; quand: Date }): {
  objet: string;
  html: string;
} {
  const date = a.quand.toLocaleString('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Africa/Kinshasa',
  });
  const ligne = (titre: string, valeur: string) =>
    `<tr><td style="padding:4px 16px 4px 0;font-size:14px;color:#59636e;white-space:nowrap;vertical-align:top">${titre}</td>` +
    `<td style="padding:4px 0;font-size:14px;color:#1f2328">${echapper(valeur)}</td></tr>`;
  return {
    objet: `Nouvelle connexion à votre compte ${PRODUIT}`,
    html: page(
      'Nouvelle connexion à votre compte',
      p(`Votre compte ${PRODUIT} vient d’être utilisé pour se connecter sur un appareil :`) +
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px">` +
        ligne('Appareil', nomPropre(a.appareil || 'Appareil inconnu')) +
        ligne('Méthode', a.methode) +
        ligne('Date', `${date} (heure de Kinshasa)`) +
        `</table>` +
        p('Si c’était vous, il n’y a rien à faire.') +
        conseils('Ce n’était pas vous ?', [
          'Changez votre mot de passe depuis l’écran de connexion (« Mot de passe oublié »).',
          'Retirez cet appareil dans Réglages → Appareils : il sera déconnecté aussitôt.',
        ]) +
        bouton(`${APP}/`, 'Voir mes appareils'),
      'Vous recevez cet e-mail pour vous prévenir de chaque nouvelle connexion avec votre mot de passe ou un code.',
    ),
  };
}

/* ---------- Retrait d'un appareil (Réglages → Appareils connectés) ---------- */

/** Code à 6 chiffres demandé avant de retirer un appareil du compte (preuve que c'est bien le titulaire). */
export function composerCodeRetrait(a: { cible: string; depuis: string; code: string }): {
  objet: string;
  html: string;
} {
  return {
    objet: objetCode(a.code, 'pour retirer un appareil'),
    html: page(
      'Retirer un appareil de votre compte',
      p(
        `Depuis <strong>${echapper(nomPropre(a.depuis || 'un appareil'))}</strong>, quelqu’un demande à retirer ` +
          `<strong>${echapper(nomPropre(a.cible || 'un appareil'))}</strong> de votre compte ${PRODUIT}. Voici le code à saisir :`,
      ) +
        blocCode(a.code) +
        VALIDITE_CODE +
        conseils('Bon à savoir', [
          'L’appareil retiré est déconnecté tout de suite et devra se reconnecter.',
          'Vos discussions et vos réglages restent sur votre compte.',
        ]),
      `Si vous n’êtes pas à l’origine de cette demande, ne donnez ce code à personne et changez votre mot de passe. ${CONFIDENTIEL}`,
    ),
  };
}

/** Avis envoyé après le retrait d'un appareil. */
export function composerAvisRetrait(a: { cibles: string[]; depuis: string; quand: Date }): {
  objet: string;
  html: string;
} {
  const date = a.quand.toLocaleString('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Africa/Kinshasa',
  });
  // Liste propre, un appareil par ligne (12/12 : 11 noms collés par des virgules étaient illisibles).
  const montres = a.cibles.slice(0, 8);
  const autres = a.cibles.length - montres.length;
  const listeHtml =
    `<ul style="margin:0 0 16px;padding:0 0 0 20px;font-size:15px;line-height:1.7;color:#1f2328">` +
    montres.map((c) => `<li>${echapper(nomPropre(c || 'Appareil'))}</li>`).join('') +
    (autres > 0
      ? `<li style="color:#59636e">et ${autres} autre${autres > 1 ? 's' : ''}</li>`
      : '') +
    `</ul>`;
  const liste =
    a.cibles.length > 1
      ? `<strong>${a.cibles.length} appareils</strong>`
      : `<strong>${echapper(nomPropre(a.cibles[0] || 'Appareil'))}</strong>`;
  return {
    objet: `Un appareil a été retiré de votre compte ${PRODUIT}`,
    html: page(
      a.cibles.length > 1 ? 'Appareils retirés de votre compte' : 'Appareil retiré de votre compte',
      p(
        `${liste} ${a.cibles.length > 1 ? 'ont été retirés' : 'a été retiré'} de votre compte depuis ` +
          `<strong>${echapper(nomPropre(a.depuis || 'un appareil'))}</strong>, le ${echapper(date)} (heure de Kinshasa)` +
          `${a.cibles.length > 1 ? ' :' : '.'}`,
      ) +
        (a.cibles.length > 1 ? listeHtml : '') +
        p(
          `${a.cibles.length > 1 ? 'Ils sont déconnectés et devront' : 'Il est déconnecté et devra'} se reconnecter pour utiliser ${PRODUIT}.`,
        ) +
        bouton(`${APP}/`, 'Voir mes appareils'),
      'Si ce n’était pas vous, changez votre mot de passe depuis l’écran de connexion (« Mot de passe oublié »).',
    ),
  };
}
