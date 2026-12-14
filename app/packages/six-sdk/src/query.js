/**
 * La boucle d'agent : le cerveau répond ou demande des outils, le corps les exécute (avec l'accord voulu), les
 * résultats repartent au cerveau, jusqu'à la réponse finale. Messages émis au même format que le SDK de Claude.
 */
import { randomUUID } from 'node:crypto';
import { addAbortListener } from 'node:events';
import path from 'node:path';
import os from 'node:os';
import { outilsRetenus } from './outils/index.js';
import { outilsDesServeurs, versBlocs } from './outils-perso.js';
import { choisirFournisseur } from './fournisseurs/index.js';
import { lireSession, ecrireSession } from './sessions.js';
import { consigneDeBase } from './consigne.js';
import { coutEstime } from './prix.js';

const OUTILS_FICHIER = new Set(['Write', 'Edit']);

function dansLesDossiers(fichier, dossiers) {
  const f = path.resolve(fichier).toLowerCase();
  return dossiers.some((d) => {
    const r = path.relative(path.resolve(d).toLowerCase(), f);
    return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
  });
}

function texteFinal(contenu) {
  return contenu
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
}

/** Allège une longue conversation : les anciens résultats d'outils (sauf les derniers) sont remplacés par un résumé. */
export function alleger(messages, garder = 8) {
  const limite = messages.length - garder;
  return messages.map((m, i) => {
    if (i >= limite || m.role !== 'user' || !Array.isArray(m.content)) return m;
    return {
      ...m,
      content: m.content.map((b) => {
        if (b.type === 'image') return { type: 'text', text: '[image ancienne retirée]' };
        if (b.type !== 'tool_result') return b;
        const t = Array.isArray(b.content)
          ? b.content
              .filter((c) => c.type === 'text')
              .map((c) => c.text)
              .join('\n')
          : String(b.content ?? '');
        return t.length > 400
          ? {
              ...b,
              content: `${t.slice(0, 300)}\n[… ancien résultat raccourci pour garder la place]`,
            }
          : {
              ...b,
              content: Array.isArray(b.content)
                ? b.content.filter((c) => c.type !== 'image')
                : b.content,
            };
      }),
    };
  });
}

/** Bloc montré à l'application : la recherche du serveur devient un appel « WebSearch » (comme le SDK de Claude). */
function versAffichage(b) {
  if (b.type === 'server_tool_use' && b.name === 'web_search')
    return { type: 'tool_use', id: b.id, name: 'WebSearch', input: b.input ?? {} };
  return b;
}

/** Résultats des recherches du serveur → tool_result lisibles (titre et adresse). */
export function resultatsServeur(contenu) {
  return contenu
    .filter((b) => b.type === 'web_search_tool_result')
    .map((b) => {
      const liste = Array.isArray(b.content) ? b.content : [];
      const texte = liste.length
        ? liste.map((x, i) => `${i + 1}. ${x.title ?? ''}\n   ${x.url ?? ''}`).join('\n')
        : `Recherche impossible (${b.content?.error_code ?? 'erreur'}).`;
      return {
        type: 'tool_result',
        tool_use_id: b.tool_use_id,
        content: texte,
        ...(liste.length ? {} : { is_error: true }),
      };
    });
}

/**
 * @param {{ prompt: string | AsyncIterable<any>, options?: Record<string, any> }} p
 */
