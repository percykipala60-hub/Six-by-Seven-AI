/**
 * Outils ajoutés par l'application (comme l'outil « ordinateur » de Six) : même forme que dans le SDK de Claude.
 * Un serveur d'outils « name » expose ses outils au modèle sous le nom « mcp__<name>__<outil> ».
 */
import { z } from 'zod';

/**
 * @param {string} nom
 * @param {string} description
 * @param {Record<string, import('zod').ZodTypeAny>} forme  schéma zod (forme d'objet)
 * @param {(args: any, extra?: any) => Promise<{ content: any[], isError?: boolean }>} gestionnaire
 */
export function tool(nom, description, forme, gestionnaire) {
  if (typeof nom !== 'string' || !nom) throw new Error('tool : nom manquant.');
  if (typeof gestionnaire !== 'function') throw new Error(`tool ${nom} : gestionnaire manquant.`);
  return {
    name: nom,
    description: String(description ?? ''),
    inputSchema: forme ?? {},
    handler: gestionnaire,
  };
}

/** @param {{ name: string, version?: string, tools?: ReturnType<typeof tool>[], alwaysLoad?: boolean }} o */
export function createSdkMcpServer(o) {
  if (!o || typeof o.name !== 'string' || !o.name)
    throw new Error('createSdkMcpServer : nom manquant.');
  return { type: 'sdk', name: o.name, version: o.version ?? '1.0.0', tools: o.tools ?? [] };
}

/** Schéma JSON d'une forme zod (pour le modèle). */
export function schemaJson(forme) {
  if (forme && typeof forme === 'object' && typeof forme.safeParse === 'function')
    return nettoyer(z.toJSONSchema(forme));
  const objet = z.object(forme ?? {});
  return nettoyer(z.toJSONSchema(objet));
}

function nettoyer(s) {
  const copie = { ...s };
  delete copie.$schema;
  return copie;
}

/**
 * Outils des serveurs de l'application, prêts pour la boucle : nom complet, schéma, validation, exécution.
 * @param {Record<string, any>} serveurs
 */
export function outilsDesServeurs(serveurs) {
  const liste = [];
  for (const [cle, s] of Object.entries(serveurs ?? {})) {
    if (!s || s.type !== 'sdk' || !Array.isArray(s.tools)) continue;
    const nomServeur = s.name || cle;
    for (const t of s.tools) {
      const validation =
        t.inputSchema && typeof t.inputSchema.safeParse === 'function'
          ? t.inputSchema
          : z.object(t.inputSchema ?? {});
      liste.push({
        nom: `mcp__${nomServeur}__${t.name}`,
        description: t.description,
        schema: schemaJson(t.inputSchema),
        lecture: false,
        async executer(entree) {
          const v = validation.safeParse(entree ?? {});
          if (!v.success)
            return {
              contenu: `Paramètres invalides : ${v.error.issues.map((i) => i.message).join(' ; ')}`,
              erreur: true,
            };
          const r = await t.handler(v.data, {});
          return { contenu: versBlocs(r?.content), erreur: Boolean(r?.isError) };
        },
      });
    }
  }
  return liste;
}

/**
 * Contenu rendu par un outil de l'application (forme MCP : image en { data, mimeType }) → blocs de l'API (image en
 * { source }). Sans cette conversion, l'API refuse toute la suite de la tâche (« image.source: Field required »).
 */
export function versBlocs(contenu) {
  if (!Array.isArray(contenu)) return typeof contenu === 'string' ? contenu : [];
  return contenu.map((b) =>
    b?.type === 'image' && !b.source && typeof b.data === 'string'
      ? {
          type: 'image',
          source: { type: 'base64', media_type: b.mimeType || 'image/png', data: b.data },
        }
      : b,
  );
}
