/**
 * La boucle d'agent : le cerveau répond ou demande des outils, le corps les exécute (avec l'accord voulu), les
 * résultats repartent au cerveau, jusqu'à la réponse finale. Messages émis au même format que le SDK de Claude.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { outilsRetenus } from './outils/index.js';
import { outilsDesServeurs } from './outils-perso.js';
import { fournisseurAnthropic } from './fournisseurs/anthropic.js';
import { fournisseurOpenAI } from './fournisseurs/openai.js';
import { lireSession, ecrireSession } from './sessions.js';
import { consigneDeBase } from './consigne.js';
import { coutEstime } from './prix.js';

const OUTILS_FICHIER = new Set(['Write', 'Edit']);

function choisirFournisseur(o) {
  if (
    o.fournisseur &&
    typeof o.fournisseur === 'object' &&
    typeof o.fournisseur.appeler === 'function'
  )
    return o.fournisseur;
  const env = o.env ?? process.env;
  const nom = o.fournisseur || env.SIX_FOURNISSEUR || 'anthropic';
  if (nom === 'openai')
    return fournisseurOpenAI({
      baseUrl: o.baseUrl || env.OPENAI_BASE_URL,
      cle: o.cle || env.OPENAI_API_KEY,
    });
  return fournisseurAnthropic({
    baseUrl: o.baseUrl || env.ANTHROPIC_BASE_URL,
    cle: o.cle || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY,
  });
}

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
    const modele = o.model || (fournisseur.nom === 'openai' ? 'gpt-4.1' : 'claude-sonnet-5-5');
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
      const r = await o.canUseTool(outil.nom, entree, {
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
      });
      if (r?.behavior === 'allow') {
        if (Array.isArray(r.updatedPermissions) && r.updatedPermissions.length)
          etat.toujours.add(outil.nom);
        return { ok: true, entree: r.updatedInput ?? entree };
      }
      return { ok: false, message: r?.message || 'Refusé.' };
    }

    async function* tour(contenuPersonne) {
      messages.push({ role: 'user', content: contenuPersonne });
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
        tours++;
        const contexte = dernierUsage
          ? (dernierUsage.input_tokens ?? 0) +
            (dernierUsage.cache_read_input_tokens ?? 0) +
            (dernierUsage.cache_creation_input_tokens ?? 0)
          : 0;
        const envoyes =
          contexte > (Number(o.contexteMax) || 150_000) ? alleger(messages) : messages;
        const r = await fournisseur.appeler({
          modele,
          systeme,
          messages: envoyes,
          outils: corps,
          maxTokens: Number(o.maxTokens) || 16_000,
          signal,
          effort: o.effort,
        });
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
            content: r.contenu,
            stop_reason: r.arret,
            usage: r.usage,
          },
        };
        const texte = texteFinal(r.contenu);
        if (texte) dernierTexte = texte;
        const appels = r.contenu.filter((b) => b.type === 'tool_use');
        if (!appels.length) {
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
          const outil = parNom.get(a.name);
          let r2;
          if (!outil) r2 = { contenu: `Outil inconnu : ${a.name}`, erreur: true };
          else {
            const ac = await accord(outil, a.input ?? {});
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
      if (signal.aborted) throw e;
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
