/**
 * Cerveau au format Chat Completions d'OpenAI : GPT, OpenRouter (des centaines de modèles), Ollama en local (Qwen…),
 * DeepSeek, Mistral… La conversation (au format interne, celui d'Anthropic) est traduite à l'aller et au retour :
 * appels d'outils (tool_calls), résultats (messages « tool »), images.
 */
import { avecReessais, ErreurFournisseur } from './commun.js';

/** @param {{ baseUrl?: string, cle?: string, entetes?: Record<string,string> }} o */
export function fournisseurOpenAI(o = {}) {
  const base = (o.baseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(
    /\/+$/,
    '',
  );
  const cle = o.cle || process.env.OPENAI_API_KEY || '';
  return {
    nom: 'openai',
    async appeler({ modele, systeme, messages, outils, maxTokens, signal }) {
      const corps = {
        model: modele,
        max_tokens: maxTokens,
        messages: versOpenAI(systeme, messages),
        ...(outils.length
          ? {
              tools: outils.map((t) => ({
                type: 'function',
                function: { name: t.nom, description: t.description, parameters: t.schema },
              })),
            }
          : {}),
      };
      return avecReessais(async () => {
        const r = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(cle ? { authorization: `Bearer ${cle}` } : {}),
            ...(o.entetes ?? {}),
          },
          body: JSON.stringify(corps),
          signal,
        });
        const texte = await r.text();
        let d;
        try {
          d = JSON.parse(texte);
        } catch {
          throw new ErreurFournisseur(
            r.ok ? 502 : r.status,
            texte.slice(0, 300) || 'Réponse illisible.',
            r.headers.get('retry-after'),
          );
        }
        if (!r.ok || d.error)
          throw new ErreurFournisseur(
            r.status,
            d.error?.message || `Erreur ${r.status}`,
            r.headers.get('retry-after'),
          );
        return depuisOpenAI(d, modele);
      }, signal);
    },
  };
}

function texteDe(contenu) {
  if (typeof contenu === 'string') return contenu;
  if (!Array.isArray(contenu)) return '';
  return contenu
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
}

function imageUrl(b) {
  return {
    type: 'image_url',
    image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` },
  };
}

/** Conversation interne → messages Chat Completions. */
export function versOpenAI(systeme, messages) {
  const sortie = systeme ? [{ role: 'system', content: systeme }] : [];
  for (const m of messages) {
    const blocs =
      typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content ?? []);
    if (m.role === 'assistant') {
      const appels = blocs.filter((b) => b.type === 'tool_use');
      sortie.push({
        role: 'assistant',
        content: texteDe(blocs) || null,
        ...(appels.length
          ? {
              tool_calls: appels.map((b) => ({
                id: b.id,
                type: 'function',
                function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
              })),
            }
          : {}),
      });
      continue;
    }
    // Personne : d'abord les résultats d'outils (un message « tool » chacun), puis son texte et ses images.
    const images = [];
    for (const b of blocs.filter((x) => x.type === 'tool_result')) {
      const contenu = Array.isArray(b.content)
        ? b.content
        : [{ type: 'text', text: String(b.content ?? '') }];
      for (const c of contenu) if (c.type === 'image') images.push(imageUrl(c));
      const t =
        texteDe(contenu) ||
        (contenu.some((c) => c.type === 'image') ? '(image jointe ci-dessous)' : '(vide)');
      sortie.push({
        role: 'tool',
        tool_call_id: b.tool_use_id,
        content: b.is_error ? `Erreur : ${t}` : t,
      });
    }
    const parts = [];
    for (const b of blocs) {
      if (b.type === 'text') parts.push({ type: 'text', text: b.text });
      else if (b.type === 'image') parts.push(imageUrl(b));
    }
    parts.push(...images);
    if (parts.length)
      sortie.push({
        role: 'user',
        content: parts.every((p) => p.type === 'text')
          ? parts.map((p) => p.text).join('\n')
          : parts,
      });
  }
  return sortie;
}

/** Réponse Chat Completions → message interne. */
export function depuisOpenAI(d, modeleDemande) {
  const choix = d.choices?.[0] ?? {};
  const m = choix.message ?? {};
  const contenu = [];
  if (m.reasoning_content || m.reasoning)
    contenu.push({
      type: 'thinking',
      thinking: String(m.reasoning_content || m.reasoning),
      interne: true,
    });
  if (typeof m.content === 'string' && m.content.trim())
    contenu.push({ type: 'text', text: m.content });
  for (const a of m.tool_calls ?? []) {
    let entree;
    try {
      entree = a.function?.arguments ? JSON.parse(a.function.arguments) : {};
    } catch {
      entree = {};
    }
    contenu.push({
      type: 'tool_use',
      id: a.id || `appel_${Math.random().toString(36).slice(2, 10)}`,
      name: a.function?.name,
      input: entree,
    });
  }
  const fin = choix.finish_reason;
  return {
    id: d.id || '',
    contenu,
    usage: {
      input_tokens: d.usage?.prompt_tokens ?? 0,
      output_tokens: d.usage?.completion_tokens ?? 0,
      cache_read_input_tokens: d.usage?.prompt_tokens_details?.cached_tokens ?? 0,
    },
    arret: contenu.some((b) => b.type === 'tool_use')
      ? 'tool_use'
      : fin === 'length'
        ? 'max_tokens'
        : 'end_turn',
    modele: d.model || modeleDemande,
  };
}
