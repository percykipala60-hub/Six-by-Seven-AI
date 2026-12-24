/**
 * Cerveau au format de l'API Messages d'Anthropic : Claude, notre relais (qui compte la consommation du forfait), et
 * toute adresse compatible (DeepSeek, Kimi, GLM…). Réponse en flux (SSE) : c'est ce que lit le relais de Six pour
 * compter la consommation, et ce qui évite les coupures sur les longues réponses.
 */
import { avecReessais, ErreurFournisseur } from './commun.js';

/** @param {{ baseUrl?: string, cle?: string, entetes?: Record<string,string> }} o */
export function fournisseurAnthropic(o = {}) {
  const base = (o.baseUrl || process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(
    /\/+$/,
    '',
  );
  const cle = o.cle || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY || '';
  return {
    nom: 'anthropic',
    async appeler({ modele, systeme, messages, outils, maxTokens, signal, effort, cache = true }) {
      const corps = {
        model: modele,
        max_tokens: maxTokens,
        stream: true,
        ...(systeme
          ? {
              system: [
                {
                  type: 'text',
                  text: systeme,
                  ...(cache ? { cache_control: { type: 'ephemeral' } } : {}),
                },
              ],
            }
          : {}),
        messages: cache ? avecCache(messages) : messages,
        ...(outils.length
          ? {
              // La recherche web devient l'outil du serveur d'Anthropic (même résultat que le SDK de Claude).
              tools: outils.map((t) =>
                t.nom === 'WebSearch' && /claude/i.test(modele)
                  ? { type: 'web_search_20260318', name: 'web_search' }
                  : { name: t.nom, description: t.description, input_schema: t.schema },
              ),
            }
          : {}),
        ...(effort ? { output_config: { effort } } : {}),
      };
      return avecReessais(async () => {
        const r = await fetch(`${base}/v1/messages`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'anthropic-version': '2023-06-01',
            ...(cle ? { 'x-api-key': cle, authorization: `Bearer ${cle}` } : {}),
            ...(o.entetes ?? {}),
          },
          body: JSON.stringify(corps),
          signal,
        });
        if (!r.ok) {
          const texte = await r.text().catch(() => '');
          let message = texte;
          try {
            message = JSON.parse(texte)?.error?.message || texte;
          } catch {
            /* texte brut */
          }
          throw new ErreurFournisseur(
            r.status,
            message || `Erreur ${r.status}`,
            r.headers.get('retry-after'),
          );
        }
        return lireFlux(r, modele);
      }, signal);
    },
  };
}

/** Marque la fin de la conversation pour le cache (les tours suivants relisent ce début à prix réduit). */
function avecCache(messages) {
  if (!messages.length) return messages;
  const copie = messages.slice();
  const dernier = copie[copie.length - 1];
  if (Array.isArray(dernier.content) && dernier.content.length) {
    const blocs = dernier.content.slice();
    blocs[blocs.length - 1] = { ...blocs[blocs.length - 1], cache_control: { type: 'ephemeral' } };
    copie[copie.length - 1] = { ...dernier, content: blocs };
  }
  return copie;
}

/** Lit le flux SSE et reconstitue le message (texte, réflexion, appels d'outils). */
async function lireFlux(r, modeleDemande) {
  const blocs = [];
  const json = new Map(); // index → morceaux d'entrée d'outil
  let usage = {};
  let arret = null;
  let modele = modeleDemande;
  let id = '';
  const decodeur = new TextDecoder();
  let reste = '';
  for await (const morceau of r.body) {
    reste += decodeur.decode(morceau, { stream: true });
    const lignes = reste.split('\n');
    reste = lignes.pop() ?? '';
    for (const l of lignes) {
      if (!l.startsWith('data:')) continue;
      let d;
      try {
        d = JSON.parse(l.slice(5).trim());
      } catch {
        continue;
      }
      switch (d.type) {
        case 'message_start':
          usage = { ...usage, ...(d.message?.usage ?? {}) };
          modele = d.message?.model || modele;
          id = d.message?.id || id;
          break;
        case 'content_block_start':
          blocs[d.index] = { ...d.content_block };
          if (d.content_block?.type === 'tool_use' || d.content_block?.type === 'server_tool_use')
            json.set(d.index, '');
          break;
        case 'content_block_delta': {
          const b = blocs[d.index];
          if (!b) break;
          if (d.delta.type === 'text_delta') b.text = (b.text ?? '') + d.delta.text;
          else if (d.delta.type === 'input_json_delta')
            json.set(d.index, json.get(d.index) + d.delta.partial_json);
          else if (d.delta.type === 'thinking_delta')
            b.thinking = (b.thinking ?? '') + d.delta.thinking;
          else if (d.delta.type === 'signature_delta')
            b.signature = (b.signature ?? '') + d.delta.signature;
          break;
        }
        case 'content_block_stop':
          if (json.has(d.index)) {
            const brut = json.get(d.index);
            try {
              blocs[d.index].input = brut ? JSON.parse(brut) : {};
            } catch {
              blocs[d.index].input = {};
            }
          }
          break;
        case 'message_delta':
          arret = d.delta?.stop_reason ?? arret;
          usage = { ...usage, ...(d.usage ?? {}) };
          break;
        case 'error':
          throw new ErreurFournisseur(529, d.error?.message || 'Erreur pendant la réponse.');
        default:
          break;
      }
    }
  }
  // Flux fermé avant la raison d'arrêt : réponse tronquée, à redemander (jamais montrée comme complète).
  if (!arret) throw new ErreurFournisseur(502, 'Connexion coupée pendant la réponse.');
  return { id, contenu: blocs.filter(Boolean), usage, arret, modele };
}