export function query({ prompt, options = {} }) {
  const o = options;
  const arret = o.abortController ?? new AbortController();
  const signal = arret.signal;
  let modePermission = o.permissionMode || 'default';

  async function* executer() {
    const debut = Date.now();
    const cwd = path.resolve(o.cwd || process.cwd());
    const dossiers = [cwd, ...(o.additionalDirectories ?? []).map((d) => path.resolve(d))];
    const dossierSessions =
      o.sessionsDir ||
      (o.env ?? process.env).SIX_SDK_DIR ||
      (o.env ?? process.env).CLAUDE_CONFIG_DIR ||
      path.join(os.homedir(), '.six-sdk');
    const ancienne = o.resume ? await lireSession(dossierSessions, o.resume) : null;
    const sessionId = ancienne?.id || o.sessionId || randomUUID();
    const messages = ancienne?.messages ?? [];
    const fournisseur = choisirFournisseur(o);
    const modele = o.model || fournisseur.modeleParDefaut || 'claude-sonnet-5-5';
    const corps = [...outilsRetenus(o), ...outilsDesServeurs(o.mcpServers)];
    const parNom = new Map(corps.map((t) => [t.nom, t]));
    const etat = { lus: new Map(), todos: [], toujours: new Set() };
    const ctxOutils = { cwd, signal, etat, env: { ...process.env, ...(o.env ?? {}) } };
    const systeme = consigneDeBase(o.systemPrompt, {
      cwd,
      dossiers,
      outils: corps.map((t) => t.nom),
    });
    const maxTours = Number(o.maxTurns) || 100;
    const total = {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    };
    let cout = 0;
    let tours = 0;

    yield {
      type: 'system',
      subtype: 'init',
      session_id: sessionId,
      uuid: randomUUID(),
      cwd,
      model: modele,
      tools: corps.map((t) => t.nom),
      mcp_servers: Object.keys(o.mcpServers ?? {}).map((name) => ({ name, status: 'connected' })),
      permissionMode: modePermission,
      apiKeySource: 'none',
      fournisseur: fournisseur.nom,
    };

    /** Accord pour un appel d'outil, selon le mode et la réponse de l'application (canUseTool). */
    async function accord(outil, entree) {
      if (outil.lecture) return { ok: true, entree };
      if (modePermission === 'plan')
        return {
          ok: false,
          message:
            'Mode plan : rien ne se modifie. Présente ton plan ; la personne choisira ensuite.',
        };
      const fichier = OUTILS_FICHIER.has(outil.nom) ? String(entree.file_path ?? '') : '';
      const horsDossier = fichier && !dansLesDossiers(fichier, dossiers);
      if (modePermission === 'bypassPermissions') return { ok: true, entree };
      if (etat.toujours.has(outil.nom) && !horsDossier) return { ok: true, entree };
      if (modePermission === 'acceptEdits' && fichier && !horsDossier) return { ok: true, entree };
      if (typeof o.canUseTool !== 'function')
        return {
          ok: false,
          message: `${outil.nom} demande un accord, et aucune façon de le demander n'est prévue.`,
        };
      let ecouteArret;
      const arrete = new Promise((_, rejeter) => {
        ecouteArret = addAbortListener(signal, () => rejeter(new Error('Tâche arrêtée.')));
      });
      let r;
      try {
        r = await Promise.race([
          arrete,
          Promise.resolve().then(() =>
            o.canUseTool(outil.nom, entree, {
              signal,
              ...(horsDossier ? { blockedPath: fichier } : {}),
              suggestions: [
                {
                  type: 'addRules',
                  rules: [{ toolName: outil.nom }],
                  behavior: 'allow',
                  destination: 'session',
                },
              ],
            }),
          ),
        ]);
      } finally {
        ecouteArret[Symbol.dispose]();
      }
      if (r?.behavior === 'allow') {
        if (Array.isArray(r.updatedPermissions) && r.updatedPermissions.length)
          etat.toujours.add(outil.nom);
        return { ok: true, entree: r.updatedInput ?? entree };
      }
      return { ok: false, message: r?.message || 'Refusé.' };
    }

    /** Messages arrivés en plein travail (option messagesArrives), en blocs prêts pour l'IA. */
    const prendreArrivees = () => {
      let recus;
      try {
        recus = typeof o.messagesArrives === 'function' ? o.messagesArrives() || [] : [];
      } catch {
        recus = [];
      }
      if (!recus.length) return [];
      return blocsArrivee(recus);
    };

    async function* tour(contenuPersonne) {
      // Réflexion des échanges précédents : jamais renvoyée. L'API la lie aux consignes du moment où elle a été
      // écrite ; elles changent d'un message à l'autre (date, dossier…) et tout l'envoi était refusé (« Invalid
      // signature in thinking block », 13/12). Seule la réflexion de l'échange en cours repart avec ses outils.
      oterReflexion(messages);
      messages.push({ role: 'user', content: contenuPersonne });
      let reflexionRetiree = false;
      let dernierTexte = '';
      let dernierUsage = null;
      let relance = false;
      for (;;) {
        if (signal.aborted) throw new Error('Tâche arrêtée.');
        if (tours >= maxTours) {
          yield resultat('error_max_turns', dernierTexte, [`${maxTours} étapes atteintes.`]);
          return;
        }
        if (o.maxBudgetUsd && cout >= o.maxBudgetUsd) {
          yield resultat('error_max_budget_usd', dernierTexte, [
            `Budget de ${o.maxBudgetUsd} $ atteint.`,
          ]);
          return;
        }
        // Messages de la personne arrivés pendant le travail (13/12) : lus entre deux étapes,
        // ajoutés aux résultats d'outils, sans arrêter ni recommencer la tâche.
        if (tours > 0) {
          const arrives = prendreArrivees();
          if (arrives.length) {
            const dernier = messages.at(-1);
            if (dernier?.role === 'user' && Array.isArray(dernier.content))
              dernier.content.push(...arrives);
            else messages.push({ role: 'user', content: arrives });
          }
        }
        tours++;
        const contexte = dernierUsage
          ? (dernierUsage.input_tokens ?? 0) +
            (dernierUsage.cache_read_input_tokens ?? 0) +
            (dernierUsage.cache_creation_input_tokens ?? 0)
          : 0;
        // Allègement des vieux résultats : seulement pour les cerveaux à petit contexte (format OpenAI). Claude a
        // 1 M de jetons et vérifie que l'historique n'est pas réécrit (réflexion conservée) : on n'y touche pas.
        // Images d'outils encore à la forme MCP (sessions enregistrées avant la conversion) : réparées sur place,
        // sinon chaque nouvel essai est refusé par l'API (« image.source: Field required »).
        for (const m of messages)
          if (m.role === 'user' && Array.isArray(m.content))
            for (const b of m.content)
              if (b?.type === 'tool_result' && Array.isArray(b.content))
                b.content = versBlocs(b.content);
        const envoyes =
          fournisseur.format !== 'anthropic' && contexte > (Number(o.contexteMax) || 150_000)
            ? alleger(messages)
            : messages;
        const appel = () =>
          fournisseur.appeler({
            modele,
            systeme,
            messages: envoyes,
            outils: corps,
            maxTokens: Number(o.maxTokens) || 16_000,
            signal,
            effort: o.effort,
          });
        let r;
        try {
          r = await appel();
        } catch (e) {
          // Réflexion refusée malgré tout : retirée partout, un seul nouvel essai.
          if (reflexionRetiree || !/signature|thinking/i.test(String(e?.message))) throw e;
          reflexionRetiree = true;
          oterReflexion(messages);
          r = await appel();
        }
        dernierUsage = r.usage;
        for (const k of Object.keys(total)) total[k] += Number(r.usage?.[k]) || 0;
        cout += coutEstime(r.modele || modele, r.usage, o.prix);
        // Réflexion propre à un cerveau (format OpenAI) : montrée, mais jamais renvoyée telle quelle.
        const garde = r.contenu.filter((b) => !b.interne);
        messages.push({ role: 'assistant', content: garde });
        yield {
          type: 'assistant',
          uuid: randomUUID(),
          session_id: sessionId,
          parent_tool_use_id: null,
          message: {
            id: r.id,
            type: 'message',
            role: 'assistant',
            model: r.modele || modele,
            content: r.contenu.map(versAffichage),
            stop_reason: r.arret,
            usage: r.usage,
          },
        };
        const texte = texteFinal(r.contenu);
        if (texte) dernierTexte = texte;
        // Recherches faites par le serveur d'Anthropic : montrées comme un outil « WebSearch » et son résultat.
        const recherches = resultatsServeur(r.contenu);
        if (recherches.length)
          yield {
            type: 'user',
            uuid: randomUUID(),
            session_id: sessionId,
            parent_tool_use_id: null,
            message: { role: 'user', content: recherches },
          };
        const appels = r.contenu.filter((b) => b.type === 'tool_use');
        // Réponse mise en pause par le serveur (longue recherche) : on la relance telle quelle.
        if (!appels.length && r.arret === 'pause_turn') {
          tours--;
          continue;
        }
        if (!appels.length) {
          // Un message arrivé pendant la dernière réponse : Six le traite avant de rendre la main.
          const tardifs = prendreArrivees();
          if (tardifs.length) {
            messages.push({ role: 'user', content: tardifs });
            continue;
          }
          // Fin sans un mot (certains cerveaux ne font que réfléchir) : on lui demande une fois sa réponse finale.
          if (!texte && !relance && tours > 1) {
            relance = true;
            messages.push({
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Donne maintenant ta réponse finale à la personne, en une ou deux phrases.',
                },
              ],
            });
            continue;
          }
          if (r.arret === 'max_tokens') {
            messages.push({
              role: 'user',
              content: [{ type: 'text', text: 'Continue exactement où tu t’es arrêté.' }],
            });
            continue;
          }
          yield resultat('success', dernierTexte);
          return;
        }
        const resultats = [];
        for (const a of appels) {
          if (signal.aborted) throw new Error('Tâche arrêtée.');
          const outil = parNom.get(a.name);
          let r2;
          if (!outil) r2 = { contenu: `Outil inconnu : ${a.name}`, erreur: true };
          else {
            const ac = await accord(outil, a.input ?? {});
            if (signal.aborted) throw new Error('Tâche arrêtée.');
            if (!ac.ok) r2 = { contenu: ac.message, erreur: true };
            else {
              try {
                r2 = await outil.executer(ac.entree, ctxOutils);
              } catch (e) {
                r2 = { contenu: e instanceof Error ? e.message : String(e), erreur: true };
              }
            }
          }
          if (signal.aborted) throw new Error('Tâche arrêtée.');
          resultats.push({
            type: 'tool_result',
            tool_use_id: a.id,
            content: typeof r2.contenu === 'string' ? r2.contenu : r2.contenu,
            ...(r2.erreur ? { is_error: true } : {}),
          });
        }
        messages.push({ role: 'user', content: resultats });
        yield {
          type: 'user',
          uuid: randomUUID(),
          session_id: sessionId,
          parent_tool_use_id: null,
          message: { role: 'user', content: resultats },
        };
        await ecrireSession(dossierSessions, { id: sessionId, cwd, modele, messages }).catch(
          () => {},
        );
      }
    }

    function resultat(subtype, texte, erreurs) {
      return {
        type: 'result',
        subtype,
        is_error: subtype !== 'success',
        duration_ms: Date.now() - debut,
        num_turns: tours,
        result: texte,
        session_id: sessionId,
        uuid: randomUUID(),
        total_cost_usd: Math.round(cout * 1e6) / 1e6,
        usage: { ...total },
        modelUsage: { [modele]: { ...total, costUSD: cout } },
        permission_denials: [],
        ...(erreurs ? { errors: erreurs } : {}),
      };
    }

    const versContenu = (m) =>
      typeof m === 'string'
        ? [{ type: 'text', text: m }]
        : Array.isArray(m)
          ? m
          : [{ type: 'text', text: String(m ?? '') }];

    try {
      if (typeof prompt === 'string') yield* tour(versContenu(prompt));
      else
        for await (const m of prompt) {
          if (m?.type !== 'user') continue;
          yield* tour(versContenu(m.message?.content));
        }
    } catch (e) {
      if (signal.aborted) {
        const dernier = messages.at(-1);
        if (dernier?.role === 'assistant') {
          const interrompus = dernier.content
            .filter((b) => b.type === 'tool_use')
            .map((b) => ({
              type: 'tool_result',
              tool_use_id: b.id,
              content: 'Résultat indisponible après l’arrêt de la tâche.',
              is_error: true,
            }));
          if (interrompus.length) messages.push({ role: 'user', content: interrompus });
        }
        throw e;
      }
      yield resultat('error_during_execution', '', [e instanceof Error ? e.message : String(e)]);
    } finally {
      await ecrireSession(dossierSessions, { id: sessionId, cwd, modele, messages }).catch(
        () => {},
      );
    }
  }

  const gen = executer();
  return Object.assign(gen, {
    /** Arrête la tâche en cours (commande lancée comprise). */
    async interrupt() {
      arret.abort();
    },
    async setPermissionMode(mode) {
      modePermission = mode;
    },
  });
}

