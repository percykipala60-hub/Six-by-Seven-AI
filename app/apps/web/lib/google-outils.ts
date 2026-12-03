/**
 * Google dans Six (Gmail, Docs, Slides) : fonctions pures, testables sans réseau.
 * L'IA prépare un bloc « brouillon-gmail », « google-doc » ou « google-slides » ; l'app en fait une carte que la
 * personne relit, modifie, puis envoie ou crée elle-même, depuis SON compte Google. Rien ne part sans son clic.
 */

/** Blocs que l'app montre en cartes Google (jamais en fichiers à télécharger). */
export const LANGUES_GOOGLE = /^(brouillon-gmail|gmail|google-doc|google-slides)$/i;

export type Brouillon = { a: string; cc: string; objet: string; corps: string };

const ENTETE = /^\s*(À|A|To|Destinataire|Cc|Copie|Objet|Sujet|Subject)\s*:\s*(.*)$/i;

/** Lit un bloc « brouillon-gmail » : quelques lignes d'en-tête (À, Cc, Objet), une ligne vide, puis le message. */
export function lireBrouillon(texte: string): Brouillon {
  const lignes = texte.replace(/\r\n/g, '\n').split('\n');
  const b: Brouillon = { a: '', cc: '', objet: '', corps: '' };
  let i = 0;
  while (i < lignes.length) {
    const m = ENTETE.exec(lignes[i]);
    if (!m) break;
    const cle = m[1].toLowerCase();
    if (cle === 'cc' || cle === 'copie') b.cc = m[2].trim();
    else if (cle === 'objet' || cle === 'sujet' || cle === 'subject') b.objet = m[2].trim();
    else b.a = m[2].trim();
    i++;
  }
  b.corps = lignes.slice(i).join('\n').trim();
  return b;
}

const ADRESSE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

/** Adresses séparées par des virgules ou des points-virgules ; null si l'une n'est pas une adresse e-mail. */
export function adresses(liste: string, max = 20): string[] | null {
  const a = liste
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (a.length > max || a.some((x) => !ADRESSE.test(x))) return null;
  return a;
}

const b64 = (t: string) => Buffer.from(t, 'utf8').toString('base64');
const sansRetour = (t: string) => t.replace(/[\r\n]+/g, ' ').trim();

/** Message e-mail (RFC 5322) encodé pour l'API Gmail. Pas d'en-tête « From » : Gmail met l'adresse du compte. */
export function messageGmail(b: Brouillon): string {
  const a = adresses(b.a);
  const cc = b.cc.trim() ? adresses(b.cc) : [];
  if (!a?.length || cc === null) throw Error('Adresse e-mail invalide.');
  const corps = b64(b.corps.replace(/\r?\n/g, '\r\n')).replace(/.{76}/g, '$&\r\n').trim();
  const tete = [
    'To: ' + a.join(', '),
    ...(cc.length ? ['Cc: ' + cc.join(', ')] : []),
    'Subject: =?UTF-8?B?' + b64(sansRetour(b.objet)) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return Buffer.from(tete.join('\r\n') + '\r\n\r\n' + corps, 'utf8').toString('base64url');
}

/** Markdown simple → texte et titres pour Google Docs (indices UTF-16, comme l'API Docs). */
export function texteDoc(contenu: string): {
  texte: string;
  titres: { debut: number; fin: number; niveau: number }[];
  gras: { debut: number; fin: number }[];
} {
  let texte = '';
  const titres: { debut: number; fin: number; niveau: number }[] = [];
  const gras: { debut: number; fin: number }[] = [];
  for (const brute of contenu.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(brute)) continue;
    const t = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(brute);
    let ligne = t ? t[2] : brute.replace(/^\s*[-*•]\s+/, '• ');
    const debutLigne = 1 + texte.length;
    // **gras** : on retire les étoiles et on retient la plage.
    let propre = '';
    let dernier = 0;
    for (const m of ligne.matchAll(/\*\*([^*\n]+?)\*\*/g)) {
      propre += ligne.slice(dernier, m.index);
      const d = debutLigne + propre.length;
      propre += m[1];
      gras.push({ debut: d, fin: d + m[1].length });
      dernier = (m.index ?? 0) + m[0].length;
    }
    ligne = propre + ligne.slice(dernier);
    if (t)
      titres.push({ debut: debutLigne, fin: debutLigne + ligne.length + 1, niveau: t[1].length });
    texte += ligne + '\n';
  }
  return { texte, titres, gras };
}

export type Diapo = { titre: string; points: string[] };

/** Markdown → diapositives : le titre « # » ouvre la présentation, chaque « ## » (ou « # » suivant) une diapositive. */
export function diapos(contenu: string): { titre: string; sousTitre: string; diapos: Diapo[] } {
  let titre = '';
  let sousTitre = '';
  const liste: Diapo[] = [];
  for (const brute of contenu.replace(/\r\n/g, '\n').split('\n')) {
    const ligne = brute.replace(/\*\*/g, '').trim();
    if (!ligne || ligne.startsWith('```')) continue;
    const t = /^(#{1,6})\s+(.*)$/.exec(ligne);
    if (t && t[1].length === 1 && !titre && !liste.length) titre = t[2];
    else if (t) liste.push({ titre: t[2], points: [] });
    else if (!liste.length) sousTitre = sousTitre ? sousTitre + ' ' + ligne : ligne;
    else liste[liste.length - 1].points.push(ligne.replace(/^[-*•]\s+|^\d{1,3}[.)]\s+/, ''));
  }
  return {
    titre: titre || liste[0]?.titre || 'Présentation',
    sousTitre,
    diapos: liste.slice(0, 40),
  };
}

/** Titre d'un document : le premier titre Markdown, sinon la première ligne. */
export function titreDocument(contenu: string, defaut = 'Document Six'): string {
  const l = contenu
    .split('\n')
    .map((x) => x.trim())
    .find((x) => x && !x.startsWith('```'));
  return (l?.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '') || defaut).slice(0, 120);
}
