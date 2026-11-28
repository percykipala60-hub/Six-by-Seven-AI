import { lireCsv } from '@/lib/arbre';
import { zipSansCompression } from './documents';

const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TABLEUR = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function celluleXml(valeur: string): string {
  return (
    valeur
      // eslint-disable-next-line no-control-regex -- XML 1.0 interdit ces caractères.
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  );
}

export function versClasseur(csv: string): Buffer {
  const lignes = lireCsv(csv, 10_000);
  const donnees = lignes
    .map(
      (ligne, index) =>
        '<row>' +
        ligne
          .slice(0, 16_384)
          .map((v, colonne) => {
            let lettres = '';
            for (let n = colonne + 1; n > 0; n = Math.floor((n - 1) / 26)) {
              lettres = String.fromCharCode(65 + ((n - 1) % 26)) + lettres;
            }
            const ref = `${lettres}${index + 1}`;
            // Les nombres simples restent calculables. Le reste reste du texte, y compris une formule reçue du modèle.
            const n = v.replace(',', '.');
            return /^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,10})?$/.test(n)
              ? `<c r="${ref}"><v>${n}</v></c>`
              : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${celluleXml(v)}</t></is></c>`;
          })
          .join('') +
        '</row>',
    )
    .join('');
  return zipSansCompression([
    {
      nom: '[Content_Types].xml',
      contenu:
        XML +
        `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      nom: '_rels/.rels',
      contenu:
        XML +
        `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nom: 'xl/workbook.xml',
      contenu:
        XML +
        `<workbook xmlns="${TABLEUR}" xmlns:r="${OFFICE}"><sheets><sheet name="Feuille 1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nom: 'xl/_rels/workbook.xml.rels',
      contenu:
        XML +
        `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      nom: 'xl/worksheets/sheet1.xml',
      contenu: XML + `<worksheet xmlns="${TABLEUR}"><sheetData>${donnees}</sheetData></worksheet>`,
    },
  ]);
}
