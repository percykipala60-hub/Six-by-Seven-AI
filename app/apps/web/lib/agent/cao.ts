/**
 * Spécialiste « arrière-plan » : modélisation dans SolidWorks par code, sans souris (plan du 29/11).
 * 1) le modèle d'arrière-plan traduit la demande en programme SixCAO (ia/outils/cao/LANGAGE.md) ;
 * 2) ia/outils/cao/executer-cao.ps1 le construit dans SolidWorks et mesure la pièce ;
 * 3) Six vérifie que les dimensions mesurées correspondent à celles demandées ET à celles que le modélisateur
 *    disait viser ; sinon, le modèle reçoit l'écart réel et corrige (3 essais au plus) — on apprend en faisant ;
 * 4) la réponse s'appuie sur les mesures réelles, et la pièce est enregistrée (.SLDPRT).
 * Seulement sur l'ordinateur de la personne (Windows, SolidWorks installé, Six local) : IA_LOCALE_MODELE_ARRIERE_PLAN.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { calculerParCode } from '../calcul-code';
import { estPluton } from '../reglages-modele-serveur';

type Env = (n: string) => string | undefined;

export type ResultatCao = {
  id?: string;
  ok: boolean;
  volume_cm3: number | null;
  aire_cm2: number | null;
  boite_mm: number[] | null;
  corps: number;
  erreur: string | null;
  etape: number | null;
  /** Dossier où la pièce a été enregistrée (renvoyé par l'app de bureau). */
  dossier?: string;
};

/** Demande de modélisation (pièce, plaque, tube…) plutôt qu'un simple fichier à ranger. */
export const DEMANDE_CAO =
  /(?<![\wÀ-ÿ])(mod[ée]lise[rz]?|solidworks|pi[eè]ce|plaque|tube|cylindre|[ée]querre|cornière|profil[ée]? en [tu]|bloc|socle|bague|extrusion|perc[ée]e?s?|cubes?|cudes?|pav[ée]s?|paral+[ée]?l?[ée]?l?[ée]?pip[eè]des?|prismes? (rectangulaires?|droits?)|pav[ée]s? droits?|sph[eè]res?|demi[- ]?sph[eè]res?|h[ée]misph[eè]res?|boules?|c[oô]nes?|r[ée]volution|demi[- ]?cercles?|bossage|poulies?)(?![\wÀ-ÿ])/i;

/** Formes que le modélisateur sait construire seul (il ne lui manque que les cotes). */
const FORME_SIMPLE =
  /(?<![\wÀ-ÿ])(plaque|tube|cylindre|[ée]querre|cornière|profil[ée]? en [tu]|bloc|socle|bague|cubes?|cudes?|pav[ée]s?|paral+[ée]?l?[ée]?l?[ée]?pip[eè]des?|prismes? (rectangulaires?|droits?)|pav[ée]s? droits?|sph[eè]res?|demi[- ]?sph[eè]res?|h[ée]misph[eè]res?|boules?|c[oô]nes?|demi[- ]?cercles?|bossage|poulies?|disques?|rondelles?)(?![\wÀ-ÿ])/i;

const LANGAGE = `Langage SixCAO (JSON, longueurs en mm) :
{"operations": [ ... ], "attendu": {"boite_mm": [X, Y, Z]}}
« attendu.boite_mm » = les dimensions hors-tout de la pièce finie, telles que tu les vises (Six les compare à la pièce construite).
Opérations :
- {"op": "esquisse", "plan": "face" | "dessus" | "droite", "elements": [ ... ]} : nouvelle esquisse sur un plan de base.
- {"op": "extrusion", "profondeur": P, "depart": D (facultatif), "inverser": true (facultatif), "symetrique": true (facultatif)} : ajoute de la matière à partir de la dernière esquisse.
- {"op": "enlevement", "profondeur": P | "traversant": true, "depart": D, "inverser": true} : enlève de la matière à partir de la dernière esquisse.
- {"op": "revolution", "angle": 360} : fait TOURNER la dernière esquisse autour de son « axe » (sphère, cône, axe épaulé, poulie…). L'esquisse contient un profil fermé + un élément « axe ».
Éléments : {"type": "rectangle", "centre": [x, y], "largeur": L, "hauteur": H} ; {"type": "cercle", "centre": [x, y], "diametre": D} ; {"type": "polygone", "points": [[x, y], ...]} ; {"type": "arc", "centre": [x, y], "rayon": R, "debut": angle°, "fin": angle°} ; {"type": "ligne", "de": [x, y], "a": [x, y]} ; {"type": "axe", "de": [x, y], "a": [x, y]} (axe de révolution).
RÉPÉTITION (motifs : crampons d'un pneu, dents d'un engrenage, rayons, trous sur un cercle, nervures) — n'écris JAMAIS les copies une par une :
{"type": "repetition", "nombre": N, "element": { un élément ci-dessus }, "centre": [x, y] (défaut [0, 0]), "angle_total": 360 (défaut), "decalage": angle° (facultatif)} : N copies de l'élément tournées autour du centre, réparties sur « angle_total ».
{"type": "repetition", "nombre": N, "element": { ... }, "pas": [dx, dy]} : N copies en ligne droite, chacune décalée de « pas ».
Les copies ne doivent pas se toucher. Une répétition peut contenir une autre répétition (deux rangées décalées : deux répétitions avec des « decalage » différents).
Révolution : le profil est d'un seul côté de l'axe ; une sphère = demi-cercle (arc de -90 à 90) fermé par une ligne sur l'axe ; un cône = triangle dont un côté est sur l'axe.
DIAMÈTRE ET RAYON (ne pas confondre) : « diamètre D » ou « ØD » → cercle "diametre": D et arc "rayon": D / 2. « rayon R » → cercle "diametre": 2 × R et arc "rayon": R.
UNITÉS : tout est en mm. « 2 cm » = 20 mm ; « 0,5 m » = 500 mm. Convertis toujours.
Un cercle à l'intérieur d'un rectangle (ou d'un autre cercle) dans la même esquisse fait un trou.
Les éléments d'une même esquisse ne doivent JAMAIS se chevaucher ni se toucher (sauf un trou entièrement à l'intérieur). Une forme en L, T ou U = UN SEUL polygone qui suit son contour.
Extrusion et enlèvement vont vers l'avant du plan ; « inverser » vers l'arrière ; « depart » décale le début.
Pour poser une forme SUR une autre (plot, bossage), reste sur le MÊME plan et mets « depart » = épaisseur de la base.
Exemples :
Plaque 100 x 50 x 20 percée au centre d'un trou de Ø20 :
{"operations": [{"op": "esquisse", "plan": "face", "elements": [{"type": "rectangle", "centre": [0, 0], "largeur": 100, "hauteur": 50}, {"type": "cercle", "centre": [0, 0], "diametre": 20}]}, {"op": "extrusion", "profondeur": 20}], "attendu": {"boite_mm": [100, 50, 20]}}
Tube Ø50 / Ø30, longueur 100 :
{"operations": [{"op": "esquisse", "plan": "dessus", "elements": [{"type": "cercle", "centre": [0, 0], "diametre": 50}, {"type": "cercle", "centre": [0, 0], "diametre": 30}]}, {"op": "extrusion", "profondeur": 100}], "attendu": {"boite_mm": [50, 50, 100]}}
Équerre en L, ailes 60 et 40, épaisseur 8, largeur 30 :
{"operations": [{"op": "esquisse", "plan": "face", "elements": [{"type": "polygone", "points": [[0, 0], [60, 0], [60, 8], [8, 8], [8, 40], [0, 40]]}]}, {"op": "extrusion", "profondeur": 30}], "attendu": {"boite_mm": [60, 40, 30]}}
Bloc 80 x 60 x 20 avec une poche 40 x 30 profonde de 8 au centre du dessus :
{"operations": [{"op": "esquisse", "plan": "dessus", "elements": [{"type": "rectangle", "centre": [0, 0], "largeur": 80, "hauteur": 60}]}, {"op": "extrusion", "profondeur": 20}, {"op": "esquisse", "plan": "dessus", "elements": [{"type": "rectangle", "centre": [0, 0], "largeur": 40, "hauteur": 30}]}, {"op": "enlevement", "depart": 20, "profondeur": 8, "inverser": true}], "attendu": {"boite_mm": [80, 60, 20]}}
Base 90 x 40 épaisse de 15 avec un bossage Ø16 haut de 22 au centre du dessus :
{"operations": [{"op": "esquisse", "plan": "dessus", "elements": [{"type": "rectangle", "centre": [0, 0], "largeur": 90, "hauteur": 40}]}, {"op": "extrusion", "profondeur": 15}, {"op": "esquisse", "plan": "dessus", "elements": [{"type": "cercle", "centre": [0, 0], "diametre": 16}]}, {"op": "extrusion", "depart": 15, "profondeur": 22}], "attendu": {"boite_mm": [90, 40, 37]}}
Sphère de diamètre 50 (révolution d'un demi-cercle autour de son diamètre) :
{"operations": [{"op": "esquisse", "plan": "face", "elements": [{"type": "arc", "centre": [0, 0], "rayon": 25, "debut": -90, "fin": 90}, {"type": "ligne", "de": [0, -25], "a": [0, 25]}, {"type": "axe", "de": [0, -25], "a": [0, 25]}]}, {"op": "revolution", "angle": 360}], "attendu": {"boite_mm": [50, 50, 50]}}
Cône de base Ø40, hauteur 60 :
{"operations": [{"op": "esquisse", "plan": "face", "elements": [{"type": "polygone", "points": [[0, 0], [20, 0], [0, 60]]}, {"type": "axe", "de": [0, 0], "a": [0, 60]}]}, {"op": "revolution", "angle": 360}], "attendu": {"boite_mm": [40, 60, 40]}}
Disque Ø100 épais de 10 avec 6 trous Ø8 sur un cercle de Ø70 :
{"operations": [{"op": "esquisse", "plan": "dessus", "elements": [{"type": "cercle", "centre": [0, 0], "diametre": 100}, {"type": "repetition", "nombre": 6, "element": {"type": "cercle", "centre": [35, 0], "diametre": 8}}]}, {"op": "extrusion", "profondeur": 10}], "attendu": {"boite_mm": [100, 100, 10]}}`;