/** Retire la réflexion (blocs thinking) des réponses déjà enregistrées, sur place. */
export function oterReflexion(messages) {
  for (const m of messages) {
    if (m.role !== 'assistant' || !Array.isArray(m.content)) continue;
    const reste = m.content.filter(
      (b) => b?.type !== 'thinking' && b?.type !== 'redacted_thinking',
    );
    if (reste.length === m.content.length) continue;
    m.content = reste.length ? reste : [{ type: 'text', text: '…' }];
  }
}

/**
 * Ce que l'IA reçoit quand des messages arrivent en plein travail : même consigne que l'agent en ligne de Six
 * (apps/web/lib/agent/messages-arrives.ts), puis les photos jointes.
 * @param {{ texte?: string, images?: { type: string, data: string }[] }[]} recus
 */
export function blocsArrivee(recus) {
  const lignes = recus.map((m) => {
    const n = m.images?.length ?? 0;
    const photos = n
      ? ` (avec ${n === 1 ? 'une photo jointe' : `${n} photos jointes`}, ci-dessous)`
      : '';
    return (m.texte || 'Regarde ceci') + photos;
  });
  const liste =
    lignes.length === 1
      ? `« ${lignes[0]} »`
      : lignes.map((l, i) => `${i + 1}. « ${l} »`).join('\n');
  const texte =
    `Pendant que tu travaillais, la personne a envoyé ${lignes.length === 1 ? 'un message' : `${lignes.length} messages`} :\n${liste}\n\n` +
    "Ne t'arrête pas et n'oublie pas ce que tu faisais. Décide : si ça complète ou précise la tâche en cours, tiens-en " +
    "compte dans les étapes qui restent ; si ça la corrige ou l'annule, suis le plus récent ; si c'est une nouvelle " +
    'demande, ajoute-la comme nouvelle étape à ton plan (planifier, avec les étapes faites, restantes et la nouvelle). Puis continue.';
  const images = recus.flatMap((m) => m.images ?? []).slice(0, 8);
  return [
    { type: 'text', text: texte },
    ...images.map((i) => ({
      type: 'image',
      source: {
        type: 'base64',
        media_type: i.type === 'image/png' ? 'image/png' : 'image/jpeg',
        data: i.data,
      },
    })),
  ];
}
