import { jetonsGmail, ouvrir } from './gmail-serveur';
import { lireLienGmail } from './supabase-serveur';
import { diapos, messageGmail, texteDoc, titreDocument, type Brouillon } from './google-outils';

/**
 * Appels Google faits au nom de la personne (son compte, son autorisation) : envoyer un e-mail depuis SON Gmail,
 * créer un document ou une présentation dans SON Drive. Le jeton reste chiffré côté serveur (table six_gmail).
 */
export async function jetonGoogle(id: string): Promise<string | null> {
  const valeur = await lireLienGmail(id);
  if (!valeur) return null;
  const t = await jetonsGmail({ grant_type: 'refresh_token', refresh_token: ouvrir(valeur, id) });
  return t?.access_token ?? null;
}

async function google<T>(url: string, token: string, corps?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401 || r.status === 403) throw new ErreurAcces();
  if (!r.ok) throw Error('Google a refusé la demande (' + r.status + ').');
  return (await r.json()) as T;
}

export class ErreurAcces extends Error {
  constructor() {
    super('Autorisation Google manquante.');
  }
}

/** Adresse du compte Google relié (pour afficher « De : … »). */
export async function adresseGoogle(token: string): Promise<string> {
  const d = await google<{ email?: string }>(
    'https://openidconnect.googleapis.com/v1/userinfo',
    token,
  );
  return d.email ?? '';
}

export async function envoyerGmail(token: string, b: Brouillon): Promise<string> {
  const d = await google<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    token,
    { raw: messageGmail(b) },
  );
  return d.id;
}

export async function creerDoc(token: string, contenu: string, titre?: string) {
  const doc = await google<{ documentId: string }>(
    'https://docs.googleapis.com/v1/documents',
    token,
    {
      title: titre || titreDocument(contenu),
    },
  );
  const { texte, titres, gras } = texteDoc(contenu);
  const styles = ['TITLE', 'HEADING_1', 'HEADING_2', 'HEADING_3', 'HEADING_4', 'HEADING_5'];
  const requests: unknown[] = [{ insertText: { location: { index: 1 }, text: texte } }];
  for (const t of titres)
    requests.push({
      updateParagraphStyle: {
        range: { startIndex: t.debut, endIndex: t.fin },
        paragraphStyle: { namedStyleType: styles[Math.min(t.niveau - 1, 5)] },
        fields: 'namedStyleType',
      },
    });
  for (const g of gras)
    requests.push({
      updateTextStyle: {
        range: { startIndex: g.debut, endIndex: g.fin },
        textStyle: { bold: true },
        fields: 'bold',
      },
    });
  if (texte.trim())
    await google(`https://docs.googleapis.com/v1/documents/${doc.documentId}:batchUpdate`, token, {
      requests,
    });
  return { id: doc.documentId, lien: `https://docs.google.com/document/d/${doc.documentId}/edit` };
}

export async function creerSlides(token: string, contenu: string, titreForce?: string) {
  const plan = diapos(contenu);
  const titre = titreForce || plan.titre;
  const p = await google<{ presentationId: string; slides?: { objectId: string }[] }>(
    'https://slides.googleapis.com/v1/presentations',
    token,
    { title: titre },
  );
  const requests: unknown[] = [];
  const ajout = (n: number, mise: string, champs: [string, string, string][]) => {
    const id = `six_${n}`;
    requests.push({
      createSlide: {
        objectId: id,
        slideLayoutReference: { predefinedLayout: mise },
        placeholderIdMappings: champs.map(([type, oid]) => ({
          layoutPlaceholder: { type, index: 0 },
          objectId: oid,
        })),
      },
    });
    for (const [, oid, texte] of champs)
      if (texte) requests.push({ insertText: { objectId: oid, text: texte } });
  };
  ajout(0, 'TITLE', [
    ['CENTERED_TITLE', 'six_0_t', titre],
    ['SUBTITLE', 'six_0_s', plan.sousTitre],
  ]);
  plan.diapos.forEach((d, i) =>
    ajout(i + 1, 'TITLE_AND_BODY', [
      ['TITLE', `six_${i + 1}_t`, d.titre],
      ['BODY', `six_${i + 1}_b`, d.points.join('\n')],
    ]),
  );
  // La diapositive vide créée par Google est retirée après coup (une présentation n'est jamais vide en chemin).
  for (const s of p.slides ?? []) requests.push({ deleteObject: { objectId: s.objectId } });
  await google(
    `https://slides.googleapis.com/v1/presentations/${p.presentationId}:batchUpdate`,
    token,
    { requests },
  );
  return {
    id: p.presentationId,
    lien: `https://docs.google.com/presentation/d/${p.presentationId}/edit`,
  };
}