/**
 * Consigne du modélisateur. Les modélisateurs entraînés à partir du n° 4 (séquences 3 et 4) ont appris sur des
 * centaines de pièces vérifiées dans SolidWorks : ils reçoivent les règles SANS les exemples (la consigne complète,
 * ~1 900 jetons, dépasse ce qu'on peut entraîner sur une carte de 8 Go). Les plus anciens gardent la consigne complète,
 * celle de leur entraînement.
 */
export const LANGAGE_COURT = LANGAGE.slice(0, LANGAGE.indexOf('\nExemples :'));
export function consigneModelisateur(modele: string): string {
  const n = /^six-modelisateur-(\d+)/.exec(modele)?.[1];
  const court = n !== undefined && Number(n) >= 4;
  return `Tu es le modélisateur de Six. Tu réponds uniquement par un programme SixCAO en JSON, sans aucun texte.\n\n${court ? LANGAGE_COURT : LANGAGE}`;
}

/** Premier objet JSON de la réponse qui contient une liste « operations ». */
export type Programme = {
  operations: unknown[];
  attendu?: { boite_mm?: number[] };
  /** Programme Python qui a calculé la pièce (renvoyé à Claude pour corriger). */
  source?: string;
};

export function extraireProgramme(texte: string): Programme | null {
  for (let i = texte.indexOf('{'); i >= 0; i = texte.indexOf('{', i + 1)) {
    for (let j = texte.lastIndexOf('}'); j > i; j = texte.lastIndexOf('}', j - 1)) {
      try {
        const d = JSON.parse(texte.slice(i, j + 1)) as { operations?: unknown; attendu?: unknown };
        if (d && Array.isArray(d.operations) && d.operations.length) {
          const b = (d.attendu as { boite_mm?: unknown } | undefined)?.boite_mm;
          const boite =
            Array.isArray(b) && b.length === 3 && b.every((x) => typeof x === 'number')
              ? (b as number[])
              : undefined;
          return { operations: d.operations, ...(boite ? { attendu: { boite_mm: boite } } : {}) };
        }
      } catch {
        /* morceau suivant */
      }
    }
  }
  return null;
}

