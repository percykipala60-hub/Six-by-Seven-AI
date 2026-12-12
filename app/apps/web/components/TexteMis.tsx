import { BlocCode } from './BlocCode';
import { CarteGoogle, LANGUES_GOOGLE } from './CarteGoogle';
import { CarteService, LANGUES_SERVICES } from './CarteService';
import { CarteLien } from './CarteLien';
import { Fragment, type ReactNode } from 'react';

/**
 * Réponse de Six mise en forme : paragraphes courts, **gras**, `code`, listes à puces ou
 * numérotées, tableaux, titres discrets, blocs de code et liens (http/https seulement). Petit lecteur maison, sans
 * bibliothèque : il construit des éléments React, jamais de HTML brut (rien d'une réponse n'est exécuté).
 * Un texte sans Markdown s'affiche comme avant (paragraphes et retours à la ligne gardés).
 */
export function TexteMis({ texte }: { texte: string }) {
  return <div className="tm">{blocs(texte)}</div>;
}

const LIEN = /^https?:\/\//i;

/** Gras, code et liens dans une ligne. L'italique n'est pas lu : « 3 * 4 » ou « nom_de_fichier » restent intacts. */
export function enLigne(t: string, cle = ''): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*\n]+?)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)/g;
  let dernier = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(t))) {
    if (m.index > dernier) out.push(t.slice(dernier, m.index));
    const id = `${cle}-${k++}`;
    if (m[1] !== undefined) out.push(<strong key={id}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<code key={id}>{m[2]}</code>);
    else if (LIEN.test(m[4]))
      out.push(
        <a
          key={id}
          href={m[4]}
          target="_blank"
          rel="noopener noreferrer"
          // Citation d'une source (« [3] » d'une recherche) : une petite pastille, comme dans un moteur de réponse.
          {...(/^\d{1,2}$/.test(m[3]) ? { className: 'tm-citation', title: m[4] } : {})}
        >
          {m[3]}
        </a>,
      );
    else out.push(m[0]);
    dernier = re.lastIndex;
  }
  if (dernier < t.length) out.push(t.slice(dernier));
  return out;
}

const PUCE = /^\s*(?:[-*•])\s+(.*)$/;
const NUMERO = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const TITRE = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const TABLE = /^\s*\|.*\|\s*$/;
const SEPARATEUR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const CLOTURE = /^\s*```/;
/** Un lien seul sur sa ligne (« [Titre](https://…) » ou l'adresse nue) : une carte avec un bouton « Ouvrir ». */
const LIEN_SEUL = /^\s*(?:\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|<?(https?:\/\/[^\s<>]+?)>?)\s*$/i;

/** La carte d'un lien seul sur sa ligne, ou null (lien de citation « [3] » ou adresse invalide). */
export function lienSeul(ligne: string): { url: string; titre?: string } | null {
  const m = LIEN_SEUL.exec(ligne);
  if (!m) return null;
  if (m[1] !== undefined && /^\d{1,2}$/.test(m[1])) return null;
  const url = m[2] ?? m[3];
  return URL.canParse(url) ? { url, ...(m[1] ? { titre: m[1] } : {}) } : null;
}

const cellules = (l: string) =>
  l
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

function blocs(texte: string): ReactNode[] {
  const lignes = texte.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lignes.length) {
    const l = lignes[i];
    const cle = `b${k++}`;
    if (!l.trim()) {
      i++;
      continue;
    }
    if (CLOTURE.test(l)) {
      const langue = l.trim().replace(/^```/, '').trim();
      const corps: string[] = [];
      i++;
      while (i < lignes.length && !CLOTURE.test(lignes[i])) corps.push(lignes[i++]);
      i++;
      out.push(
        LANGUES_GOOGLE.test(langue) ? (
          <CarteGoogle key={cle} langue={langue} code={corps.join('\n')} />
        ) : LANGUES_SERVICES.test(langue) ? (
          <CarteService key={cle} langue={langue} code={corps.join('\n')} />
        ) : (
          <BlocCode key={cle} langue={langue} code={corps.join('\n')} />
        ),
      );
      continue;
    }
    if (TABLE.test(l) && i + 1 < lignes.length && SEPARATEUR.test(lignes[i + 1])) {
      const tete = cellules(l);
      i += 2;
      const rangs: string[][] = [];
      while (i < lignes.length && TABLE.test(lignes[i])) rangs.push(cellules(lignes[i++]));
      out.push(
        <div key={cle} className="tm-table">
          <table>
            <thead>
              <tr>
                {tete.map((c, j) => (
                  <th key={j}>{enLigne(c, `${cle}h${j}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rangs.map((r, x) => (
                <tr key={x}>
                  {tete.map((_, j) => (
                    <td key={j}>{enLigne(r[j] ?? '', `${cle}${x}-${j}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const titre = TITRE.exec(l);
    if (titre) {
      out.push(
        <p key={cle} className="tm-titre">
          {enLigne(titre[1], cle)}
        </p>,
      );
      i++;
      continue;
    }
    if (PUCE.test(l) || NUMERO.test(l)) {
      const numerote = !PUCE.test(l);
      const debut = numerote ? Number(NUMERO.exec(l)?.[1] ?? 1) : 1;
      const items: string[] = [];
      while (i < lignes.length) {
        const x = lignes[i];
        const p = numerote ? NUMERO.exec(x) : PUCE.exec(x);
        if (p) items.push(numerote ? p[2] : p[1]);
        else if (x.trim() && /^\s{2,}\S/.test(x) && items.length)
          items[items.length - 1] += ' ' + x.trim(); // suite d'un élément, indentée
        else break;
        i++;
      }
      const lis = items.map((it, j) => <li key={j}>{enLigne(it, `${cle}-${j}`)}</li>);
      out.push(
        numerote ? (
          <ol key={cle} start={debut}>
            {lis}
          </ol>
        ) : (
          <ul key={cle}>{lis}</ul>
        ),
      );
      continue;
    }
    const lien = lienSeul(l);
    if (lien) {
      out.push(<CarteLien key={cle} url={lien.url} titre={lien.titre} />);
      i++;
      continue;
    }
    // Paragraphe : jusqu'à la ligne vide ou au prochain bloc ; les retours à la ligne simples sont gardés.
    const para: string[] = [];
    while (
      i < lignes.length &&
      lignes[i].trim() &&
      !CLOTURE.test(lignes[i]) &&
      !TITRE.test(lignes[i]) &&
      !PUCE.test(lignes[i]) &&
      !NUMERO.test(lignes[i]) &&
      !lienSeul(lignes[i]) &&
      !(TABLE.test(lignes[i]) && i + 1 < lignes.length && SEPARATEUR.test(lignes[i + 1]))
    )
      para.push(lignes[i++]);
    out.push(
      <p key={cle}>
        {para.map((x, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {enLigne(x, `${cle}-${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return out;
}