/** Nombres de la demande (« 100 x 50 », « Ø20 », « 7,5 mm »). */
function nombresDe(texte: string): number[] {
  // Cotes en cm ou en m converties en mm (« 2 cm » = 20 mm) ; un « rayon R » donne aussi le diamètre 2R.
  return [
    ...texte.matchAll(/(rayon\s*(?:de\s*)?)?(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?(?![\wÀ-ÿ])/gi),
  ].flatMap((m) => {
    const v = Number(m[2].replace(',', '.'));
    const mm = m[3]?.toLowerCase() === 'cm' ? v * 10 : m[3]?.toLowerCase() === 'm' ? v * 1000 : v;
    return m[1] ? [mm, 2 * mm] : [mm];
  });
}

/**
 * Vérification simple et sûre : chaque dimension mesurée de la boîte englobante doit être un nombre de la demande
 * (ou la somme de deux : une base de 10 plus un plot de 15 donnent 25 de haut). Null s'il n'y a rien à comparer.
 */
export function dimensionsConformes(question: string, boite: number[] | null): boolean | null {
  // Un diamètre occupe deux dimensions de la boîte (largeur et profondeur d'un cylindre) : il compte deux fois.
  const diametres = [
    ...question.matchAll(/(?:Ø|⌀|diam[eè]tre(?:\s+ext[ée]rieur)?(?:\s+de)?)\s*(\d+(?:[.,]\d+)?)/gi),
  ].map((m) => Number(m[1].replace(',', '.')));
  // Un cube n'a qu'une cote pour trois dimensions : chaque nombre peut alors servir trois fois.
  const cube = /(?<![\wÀ-ÿ])(cud?b?es?|sph[eè]res?|boules?)(?![\wÀ-ÿ])/i.test(question);
  const base = nombresDe(question);
  const n = [...base, ...(cube ? [...base, ...base] : []), ...diametres].filter((x) => x > 0);
  if (!boite || boite.length !== 3 || n.length < 2) return null;
  const proche = (a: number, b: number) => Math.abs(a - b) <= 0.05;
  // Chaque cote de la demande ne sert qu'une fois (50 x 50 ne passe pas pour 100 x 50).
  const restants = [...n];
  const prendre = (d: number): boolean => {
    const i = restants.findIndex((x) => proche(x, d));
    if (i >= 0) {
      restants.splice(i, 1);
      return true;
    }
    for (let a = 0; a < restants.length; a++)
      for (let b = a + 1; b < restants.length; b++)
        if (proche(restants[a] + restants[b], d)) {
          restants.splice(b, 1);
          restants.splice(a, 1);
          return true;
        }
    return false;
  };
  // Les plus grandes dimensions d'abord : elles risquent le plus d'être des sommes.
  return [...boite].sort((x, y) => y - x).every(prendre);
}

/** Mêmes dimensions hors-tout, dans n'importe quel ordre. */
export function memesDimensions(a: number[], b: number[] | null): boolean {
  if (!b || a.length !== 3 || b.length !== 3) return false;
  const x = [...a].sort((p, q) => p - q);
  const y = [...b].sort((p, q) => p - q);
  // 0,1 mm, ou 0,2 % sur les grandes pièces (une couronne de crampons n'est jamais ronde au dixième près).
  return x.every((v, i) => Math.abs(v - y[i]) <= Math.max(0.1, 0.002 * v));
}

function cheminExecuteur(env: Env): string | null {
  const c =
    env('IA_LOCALE_CAO_EXECUTEUR') ||
    path.resolve(process.cwd(), '..', '..', '..', 'ia', 'outils', 'cao', 'executer-cao.ps1');
  return existsSync(c) ? c : null;
}

/** Construit le programme dans SolidWorks (executer-cao.ps1) et renvoie ses mesures. */
export async function executerCao(
  programme: Programme,
  env: Env,
  enregistrer: string,
): Promise<ResultatCao | null> {
  const executeur = cheminExecuteur(env);
  if (!executeur) return null;
  const dossier = await mkdtemp(path.join(tmpdir(), 'six-cao-'));
  try {
    const fichier = path.join(dossier, 'piece.json');
    await writeFile(fichier, JSON.stringify({ id: `piece-${Date.now()}`, ...programme }), 'utf8');
    const sortie = await new Promise<string | null>((resolve) => {
      const p = spawn(
        'powershell',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          executeur,
          '-Entree',
          fichier,
          '-Enregistrer',
          enregistrer,
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let texte = '';
      const minuterie = setTimeout(() => {
        p.kill();
        resolve(null);
      }, 180_000); // le premier lancement de SolidWorks peut prendre plus d'une minute
      p.stdout?.on('data', (d: Buffer) => (texte += d.toString()));
      p.on('error', () => {
        clearTimeout(minuterie);
        resolve(null);
      });
      p.on('close', () => {
        clearTimeout(minuterie);
        resolve(texte);
      });
    });
    const ligne = sortie
      ?.split(/\r?\n/)
      .reverse()
      .find((l) => l.trim().startsWith('{'));
    return ligne ? (JSON.parse(ligne) as ResultatCao) : null;
  } catch {
    return null;
  } finally {
    await rm(dossier, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Objets réels (grenade, bouteille, manette…) : le modèle local, entraîné sur des formes simples, retombe sur un
 * cylindre. Claude écrit alors le programme : avec Pluton (Opus), ou dès que l'objet n'est pas une forme simple.
 * Sans clé Anthropic sur cet ordinateur, rien ne change (modèle local).
 */
export function modelisateurClaude(question: string, env: Env, pluton = estPluton()): boolean {
  // Demandé le 04/12 : les pièces sont écrites par Claude (Opus, en Python), pas par le petit modèle local ;
  // le modèle local ne sert qu'à défaut de clé Anthropic. « question » et « pluton » restent pour les appels existants.
  void question;
  void pluton;
  return Boolean(env('ANTHROPIC_API_KEY')) && env('IA_LOCALE_CAO_CLAUDE') !== '0';
}

function modeleLocalCao(env: Env): string | undefined {
  return (
    env('IA_LOCALE_MODELE_CAO') ||
    env('IA_LOCALE_MODELE_ARRIERE_PLAN') ||
    env('IA_LOCALE_MODELE_AGENT')
  );
}

const CONSIGNE_OBJET = `
Objet réel (grenade, bouteille, lampe, manette, pneu…) : si une image est jointe, regarde-la d'abord : quel objet, quelles proportions, quels motifs (combien de crampons, de dents, de rayons, leur forme et leur disposition). Puis décompose-le comme un mécanicien, avec des cotes réelles de ce type d'objet (un pneu VTT 29 pouces : Ø740 mm, largeur 57 mm) :
- corps arrondi, ovale ou annulaire → « revolution » d'un profil fermé (polygone qui suit la section : calcule ses points, par exemple un arc échantillonné tous les 5 à 10°) autour d'un axe ;
- bouchons, goupilles, anneaux, tiges → cylindres (cercle + extrusion), posés avec « depart » au bon niveau ;
- pièces plates (levier, ailette, poignée) → polygone qui suit le contour, extrudé sur le bon plan ;
- reliefs répétés (crampons, dents, nervures, trous) → UNE « repetition » par rangée, jamais des copies écrites à la main ; garde leur vrai nombre (un pneu VTT a 60 à 100 crampons par rangée).
Méthode pour un objet de révolution à motifs (pneu, engrenage, jante, molette) :
1) esquisse sur « face » : la section (polygone) d'un seul côté + un « axe » vertical en x = 0 ; « revolution » 360 → l'axe de l'objet est l'axe vertical (Y), son plan médian est le plan « dessus » ;
2) esquisse sur « dessus » : une « repetition » circulaire du motif (polygone posé sur le rayon extérieur, qui mord de 1 à 2 mm dans le corps pour se souder) ; « extrusion » « symetrique » de la hauteur du motif ;
3) rangées latérales (épaules) : autre esquisse sur « dessus », « repetition » avec un « decalage » d'un demi-pas, extrudée avec « depart » vers l'avant, puis la même esquisse extrudée avec « depart » et « inverser » pour l'autre côté.
Exemple, pneu VTT 29 pouces (Ø740, largeur 57, 90 crampons au centre et 90 décalés sur chaque épaule) :
{"operations": [{"op": "esquisse", "plan": "face", "elements": [{"type": "polygone", "points": [[340, 28.5], [358, 22], [366, 10], [369, 0], [366, -10], [358, -22], [340, -28.5], [340, -25.5], [355, -19.5], [363, -9], [365.5, 0], [363, 9], [355, 19.5], [340, 25.5]]}, {"type": "axe", "de": [0, -50], "a": [0, 50]}]}, {"op": "revolution", "angle": 360}, {"op": "esquisse", "plan": "dessus", "elements": [{"type": "repetition", "nombre": 90, "element": {"type": "polygone", "points": [[367, -4.5], [374, -4.5], [374, 4.5], [367, 4.5]]}}]}, {"op": "extrusion", "profondeur": 14, "symetrique": true}, {"op": "esquisse", "plan": "dessus", "elements": [{"type": "repetition", "nombre": 90, "decalage": 2, "element": {"type": "polygone", "points": [[356, -4], [365, -4], [365, 4], [356, 4]]}}]}, {"op": "extrusion", "depart": 12, "profondeur": 12}, {"op": "esquisse", "plan": "dessus", "elements": [{"type": "repetition", "nombre": 90, "decalage": 2, "element": {"type": "polygone", "points": [[356, -4], [365, -4], [365, 4], [356, 4]]}}]}, {"op": "extrusion", "depart": 12, "profondeur": 12, "inverser": true}], "attendu": {"boite_mm": [748, 57, 748]}}
Une révolution et une extrusion peuvent se suivre dans le même programme. « attendu.boite_mm » = l'encombrement de l'objet entier.`;

type Point = [number, number];
type Element = Record<string, unknown> & { type?: unknown };
const MAX_ELEMENTS = 2000;

function estPoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

/** Copie d'un élément tournée de « angle » degrés autour de « c », puis décalée de « d ». */
function transformer(e: Element, c: Point, angle: number, d: Point): Element[] {
  const a = (angle * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const r = (x: number) => Math.round(x * 1000) / 1000;
  const pt = ([x, y]: Point): Point => {
    const dx = x - c[0];
    const dy = y - c[1];
    return [r(c[0] + dx * cos - dy * sin + d[0]), r(c[1] + dx * sin + dy * cos + d[1])];
  };
  switch (e.type) {
    case 'cercle':
      return estPoint(e.centre) ? [{ ...e, centre: pt(e.centre) }] : [];
    case 'arc':
      return estPoint(e.centre) && typeof e.debut === 'number' && typeof e.fin === 'number'
        ? [{ ...e, centre: pt(e.centre), debut: r(e.debut + angle), fin: r(e.fin + angle) }]
        : [];
    case 'ligne':
    case 'axe':
      return estPoint(e.de) && estPoint(e.a) ? [{ ...e, de: pt(e.de), a: pt(e.a) }] : [];
    case 'polygone':
      return Array.isArray(e.points) && e.points.every(estPoint)
        ? [{ ...e, points: (e.points as Point[]).map(pt) }]
        : [];
    case 'rectangle': {
      if (!estPoint(e.centre) || typeof e.largeur !== 'number' || typeof e.hauteur !== 'number')
        return [];
      // Un rectangle tourné n'est plus aligné sur les axes : il devient un polygone.
      if (angle % 360 === 0) return [{ ...e, centre: pt(e.centre) }];
      const [x, y] = e.centre;
      const l = e.largeur / 2;
      const h = e.hauteur / 2;
      return transformer(
        {
          type: 'polygone',
          points: [
            [x - l, y - h],
            [x + l, y - h],
            [x + l, y + h],
            [x - l, y + h],
          ],
        },
        c,
        angle,
        d,
      );
    }
    case 'repetition':
      return deplier(e).flatMap((x) => transformer(x, c, angle, d));
    default:
      return [];
  }
}

/** Une « repetition » devient ses N copies (circulaires ou en ligne). */
function deplier(e: Element): Element[] {
  if (e.type !== 'repetition') return [e];
  const n = Math.floor(Number(e.nombre));
  const modele = e.element as Element | undefined;
  if (!modele || typeof modele !== 'object' || !(n >= 1) || n > MAX_ELEMENTS) return [];
  const copies: Element[] = [];
  if (estPoint(e.pas)) {
    const [dx, dy] = e.pas;
    for (let i = 0; i < n; i++) copies.push(...transformer(modele, [0, 0], 0, [dx * i, dy * i]));
    return copies;
  }
  const centre: Point = estPoint(e.centre) ? e.centre : [0, 0];
  const total = typeof e.angle_total === 'number' ? e.angle_total : 360;
  const decalage = typeof e.decalage === 'number' ? e.decalage : 0;
  // Sur 360° la dernière copie ne retombe pas sur la première ; sur un arc, les deux bouts sont occupés.
  const pasAngle = Math.abs(total) >= 360 ? total / n : n > 1 ? total / (n - 1) : 0;
  for (let i = 0; i < n; i++)
    copies.push(...transformer(modele, centre, decalage + pasAngle * i, [0, 0]));
  return copies;
}

/**
 * Les répétitions sont déroulées ici, avant la construction : le modélisateur écrit « 90 crampons » en une ligne
 * (comme on le ferait avec une boucle), SolidWorks et l'app de bureau reçoivent les éléments ordinaires.
 */
export function deplierRepetitions(p: Programme): Programme {
  let total = 0;
  const operations = p.operations.map((o) => {
    const op = o as { op?: unknown; elements?: unknown };
    if (op?.op !== 'esquisse' || !Array.isArray(op.elements)) return o;
    const elements = (op.elements as Element[]).flatMap((e) =>
      e && typeof e === 'object' ? deplier(e) : [],
    );
    total += elements.length;
    return { ...op, elements };
  });
  if (total > MAX_ELEMENTS) throw new Error(`trop d’éléments (${total}, ${MAX_ELEMENTS} au plus)`);
  return { ...p, operations };
}

export type ImageCao = { type: 'image/jpeg' | 'image/png'; data: string };

/**
 * Claude (Opus) écrit la pièce comme un ingénieur : un programme Python qui CALCULE la géométrie (boucles,
 * trigonométrie, profils échantillonnés) et imprime le programme SixCAO. Six exécute ce Python isolé
 * (calcul-code.ts : modules de calcul seulement, ni fichiers ni réseau), puis construit la pièce. Si Python
 * échoue, Claude reçoit l'erreur et corrige (une fois). Appel en flux : une pièce complexe est longue à écrire.
 */
const CONSIGNE_PYTHON = `Tu es l'ingénieur CAO de Six. Tu écris un programme Python 3 qui calcule la pièce et imprime (print) UNE SEULE fois le programme SixCAO en JSON (json.dumps), rien d'autre.
Modules permis : math, json, itertools, functools, fractions, decimal, statistics (pas de fichiers, pas de réseau, pas de numpy).
Calcule tout ce qui est géométrique dans le Python : profils (arcs échantillonnés en points), positions des motifs, cotes dérivées. Pour les motifs répétés, utilise une boucle OU l'élément « repetition » du langage.
Réponds uniquement par le programme, dans un bloc de code python.`;

async function ecrireProgrammeClaude(
  question: string,
  retour: string,
  env: Env,
  images: ImageCao[] = [],
): Promise<Programme | null> {
  const [
    { default: Anthropic },
    { compterJetons, noterModele },
    { executerPythonDetaille, extraireCode },
  ] = await Promise.all([
    import('@anthropic-ai/sdk'),
    import('../jetons-serveur'),
    import('../calcul-code'),
  ]);
  // Toujours Opus pour les pièces (demandé le 04/12 : « utiliser Claude, l'Opus, pour Python »).
  const modele = env('CLAUDE_MODEL_CAO') || env('CLAUDE_MODEL_PLUTON') || 'claude-opus-5-5';
  const client = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), maxRetries: 1 });
  type Tour = { role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> };
  const tours: Tour[] = [
    {
      role: 'user',
      // L'image jointe à la conversation (photo de l'objet) : Claude la voit, comme la personne.
      content: [
        ...images.slice(0, 4).map((i) => ({
          type: 'image',
          source: { type: 'base64', media_type: i.type, data: i.data },
        })),
        { type: 'text', text: question.slice(0, 3000) + retour },
      ],
    },
  ];
  for (let essai = 0; essai < 2; essai++) {
    const message = await client.messages
      .stream(
        {
          model: modele,
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          system: `${CONSIGNE_PYTHON}\n\n${LANGAGE}\n${CONSIGNE_OBJET}`,
          messages: tours as never,
        },
        { signal: AbortSignal.timeout(240_000) },
      )
      .finalMessage();
    noterModele(message.model);
    compterJetons(message.usage.input_tokens, message.usage.output_tokens);
    const texte = message.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
    // Réponse directement en JSON (pièce très simple) : acceptée telle quelle.
    if (!/```(?:python|py)/i.test(texte)) {
      const direct = extraireProgramme(texte);
      if (direct) return direct;
    }
    const code = extraireCode(texte);
    const r = await executerPythonDetaille(code, env, { delaiMs: 30_000, sortieMax: 3_000_000 });
    const programme = r.ok ? extraireProgramme(r.sortie) : null;
    if (programme) return { ...programme, source: code };
    console.error(
      '[cao] le Python de la pièce a échoué :',
      r.erreur || 'sortie sans programme SixCAO',
    );
    tours.push(
      { role: 'assistant', content: texte },
      {
        role: 'user',
        content: `Ton programme a échoué : ${r.erreur || 'il n’imprime pas un programme SixCAO valide (JSON avec « operations »)'}. Corrige-le et renvoie-le en entier.`,
      },
    );
  }
  return null;
}

async function ecrireProgramme(
  question: string,
  retour: string,
  env: Env,
  appeler: typeof fetch,
  images: ImageCao[] = [],
): Promise<Programme | null> {
  if (modelisateurClaude(question, env) || (images.length && env('ANTHROPIC_API_KEY'))) {
    const p = await ecrireProgrammeClaude(question, retour, env, images).catch((e: unknown) => {
      console.error('[cao] Claude n’a pas écrit la pièce :', e instanceof Error ? e.message : e);
      return null;
    });
    if (p) return p;
    // Claude indisponible (crédit, réseau) : le modèle local prend le relais.
  }
  // Modélisateur entraîné (IA_LOCALE_MODELE_CAO), sinon le spécialiste d'arrière-plan.
  const modele = modeleLocalCao(env);
  if (!modele) return null;
  const base = (env('IA_LOCALE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const r = await appeler(`${base}/api/chat`, {
    method: 'POST',
    signal: AbortSignal.timeout(90_000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: modele,
      stream: false,
      think: false,
      keep_alive: env('IA_LOCALE_GARDER') || '30m',
      options: { num_predict: 1500, temperature: 0 },
      messages: [
        {
          role: 'system',
          content: consigneModelisateur(modele),
        },
        { role: 'user', content: question.slice(0, 3000) + retour },
      ],
    }),
  });
  if (!r.ok) return null;
  const texte = ((await r.json()) as { message?: { content?: string } }).message?.content ?? '';
  return extraireProgramme(texte);
}

export type PieceConstruite = {
  programme: Programme;
  resultat: ResultatCao;
  conforme: boolean | null;
  essais: number;
  dossier: string;
  /** Volume attendu, calculé par le spécialiste des calculs (null s'il n'a pas pu). */
  volumeCible?: number | null;
};

/** Volume attendu de la pièce demandée, en cm³, calculé par un programme Python (spécialiste des calculs). */
export async function volumeAttendu(
  question: string,
  env: Env,
  appeler: typeof fetch = fetch,
): Promise<number | null> {
  const c = await calculerParCode(
    'Calcule le volume de matière, en mm³ (toutes les cotes sont en mm), de cette pièce mécanique ' +
      '(trous et poches déduits). Affiche seulement le nombre, sans unité. Pièce : ' +
      question,
    env,
    appeler,
  );
  const n = c ? Number(/-?\d+(?:\.\d+)?/.exec(c.resultat.replace(',', '.'))?.[0]) : NaN;
  // mm³ -> cm³ (les modèles confondent souvent les unités : on leur demande l'unité naturelle des cotes).
  return Number.isFinite(n) && n > 0 ? Math.round(n) / 1000 : null;
}

/** Toute la chaîne : traduire, construire, vérifier, corriger une fois si besoin. */
/**
 * Demande réécrite en mm, sans ambiguïté, AVANT d'être donnée au modélisateur : « rayon 2 cm » devient
 * « rayon 20 mm (diamètre 40 mm) ». Le petit modèle ne convertissait pas (sphère de 4 mm au lieu de 40).
 */
export function normaliserCotes(q: string): string {
  const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
  return q
    .replace(
      /(\d+(?:[.,]\d+)?)\s*cm(?![\wÀ-ÿ])/gi,
      (_, v: string) => `${fmt(Number(v.replace(',', '.')) * 10)} mm`,
    )
    .replace(
      /(\d+(?:[.,]\d+)?)\s*m(?![\wÀ-ÿm])/gi,
      (_, v: string) => `${fmt(Number(v.replace(',', '.')) * 1000)} mm`,
    )
    .replace(
      /rayon\s*(?:de\s*)?(\d+(?:[.,]\d+)?)(\s*mm)?/gi,
      (_, v: string) => `rayon ${v} mm (diamètre ${fmt(Number(v.replace(',', '.')) * 2)} mm)`,
    );
}

export async function modeliser(
  questionBrute: string,
  env: Env,
  dossierEspace?: string,
  appeler: typeof fetch = fetch,
  /** Demandé explicitement (outil de l'agent) : pas besoin d'un mot-clé de pièce reconnu. */
  force = false,
  /**
   * Six en ligne : la pièce est construite par l'app de bureau, sur l'ordinateur de la personne (apps/bureau/cao.cjs).
   * Sans lui : SolidWorks sur la même machine que ce serveur (Six local).
   */
  executeur?: (programme: Programme) => Promise<ResultatCao | null>,
  /** Images de la conversation (photo de l'objet à modéliser). */
  images: ImageCao[] = [],
): Promise<PieceConstruite | null> {
  const question = normaliserCotes(questionBrute);
  if (!force && !DEMANDE_CAO.test(question)) return null;
  if (!executeur) {
    if (process.platform !== 'win32' || env('IA_LOCALE_SOLIDWORKS') === '0') return null;
    if (!cheminExecuteur(env)) return null;
  }
  const dossier = executeur
    ? (dossierEspace ?? '')
    : dossierEspace
      ? path.join(dossierEspace, 'pieces')
      : path.join(homedir(), 'Documents', 'Six', 'pieces');
  if (!executeur) await mkdir(dossier, { recursive: true }).catch(() => {});
  // Les répétitions sont déroulées juste avant la construction (le programme écrit, lui, reste court).
  const executer = async (p: Programme): Promise<ResultatCao | null> => {
    let deplie: Programme;
    try {
      const { source: _source, ...sansSource } = p;
      void _source;
      deplie = deplierRepetitions(sansSource);
    } catch (e) {
      const erreur = e instanceof Error ? e.message : String(e);
      return {
        ok: false,
        erreur,
        etape: null,
        volume_cm3: null,
        aire_cm2: null,
        boite_mm: null,
        corps: 0,
      };
    }
    return executeur ? executeur(deplie) : executerCao(deplie, env, dossier);
  };
  // Volume attendu calculé par le spécialiste des calculs : désactivé par défaut (IA_LOCALE_CAO_VOLUME=1 pour
  // l'activer). Le petit modèle de calcul invente des trous ou se trompe d'unité : plus de fausses alertes que
  // d'erreurs évitées depuis que le modélisateur est entraîné (100 % à l'examen).
  const volumeCible =
    env('IA_LOCALE_CAO_VOLUME') === '1' ? await volumeAttendu(question, env, appeler) : null;
  // Formes connues (demi-sphère…) : programme exact, sans laisser le modèle deviner la géométrie.
  const connu = programmeConnu(question);
  if (connu) {
    const resultat = await executer(connu);
    if (resultat?.ok)
      return {
        programme: connu,
        resultat,
        essais: 1,
        conforme: memesDimensions(connu.attendu?.boite_mm ?? [], resultat.boite_mm),
        dossier: resultat.dossier ?? dossier,
        volumeCible: null,
      };
  }
  let retour = '';
  let dernier: PieceConstruite | null = null;
  for (let essai = 1; essai <= 3; essai++) {
    const programme = await ecrireProgramme(question, retour, env, appeler, images).catch(
      () => null,
    );
    if (!programme) {
      retour =
        '\n\n(Ta réponse précédente n’était pas un JSON SixCAO valide. Réponds seulement par le JSON.)';
      continue;
    }
    const resultat = await executer(programme);
    if (!resultat) return dernier;
    // Deux contrôles : les cotes de la demande, et les dimensions que le modélisateur disait viser.
    const selonDemande = resultat.ok ? dimensionsConformes(question, resultat.boite_mm) : false;
    const vise = programme.attendu?.boite_mm;
    const selonVise = resultat.ok && vise ? memesDimensions(vise, resultat.boite_mm) : null;
    const selonVolume =
      resultat.ok && volumeCible && resultat.volume_cm3 !== null
        ? Math.abs(resultat.volume_cm3 - volumeCible) <= Math.max(0.01 * volumeCible, 0.01)
        : null;
    // Le volume « attendu » vient d'un petit modèle de calcul, moins sûr que les cotes : si les dimensions sont
    // justes et que seul le volume diffère, la pièce est « à vérifier » (pas un échec, pas de nouvel essai).
    const dimsJustes = selonDemande !== false && selonVise !== false;
    const conforme = !resultat.ok
      ? false
      : !dimsJustes
        ? false
        : selonVolume === false
          ? null
          : (selonVolume ?? selonDemande ?? selonVise);
    dernier = {
      programme,
      resultat,
      conforme,
      essais: essai,
      dossier: resultat.dossier ?? dossier,
      volumeCible,
    };
    if (resultat.ok && conforme !== false) return dernier;
    // On apprend en faisant : le modèle reçoit ce qui s'est vraiment passé et corrige.
    retour =
      (programme.source
        ? `\n\nTon programme Python précédent :\n${programme.source}\n`
        : `\n\nTon programme précédent :\n${JSON.stringify(programme)}\n`) +
      (resultat.ok
        ? `La pièce construite mesure ${resultat.boite_mm?.join(' x ')} mm hors-tout${
            vise ? ` alors que tu visais ${vise.join(' x ')} mm` : ''
          }, volume ${resultat.volume_cm3} cm³${
            volumeCible ? ` alors que le volume attendu (calculé) est ${volumeCible} cm³` : ''
          } : ça ne correspond pas à la demande. Vérifie la forme exacte (contour du polygone, épaisseurs, trous), les plans, « depart » et le sens, puis corrige le programme.`
        : `SolidWorks a refusé l'opération ${resultat.etape ?? '?'} : ${resultat.erreur}. Corrige le programme.`);
  }
  return dernier;
}

/** Fermer / quitter SolidWorks (action faite par code, pas en cliquant). */
/** SolidWorks, même mal écrit (« solidwork », « solid works ») ou abrégé (« SW »). */
const MOT_SW = /(?<![\wÀ-ÿ])(solid\s?works?|sw)(?![\wÀ-ÿ])/i;
export const FERMER_SOLIDWORKS =
  /(?<![\wÀ-ÿ])(ferme[rz]?|quitte[rz]?|arr[êe]te[rz]?|coupe[rz]?)(?![\wÀ-ÿ])[^.?!]{0,40}(?<![\wÀ-ÿ])(solid\s?works?|sw)(?![\wÀ-ÿ])|(?<![\wÀ-ÿ])(solid\s?works?|sw)(?![\wÀ-ÿ])[^.?!]{0,20}(?<![\wÀ-ÿ])(ferm[ée]|quitt[ée])/i;
/** « Ferme la fenêtre », « n'enregistre pas » : SolidWorks seulement si la discussion en parlait juste avant. */
const FERMER_FENETRE =
  /(?<![\wÀ-ÿ])(ferme[rz]?|quitte[rz]?)(?![\wÀ-ÿ])[^.?!]{0,40}(fen[êe]tre|logiciel|appli)|n['’]?enregistre pas|sans enregistrer/i;

/** La demande vise-t-elle la fermeture de SolidWorks (directement, ou par le contexte des derniers messages) ? */
export function demandeFermetureSolidWorks(question: string, precedents: string[] = []): boolean {
  if (FERMER_SOLIDWORKS.test(question)) return true;
  return FERMER_FENETRE.test(question) && precedents.slice(-4).some((m) => MOT_SW.test(m));
}

export type ResultatAction = { action: string; ok: boolean; detail: string };

/** Exécute une action simple sur SolidWorks (fermer) et renvoie son résultat VÉRIFIÉ, ou null si non concerné. */
export async function actionSolidWorks(
  question: string,
  env: Env,
  precedents: string[] = [],
): Promise<ResultatAction | null> {
  if (process.platform !== 'win32' || !demandeFermetureSolidWorks(question, precedents))
    return null;
  const executeur = cheminExecuteur(env);
  if (!executeur) return null;
  const script = path.join(path.dirname(executeur), 'solidworks-action.ps1');
  if (!existsSync(script)) return null;
  const sortie = await new Promise<string>((resolve) => {
    const p = spawn(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Action', 'fermer'],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let texte = '';
    const minuterie = setTimeout(() => p.kill(), 60_000);
    p.stdout?.on('data', (d: Buffer) => (texte += d.toString()));
    p.on('error', () => resolve(''));
    p.on('close', () => {
      clearTimeout(minuterie);
      resolve(texte);
    });
  });
  const ligne = sortie
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.trim().startsWith('{'));
  try {
    return ligne
      ? (JSON.parse(ligne) as ResultatAction)
      : { action: 'fermer', ok: false, detail: 'Aucune réponse de SolidWorks.' };
  } catch {
    return { action: 'fermer', ok: false, detail: 'Réponse illisible de SolidWorks.' };
  }
}

export function consigneAction(r: ResultatAction): string {
  return (
    `Action exécutée par Six sur l'ordinateur (par code, résultat vérifié) : ${r.ok ? 'RÉUSSIE' : 'ÉCHEC'}. ${r.detail}\n` +
    'Réponds en une ou deux phrases avec ce résultat exact, sans rien ajouter ni inventer.'
  );
}

/** Réponse à la personne pour une action, écrite à partir du résultat vérifié (aucun modèle de langage). */
export function resumeAction(r: ResultatAction): string {
  return r.ok ? r.detail : `Je n'ai pas réussi : ${r.detail}`;
}

/**
 * Réponse à la personne pour une pièce, écrite à partir des mesures réelles de SolidWorks (aucun modèle de langage :
 * un petit modèle déformait les chiffres ou annonçait une pièce jamais construite).
 */
export function resumeCao(p: PieceConstruite, question: string): string {
  const r = p.resultat;
  if (!r.ok)
    return (
      `Je n'ai pas réussi à construire cette pièce dans SolidWorks (${r.erreur ?? 'erreur inconnue'}), ` +
      `après ${p.essais} essai${p.essais > 1 ? 's' : ''}. Pouvez-vous préciser la forme ou les dimensions ?`
    );
  const dims = `${r.boite_mm?.map(fr).join(' × ')} mm`;
  const volume = `${fr(r.volume_cm3)} cm³`;
  const sansCote = !/\d/.test(question) ? ' Cotes choisies par Six.' : '';
  if (p.conforme === false)
    return `Construite, mais pas exactement comme demandé : ${dims}, ${volume}. Je la corrige ?`;
  return `C'est fait : ${dims}, ${volume}. Ouverte dans SolidWorks.${sansCote}`;
}

/** Six n'a rien pu faire sur l'ordinateur pour cette demande : interdiction d'annoncer une action faite. */
export const CONSIGNE_SANS_ACTION =
  "IMPORTANT : pour cette demande, Six n'a exécuté AUCUNE action sur l'ordinateur (il n'en a pas le moyen ici). " +
  "N'affirme JAMAIS l'avoir faite (« c'est fait », « j'ai fermé », « est fermé »…). Dis honnêtement que tu ne peux pas " +
  "le faire depuis ici et propose une solution (l'app de bureau Six, ou la personne elle-même).";

/** Nombre écrit à la française (12,167 ; 12 167) : un point se lirait comme un séparateur de milliers. */
function fr(n: number | null | undefined): string {
  return typeof n === 'number' ? n.toLocaleString('fr-FR', { maximumFractionDigits: 3 }) : '?';
}

/**
 * Correction courte d'une pièce juste demandée (« j'ai dit 23 mm », « 45 », « plutôt 60 de long ») : renvoie la
 * demande d'origine complétée par la correction, ou null si ce n'est pas le cas.
 */
export function demandePieceAvecCorrection(
  messages: { role: string; content: string }[],
  question: string,
): string | null {
  const q = question.trim();
  if (DEMANDE_CAO.test(q) || q.length > 80 || !/\d/.test(q)) return null;
  // Seulement une vraie correction de cote (« j'ai dit 23 mm », « plutôt 45 », « 45 ») : « Fais un drone S500 »
  // n'en est pas une (il donnait une pièce de 2 x 1 x 2 mm).
  const correction =
    /^\s*(non\b|j['’]ai dit|plut[oô]t|en fait|change|mets|refais|fais[- ]la|avec)/i.test(q) ||
    /^\s*[\d.,]+\s*(mm|cm|m)?\s*[.!]?\s*$/i.test(q);
  if (!correction) return null;
  const precedentes = messages.slice(0, -1).filter((m) => m.role === 'user');
  for (let i = precedentes.length - 1; i >= Math.max(0, precedentes.length - 3); i--) {
    const m = precedentes[i].content;
    if (!DEMANDE_CAO.test(m) || m.length >= 1500) continue;
    // Sans ambiguïté (une cote avant, une cote dans la correction) : on remplace la cote dans la demande même.
    // Un petit modèle garde sinon l'ancienne cote (essai : « cube de 40 » + « j'ai dit 23 » donnait 40).
    const avant = m.match(/\d+(?:[.,]\d+)?/g) ?? [];
    const nouvelle = q.match(/\d+(?:[.,]\d+)?/g) ?? [];
    if (avant.length === 1 && nouvelle.length === 1)
      return m.replace(/\d+(?:[.,]\d+)?/, nouvelle[0]);
    return `${m}\nCorrection de la personne (elle remplace les cotes concernées) : ${q}`;
  }
  return null;
}

/** Objets trop complexes pour le langage actuel (assemblages, mécanismes) : Six le dit au lieu de bricoler. */
const HORS_PORTEE =
  /(?<![\wÀ-ÿ])(drones?|moteurs?|voitures?|avions?|robots?|assemblages?|engrenages?|roues? dent[ée]es?|filetages?|filet[ée]e?s?|vis|[ée]crous?|h[ée]lices?|ressorts?|ch[aâ]ssis|bras articul[ée]s?|machines?|maisons?|ponts?|bateaux?|v[ée]los?|ventilateurs?|v[ée]rins?|pistons?|pompes?|vannes?|roulements?|paliers?|accouplements?|r[ée]ducteurs?|bielles?|manivelles?|charni[eè]res?|pinces?|[ée]taux|cl[ée]s? (plate|[àa] molette)|poulies? courroie|turbines?|compresseurs?)(?![\wÀ-ÿ])/i;
const VERBE_CREER =
  /(?<![\wÀ-ÿ])(fais|fait|faire|cr[ée]e[rz]?|mod[ée]lise[rz]?|dessine[rz]?|construi[st]|construire|g[ée]n[èe]re[rz]?|con[çc]ois|concevoir|je veux|il me faut|donne[- ]moi|refais)(?![\wÀ-ÿ])/i;
const QUESTION =
  /\?\s*$|^\s*(comment|pourquoi|qu['’]est[- ]ce|c['’]est quoi|est[- ]ce que|explique|peux[- ]tu m['’]expliquer|quelle?s?|quand|o[uù])\b/i;
const NEGATION =
  /(n['’]ai pas|ne [^.?!]{0,25}pas|pas demand|sans mod[ée]lis|arr[êe]te de|ne fais pas|ne construis pas)/i;

export type IntentionCao = 'construire' | 'cotes_manquantes' | 'hors_portee' | 'pas_une_demande';

/** Le message parle-t-il de construire un objet (pièce simple, ou objet complexe comme un drone) ? */
export function concernePiece(q: string): boolean {
  return DEMANDE_CAO.test(q) || (VERBE_CREER.test(q) && HORS_PORTEE.test(q));
}

/**
 * Que faire d'un message qui parle de pièce ? Construire seulement sur une vraie demande de construction ;
 * une question ou une négation (« je n'ai pas demandé de modéliser ») n'en est pas une ; un assemblage complexe
 * est hors de portée ; sans aucune cote, on demande les dimensions au lieu d'en inventer (pièce de 2 mm).
 */
export function intentionCao(question: string): IntentionCao {
  const q = question.trim();
  if (NEGATION.test(q) || QUESTION.test(q) || !VERBE_CREER.test(q)) return 'pas_une_demande';
  if (HORS_PORTEE.test(q)) return 'hors_portee';
  if (!/\d/.test(q.replace(/[a-zA-Z]+\d+/g, ''))) {
    // Forme simple sans cotes : on demande les dimensions. Objet qu'il ne connaît pas (« une bouteille sur
    // SolidWorks ») : il va d'abord s'informer sur internet (plan à valider), au lieu de demander des cotes.
    const objet = nomObjet(q);
    return FORME_SIMPLE.test(q) || objet.length < 3 || /^(pi[eè]ce|mod[eè]le|objet)s?$/i.test(objet)
      ? 'cotes_manquantes'
      : 'hors_portee';
  }
  return 'construire';
}

/** Réponses écrites par Six (sans modèle de langage) quand il ne construit pas. */
export function reponseSansConstruction(i: IntentionCao, question: string): string {
  if (i === 'hors_portee')
    return (
      `Je ne sais pas encore modéliser cela : c'est un objet complexe (plusieurs pièces, mécanismes). ` +
      `Pour l'instant, je sais construire des pièces simples dans SolidWorks : plaques (percées ou non), cubes et ` +
      `blocs, tubes et cylindres, équerres, profilés en T ou en U, poches, bossages, sphères et cônes. ` +
      `Je peux en faire une pièce à la fois — par exemple, pour « ${question.trim().slice(0, 60)} », une plaque de ` +
      `châssis avec ses dimensions et ses trous. Dites-moi laquelle et ses cotes.`
    );
  return "Quelles dimensions voulez-vous pour cette pièce (en mm) ? Par exemple : « un cube de 40 mm de côté » ou « une plaque de 100 x 60 x 10 percée d'un trou de 20 ». Je préfère vous le demander plutôt que d'inventer une taille.";
}

/** Ce que la réponse doit dire : les mesures réelles de la pièce, pas une supposition. */
export function consigneCao(p: PieceConstruite): string {
  const r = p.resultat;
  const etat = !r.ok
    ? `ÉCHEC : SolidWorks n'a pas pu construire la pièce (${r.erreur ?? 'erreur inconnue'}). Dis-le honnêtement et propose de préciser la demande.`
    : p.conforme === false
      ? 'ATTENTION : la pièce construite ne correspond pas entièrement à la demande (dimensions ou volume). Dis-le honnêtement, avec les écarts.'
      : p.conforme === null && p.volumeCible
        ? 'Les dimensions correspondent à la demande, mais le volume mesuré diffère du volume calculé : signale-le, la forme est à vérifier.'
        : 'La pièce est construite et ses dimensions correspondent à la demande.';
  return (
    `Pièce modélisée par Six dans SolidWorks (par code, ${p.essais} essai${p.essais > 1 ? 's' : ''}).\n${etat}\n` +
    (r.ok
      ? `Mesures réelles (données par SolidWorks, à recopier telles quelles) : boîte ${r.boite_mm?.map(fr).join(' x ')} mm, ` +
        `volume ${fr(r.volume_cm3)} cm³ (soit ${fr(Math.round((r.volume_cm3 ?? 0) * 1000))} mm³), surface ${fr(r.aire_cm2)} cm².\n` +
        (p.volumeCible
          ? `Volume attendu d'après la demande (calculé par Python) : ${fr(p.volumeCible)} cm³.\n`
          : '') +
        `Fichier enregistré dans : ${p.dossier}\n`
      : '') +
    `Programme utilisé :\n\`\`\`json\n${JSON.stringify(p.programme)}\n\`\`\`\n` +
    'Réponds à la personne en t’appuyant uniquement sur ces informations, en quelques phrases.'
  );
}

/**
 * Le nom de l'objet seul, pour la recherche web : sans le verbe, l'article, le logiciel ni la façon de travailler.
 * « fais-moi un vérin hydraulique sur SolidWorks en arrière-plan » → « vérin hydraulique ».
 */
export function nomObjet(demande: string): string {
  return demande
    .replace(/^\s*(peux[- ]tu|pourrais[- ]tu|tu peux|merci de|s['’]il te pla[iî]t,?)\s*/i, '')
    .replace(
      /^\s*(fais|fait|faire|cr[ée]e[rz]?|mod[ée]lise[rz]?|dessine[rz]?|construi[st]|construire|con[çc]ois|g[ée]n[èe]re[rz]?|refais|je veux|il me faut|donne[- ]moi)([- ]?moi)?\s*/i,
      '',
    )
    .replace(/^((une|un|les|le|la|des)\s+|l['’]\s*)/i, '')
    .replace(
      /\s*(,\s*)?(sur|dans|avec|sous|en utilisant)\s+(solidworks|catia|inventor|fusion 360|freecad|la cao|cao)(?![wÀ-ÿ])/gi,
      '',
    )
    .replace(
      /\s*(,\s*)?(en arri[eè]re[- ]plan|au premier plan|en avant[- ]plan|par code|stp|s['’]il te pla[iî]t|s['’]il vous pla[iî]t|merci)(?![wÀ-ÿ])/gi,
      '',
    )
    .replace(/[\s.,;:!?]+$/, '')
    .trim();
}

/** « Invente », « va voir sur internet », « choisis toi-même »… : la personne laisse Six fixer les cotes. */
const LAISSE_CHOISIR =
  /(?<![\wÀ-ÿ])(invente[rz]?|imagine[rz]?|vas? (voir )?sur (internet|le web)|r[ée]essaye?|cherche sur (internet|le web)|regarde sur (internet|le web)|renseigne[- ]toi|choisis|[àa] toi de voir|comme tu veux|dimensions? (standard|classiques?|courantes?)|n['’]importe quelles?|des cotes? (standard|classiques?))(?![\wÀ-ÿ])/i;

/**
 * Réponse à « quelles dimensions ? » qui laisse Six choisir ou s'informer : renvoie la demande de pièce d'avant
 * (pour chercher l'objet sur internet et proposer un plan à valider), ou null.
 */
export function pieceALaisserChoisir(
  messages: { role: string; content: string }[],
  question: string,
): string | null {
  const q = question.trim();
  if (q.length > 160 || !LAISSE_CHOISIR.test(q) || concernePiece(q)) return null;
  return objetEnCours(messages);
}

/**
 * L'objet en cours dans la conversation : la dernière demande de pièce, ou un nom d'objet donné juste après
 * (« Un bras du drone DJI F450 » après une demande de pièce devient « Fais un bras du drone DJI F450 »).
 */
export function objetEnCours(messages: { role: string; content: string }[]): string | null {
  const precedentes = messages.slice(0, -1).filter((m) => m.role === 'user');
  for (let i = precedentes.length - 1; i >= Math.max(0, precedentes.length - 4); i--) {
    const m = precedentes[i].content.trim();
    if (m.length < 1500 && concernePiece(m) && intentionCao(m) !== 'pas_une_demande') return m;
    const avant = precedentes.slice(Math.max(0, i - 3), i).some((p) => concernePiece(p.content));
    if (avant && estNomDObjet(m)) return `Fais ${m[0].toLowerCase()}${m.slice(1)}`;
  }
  return null;
}

/** Un nom d'objet seul, sans verbe ni question (« Un bras du drone DJI F450 »). */
export function estNomDObjet(t: string): boolean {
  const q = t.trim();
  return (
    q.length >= 3 &&
    q.length <= 90 &&
    !/[?]$/.test(q) &&
    /^(un|une|le|la|les|des|l['’])\s/i.test(q) &&
    !LAISSE_CHOISIR.test(q) &&
    !REMARQUE_PIECE.test(q)
  );
}

/**
 * Programme SixCAO exact pour une forme connue, ou null. Demi-sphère (hémisphère) : un quart de disque tourné de
 * 360° autour de l'axe vertical. « de 100 mm » ou « Ø100 » = diamètre ; « rayon 50 » = rayon ; sans cote : Ø100.
 */
export function programmeConnu(question: string): Programme | null {
  const q = question.toLowerCase();
  const pave = programmePave(q);
  if (pave) return pave;
  if (!/(demi[- ]?sph[eè]re|h[ée]misph[eè]re)/.test(q)) return null;
  const rayon = /rayon\s*(?:de\s*)?(\d+(?:[.,]\d+)?)/.exec(q)?.[1];
  const diametre =
    /(?:diam[eè]tre|ø|⌀)\s*(?:de\s*)?(\d+(?:[.,]\d+)?)/.exec(q)?.[1] ??
    /(\d+(?:[.,]\d+)?)\s*mm/.exec(q)?.[1];
  const r = rayon
    ? Number(rayon.replace(',', '.'))
    : diametre
      ? Number(diametre.replace(',', '.')) / 2
      : 50;
  if (!(r > 0 && r < 5000)) return null;
  return {
    operations: [
      {
        op: 'esquisse',
        plan: 'face',
        elements: [
          { type: 'arc', centre: [0, 0], rayon: r, debut: 0, fin: 90 },
          { type: 'ligne', de: [0, r], a: [0, 0] },
          { type: 'ligne', de: [0, 0], a: [r, 0] },
          { type: 'axe', de: [0, 0], a: [0, r] },
        ],
      },
      { op: 'revolution', angle: 360 },
    ],
    attendu: { boite_mm: [2 * r, r, 2 * r] },
  } as Programme;
}

/** Remarque sur la pièce qu'il vient de faire : « ce que tu as réalisé est une sphère », « il suffit d'un quart de cercle ». */
const REMARQUE_PIECE =
  /(ce que tu as (fait|r[ée]alis[ée]|construit|mod[ée]lis[ée])|c['’]est (faux|pas [çc]a|pas bon|une sph[eè]re)|il (suffit|faut)|tu (t['’]es tromp[ée]|as oubli[ée])|quart de cercle|demi[- ]?cercle|enl[eè]ve (de la )?mati[eè]re|coupe[rz]? en deux|refais|corrige)/i;

/**
 * Remarque ou explication sur la pièce demandée juste avant : renvoie la demande d'origine complétée par la
 * remarque (Six la reconstruit lui-même), ou null.
 */
export function remarqueSurPiece(
  messages: { role: string; content: string }[],
  question: string,
): string | null {
  const q = question.trim();
  if (q.length > 400 || !REMARQUE_PIECE.test(q)) return null;
  const precedentes = messages.slice(0, -1).filter((m) => m.role === 'user');
  for (let i = precedentes.length - 1; i >= Math.max(0, precedentes.length - 4); i--) {
    const m = precedentes[i].content;
    if (m.length < 1500 && concernePiece(m) && intentionCao(m) !== 'pas_une_demande')
      return `${m}\nRemarque de la personne sur la pièce précédente : ${q}`;
  }
  return null;
}

/** Réponse où Six disait ne pas pouvoir utiliser SolidWorks : retirée de l'historique (le modèle la recopiait). */
export function refusSolidWorks(texte: string): boolean {
  return /ne peux pas (utiliser|ouvrir|mod[ée]liser)[^.]{0,60}solidworks|fichiers list[ée]s dans l['’]espace de travail/i.test(
    texte,
  );
}

/**
 * Pavé droit (parallélépipède rectangle) ou cube, SANS autre forme (trou, poche, bossage…) : rectangle extrudé.
 * « L = 10, l = 5, h = 3 », « 10 x 5 x 3 », « cube de 40 ». Sans cote : null (le reste de Six choisit).
 */
function programmePave(q: string): Programme | null {
  const forme =
    /(paral+[ée]?l?[ée]?l?[ée]?pip[eè]de|pav[ée]|cube|prisme (rectangulaire|droit)|bloc)/.exec(
      q,
    )?.[1];
  if (!forme) return null;
  if (/(trou|perc|poche|bossage|chanfrein|cong[ée]|rainure|filet|creux|[ée]vid)/.test(q))
    return null;
  const nombre = (v?: string) => (v ? Number(v.replace(',', '.')) : NaN);
  let L: number, l: number, h: number;
  // « L = 10, l = 5 » : majuscule et minuscule distinguées dans le texte d'origine (q est en minuscules).
  const etiquettes = [
    ...q.matchAll(/(?<![a-zà-ÿ])(longueur|largeur|hauteur|[lh])\s*[=:]\s*(\d+(?:[.,]\d+)?)/g),
  ];
  if (etiquettes.length >= 3) [L, l, h] = etiquettes.slice(0, 3).map((m) => nombre(m[2]));
  else {
    const nombres = [...q.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => nombre(m[0]));
    if (forme === 'cube' && nombres.length >= 1) [L, l, h] = [nombres[0], nombres[0], nombres[0]];
    else if (nombres.length >= 3) [L, l, h] = nombres.slice(0, 3);
    else return null;
  }
  if (![L, l, h].every((x) => x > 0 && x < 10_000)) return null;
  return {
    operations: [
      {
        op: 'esquisse',
        plan: 'face',
        elements: [{ type: 'rectangle', centre: [0, 0], largeur: L, hauteur: l }],
      },
      { op: 'extrusion', profondeur: h },
    ],
    attendu: { boite_mm: [L, l, h] },
  } as Programme;
}
