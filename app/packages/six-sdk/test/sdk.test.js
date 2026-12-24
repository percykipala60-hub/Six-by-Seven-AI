import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { query, tool, createSdkMcpServer } from '../src/index.js';
import { versOpenAI, depuisOpenAI } from '../src/fournisseurs/openai.js';
import { globVersRegex } from '../src/outils/fichiers.js';
import { alleger } from '../src/query.js';
import { versBlocs } from '../src/outils-perso.js';
import { avecReessais, ErreurFournisseur } from '../src/fournisseurs/commun.js';
import { fournisseurAnthropic } from '../src/fournisseurs/anthropic.js';

test('annuler une attente fournisseur évite tout nouvel appel', async () => {
  const controle = new AbortController();
  let appels = 0;
  const resultat = avecReessais(async () => {
    appels++;
    throw new ErreurFournisseur(429, 'Débit limité', '12');
  }, controle.signal);
  await Promise.resolve();
  controle.abort();
  await assert.rejects(resultat, { name: 'AbortError' });
  assert.equal(appels, 1);
  assert.equal(new ErreurFournisseur(429, 'Débit limité', '12').attenteMs, 12_000);
});

/** Cerveau simulé : rejoue une suite de réponses et garde ce qu'il a reçu. */
function cerveau(reponses) {
  const recus = [];
  let i = 0;
  return {
    nom: 'simule',
    recus,
    async appeler(d) {
      recus.push(structuredClone(d.messages));
      const r = reponses[i++];
      if (!r) throw new Error('plus de réponses');
      const contenu = typeof r === 'function' ? r(d) : r;
      return {
        id: `m${i}`,
        contenu,
        usage: { input_tokens: 100, output_tokens: 10 },
        arret: contenu.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn',
        modele: 'simule-1',
      };
    },
  };
}
const appel = (id, name, input) => ({ type: 'tool_use', id, name, input });
const texte = (t) => ({ type: 'text', text: t });

async function dossierTemp() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'six-sdk-'));
}
async function tout(q) {
  const l = [];
  for await (const m of q) l.push(m);
  return l;
}

test('boucle complète : écrire, lire, modifier, puis répondre (messages au format du SDK de Claude)', async () => {
  const d = await dossierTemp();
  const f = path.join(d, 'note.txt');
  const c = cerveau([
    [
      texte('Je crée le fichier.'),
      appel('a1', 'Write', { file_path: f, content: 'bonjour monde\n' }),
    ],
    [appel('a2', 'Read', { file_path: f })],
    [appel('a3', 'Edit', { file_path: f, old_string: 'monde', new_string: 'Six' })],
    [texte('C’est fait : note.txt dit « bonjour Six ».')],
  ]);
  const ms = await tout(
    query({
      prompt: 'Écris bonjour',
      options: { cwd: d, fournisseur: c, permissionMode: 'acceptEdits', sessionsDir: d },
    }),
  );
  assert.equal(await fs.readFile(f, 'utf8'), 'bonjour Six\n');
  assert.equal(ms[0].type, 'system');
  assert.equal(ms[0].subtype, 'init');
  assert.ok(ms[0].session_id);
  assert.ok(ms[0].tools.includes('Read'));
  const fin = ms.at(-1);
  assert.equal(fin.type, 'result');
  assert.equal(fin.subtype, 'success');
  assert.equal(fin.result, 'C’est fait : note.txt dit « bonjour Six ».');
  assert.equal(fin.num_turns, 4);
  assert.equal(fin.usage.input_tokens, 400);
  const resultats = ms.filter((m) => m.type === 'user').flatMap((m) => m.message.content);
  assert.equal(resultats.length, 3);
  assert.ok(resultats.every((r) => r.type === 'tool_result' && !r.is_error));
  assert.match(String(resultats[1].content), /1\tbonjour monde/);
});

test('Edit refusé sans lecture préalable, et old_string non unique', async () => {
  const d = await dossierTemp();
  const f = path.join(d, 'a.txt');
  await fs.writeFile(f, 'x x');
  const c = cerveau([
    [appel('a1', 'Edit', { file_path: f, old_string: 'x', new_string: 'y' })],
    [appel('a2', 'Read', { file_path: f })],
    [appel('a3', 'Edit', { file_path: f, old_string: 'x', new_string: 'y' })],
    [texte('ok')],
  ]);
  const ms = await tout(
    query({
      prompt: 'p',
      options: { cwd: d, fournisseur: c, permissionMode: 'acceptEdits', sessionsDir: d },
    }),
  );
  const r = ms.filter((m) => m.type === 'user').flatMap((m) => m.message.content);
  assert.ok(r[0].is_error && /Lis d'abord/.test(r[0].content));
  assert.ok(r[2].is_error && /2 fois/.test(r[2].content));
  assert.equal(await fs.readFile(f, 'utf8'), 'x x');
});

test('accords : mode plan, hors du dossier (blockedPath), refus, « toujours »', async () => {
  const d = await dossierTemp();
  const ailleurs = await dossierTemp();
  // Mode plan : rien ne s'écrit.
  let c = cerveau([
    [appel('a1', 'Write', { file_path: path.join(d, 'p.txt'), content: 'x' })],
    [texte('plan')],
  ]);
  let ms = await tout(
    query({
      prompt: 'p',
      options: { cwd: d, fournisseur: c, permissionMode: 'plan', sessionsDir: d },
    }),
  );
  assert.match(ms.find((m) => m.type === 'user').message.content[0].content, /Mode plan/);
  // Hors du dossier : l'application est consultée avec blockedPath, et refuse.
  const vus = [];
  c = cerveau([
    [appel('a1', 'Write', { file_path: path.join(ailleurs, 'h.txt'), content: 'x' })],
    [texte('fin')],
  ]);
  ms = await tout(
    query({
      prompt: 'p',
      options: {
        cwd: d,
        fournisseur: c,
        permissionMode: 'acceptEdits',
        sessionsDir: d,
        canUseTool: async (nom, entree, opt) => {
          vus.push({ nom, bloque: opt.blockedPath });
          return { behavior: 'deny', message: 'non merci' };
        },
      },
    }),
  );
  assert.deepEqual(vus, [{ nom: 'Write', bloque: path.join(ailleurs, 'h.txt') }]);
  assert.equal(ms.find((m) => m.type === 'user').message.content[0].content, 'non merci');
  // « Toujours » : la deuxième commande ne redemande pas.
  let demandes = 0;
  c = cerveau([
    [
      appel('a1', 'PowerShell', { command: 'echo un' }),
      appel('a0', 'Bash', { command: 'echo un' }),
    ],
    [appel('a2', 'PowerShell', { command: 'echo deux' })],
    [texte('fin')],
  ]);
  await tout(
    query({
      prompt: 'p',
      options: {
        cwd: d,
        fournisseur: c,
        sessionsDir: d,
        tools: ['PowerShell'],
        canUseTool: async (nom, entree, opt) => {
          demandes++;
          return { behavior: 'allow', updatedInput: entree, updatedPermissions: opt.suggestions };
        },
      },
    }),
  );
  if (process.platform === 'win32') assert.equal(demandes, 1);
});

test(
  'interrompre une demande d’accord empêche une réponse tardive de lancer l’outil',
  { timeout: 5000 },
  async () => {
    const cwd = await dossierTemp();
    const fichier = path.join(cwd, 'note.txt');
    let signalerLaDemande;
    const demande = new Promise((resolve) => {
      signalerLaDemande = resolve;
    });
    let autoriser;
    const reponse = new Promise((resolve) => {
      autoriser = resolve;
    });
    const q = query({
      prompt: 'Créer la note',
      options: {
        cwd,
        sessionId: 'accord-interrompu',
        sessionsDir: cwd,
        fournisseur: cerveau([[appel('a1', 'Write', { file_path: fichier, content: 'bonjour' })]]),
        canUseTool() {
          signalerLaDemande();
          return reponse;
        },
      },
    });

    const execution = tout(q);
    const interrompue = assert.rejects(execution, /Tâche arrêtée/);
    await demande;
    await q.interrupt();
    await interrompue;
    autoriser({ behavior: 'allow' });
    await assert.rejects(fs.access(fichier), { code: 'ENOENT' });
    const session = JSON.parse(
      await fs.readFile(path.join(cwd, 'sessions-six', 'accord-interrompu.json'), 'utf8'),
    );
    const [resultat] = session.messages.at(-1).content;
    assert.equal(resultat.tool_use_id, 'a1');
    assert.equal(resultat.is_error, true);
  },
);

test(
  'commande PowerShell : sortie, code de sortie, arrêt de la tâche',
  { skip: process.platform !== 'win32' },
  async () => {
    const d = await dossierTemp();
    const c = cerveau([
      [appel('a1', 'PowerShell', { command: "Write-Output 'Données é'; exit 3" })],
      [texte('fin')],
    ]);
    const ms = await tout(
      query({
        prompt: 'p',
        options: { cwd: d, fournisseur: c, permissionMode: 'bypassPermissions', sessionsDir: d },
      }),
    );
    const r = ms.find((m) => m.type === 'user').message.content[0];
    assert.ok(r.is_error);
    assert.match(r.content, /Données é/);
    assert.match(r.content, /code de sortie 3/);
    // Arrêt : une longue commande est coupée tout de suite.
    const arret = new AbortController();
    const c2 = cerveau([
      [appel('a1', 'PowerShell', { command: 'Start-Sleep -Seconds 60' })],
      [texte('fin')],
    ]);
    const t0 = Date.now();
    setTimeout(() => arret.abort(), 1500);
    await assert.rejects(
      tout(
        query({
          prompt: 'p',
          options: {
            cwd: d,
            fournisseur: c2,
            permissionMode: 'bypassPermissions',
            abortController: arret,
            sessionsDir: d,
          },
        }),
      ),
    );
    assert.ok(Date.now() - t0 < 15_000);
  },
);

test('outil de l’application (tool + createSdkMcpServer, schéma zod) et validation', async () => {
  const d = await dossierTemp();
  const recu = [];
  const serveur = createSdkMcpServer({
    name: 'six',
    tools: [
      tool(
        'ordinateur',
        'Pilote l’ordinateur',
        { action: z.enum(['capture', 'cliquer']), x: z.number().optional() },
        async (a) => {
          recu.push(a);
          return { content: [{ type: 'text', text: `fait : ${a.action}` }] };
        },
      ),
    ],
  });
  const c = cerveau([
    (dd) => {
      const t = dd.outils.find((o) => o.nom === 'mcp__six__ordinateur');
      assert.ok(t);
      assert.deepEqual(t.schema.properties.action.enum, ['capture', 'cliquer']);
      return [
        appel('a1', 'mcp__six__ordinateur', { action: 'voler' }),
        appel('a2', 'mcp__six__ordinateur', { action: 'capture' }),
      ];
    },
    [texte('fin')],
  ]);
  const ms = await tout(
    query({
      prompt: 'p',
      options: {
        cwd: d,
        fournisseur: c,
        sessionsDir: d,
        mcpServers: { six: serveur },
        canUseTool: async (n, e) => ({ behavior: 'allow', updatedInput: e }),
      },
    }),
  );
  const r = ms.find((m) => m.type === 'user').message.content;
  assert.ok(r[0].is_error);
  assert.deepEqual(r[1].content, [{ type: 'text', text: 'fait : capture' }]);
  assert.deepEqual(recu, [{ action: 'capture' }]);
});

test('reprise de session (resume) : la conversation continue', async () => {
  const d = await dossierTemp();
  const c1 = cerveau([[texte('Je retiens : bleu.')]]);
  const ms1 = await tout(
    query({ prompt: 'Ma couleur est bleu', options: { cwd: d, fournisseur: c1, sessionsDir: d } }),
  );
  const id = ms1[0].session_id;
  const c2 = cerveau([[texte('Bleu.')]]);
  const ms2 = await tout(
    query({
      prompt: 'Quelle couleur ?',
      options: { cwd: d, fournisseur: c2, sessionsDir: d, resume: id },
    }),
  );
  assert.equal(ms2[0].session_id, id);
  assert.equal(c2.recus[0].length, 3); // question 1, réponse 1, question 2
});

test('plafonds : nombre d’étapes et budget', async () => {
  const d = await dossierTemp();
  const boucle = () => [appel(`a${Math.random()}`, 'Glob', { pattern: '*' })];
  let ms = await tout(
    query({
      prompt: 'p',
      options: {
        cwd: d,
        fournisseur: cerveau([boucle, boucle, boucle]),
        maxTurns: 2,
        sessionsDir: d,
      },
    }),
  );
  assert.equal(ms.at(-1).subtype, 'error_max_turns');
  ms = await tout(
    query({
      prompt: 'p',
      options: {
        cwd: d,
        fournisseur: cerveau([boucle, boucle]),
        maxBudgetUsd: 0.0001,
        prix: { entree: 10, sortie: 10 },
        sessionsDir: d,
      },
    }),
  );
  assert.equal(ms.at(-1).subtype, 'error_max_budget_usd');
});

test('format OpenAI : conversation traduite à l’aller et au retour', () => {
  const m = versOpenAI('consigne', [
    { role: 'user', content: [texte('fais-le')] },
    {
      role: 'assistant',
      content: [texte('je lis'), appel('c1', 'Read', { file_path: 'C:\\a.txt' })],
    },
    {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'c1',
          content: [{ type: 'image', source: { media_type: 'image/png', data: 'AAA' } }],
        },
      ],
    },
  ]);
  assert.equal(m[0].role, 'system');
  assert.equal(m[2].tool_calls[0].function.name, 'Read');
  assert.equal(m[3].role, 'tool');
  assert.equal(m[3].tool_call_id, 'c1');
  assert.equal(m[4].role, 'user');
  assert.equal(m[4].content[0].type, 'image_url');
  const r = depuisOpenAI({
    choices: [
      {
        message: {
          content: 'ok',
          tool_calls: [{ id: 'x', function: { name: 'Glob', arguments: '{"pattern":"*.md"}' } }],
        },
        finish_reason: 'tool_calls',
      },
    ],
    usage: { prompt_tokens: 5, completion_tokens: 2 },
  });
  assert.equal(r.arret, 'tool_use');
  assert.deepEqual(r.contenu[1], {
    type: 'tool_use',
    id: 'x',
    name: 'Glob',
    input: { pattern: '*.md' },
  });
});

test('glob et allègement des longues conversations', () => {
  assert.ok(globVersRegex('**/*.docx').test('a/b/c.docx'));
  assert.ok(globVersRegex('**/*.docx').test('c.docx'));
  assert.ok(globVersRegex('src/*.{js,ts}').test('src/x.ts'));
  assert.ok(!globVersRegex('src/*.js').test('src/a/x.js'));
  const long = 'x'.repeat(2000);
  const ms = [
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: '1', content: long }] },
    ...Array.from({ length: 8 }, () => ({ role: 'assistant', content: [texte('.')] })),
  ];
  const a = alleger(ms);
  assert.ok(a[0].content[0].content.length < 500);
  assert.equal(ms[0].content[0].content.length, 2000);
});

test('fin sans texte : le cerveau est relancé une fois pour sa réponse finale', async () => {
  const d = await dossierTemp();
  const c = cerveau([
    [texte('Je commence.'), appel('a1', 'Glob', { pattern: '*' })],
    [{ type: 'thinking', thinking: 'fini' }],
    [texte('Il n’y a aucun fichier.')],
  ]);
  const ms = await tout(
    query({ prompt: 'p', options: { cwd: d, fournisseur: c, sessionsDir: d } }),
  );
  assert.equal(ms.at(-1).result, 'Il n’y a aucun fichier.');
});

test('recherche du serveur d’Anthropic : montrée comme WebSearch, pause relancée', async () => {
  const d = await dossierTemp();
  const c = cerveau([
    [
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'Six' } },
      {
        type: 'web_search_tool_result',
        tool_use_id: 's1',
        content: [{ type: 'web_search_result', title: 'Six', url: 'https://exemple.org' }],
      },
    ],
    [texte('Trouvé.')],
  ]);
  const premier = c.appeler;
  let n = 0;
  c.appeler = async (x) => {
    const r = await premier(x);
    if (n++ === 0) r.arret = 'pause_turn';
    return r;
  };
  const ms = await tout(
    query({ prompt: 'p', options: { cwd: d, fournisseur: c, sessionsDir: d } }),
  );
  const a = ms.find((m) => m.type === 'assistant');
  assert.deepEqual(a.message.content[0], {
    type: 'tool_use',
    id: 's1',
    name: 'WebSearch',
    input: { query: 'Six' },
  });
  const u = ms.find((m) => m.type === 'user');
  assert.match(u.message.content[0].content, /exemple\.org/);
  assert.equal(ms.at(-1).result, 'Trouvé.');
  // La conversation renvoyée garde les blocs d'origine du serveur.
  assert.equal(c.recus[1][1].content[0].type, 'server_tool_use');
});

test('WebSearch pour les autres cerveaux : lecture des résultats', async () => {
  const { lireResultatsDdg } = await import('../src/outils/commandes.js');
  const html =
    '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.org%2Fx&amp;rut=1">Titre d&#x27;essai</a> <a class="result__snippet" href="#">Un <b>extrait</b></a>';
  assert.deepEqual(lireResultatsDdg(html), [
    { titre: "Titre d'essai", adresse: 'https://a.org/x', extrait: 'Un extrait' },
  ]);
});

test('fournisseurs à clé API par leur nom (OpenAI, Gemini, Mistral, DeepSeek, Grok, Groq, OpenRouter…)', async () => {
  const { choisirFournisseur, FOURNISSEURS } = await import('../src/index.js');
  for (const nom of [
    'openai',
    'gemini',
    'mistral',
    'deepseek',
    'xai',
    'groq',
    'openrouter',
    'together',
    'ollama',
    'anthropic',
  ])
    assert.ok(FOURNISSEURS[nom], nom);
  // La requête part à la bonne adresse, avec la clé lue dans l'environnement.
  const vues = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    vues.push({ url: String(url), auth: init.headers.authorization });
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
        usage: {},
      }),
      { status: 200 },
    );
  };
  try {
    const f = choisirFournisseur({ fournisseur: 'gemini', env: { GEMINI_API_KEY: 'cle-essai' } });
    assert.equal(f.format, 'openai');
    const d = await dossierTemp();
    const ms = await tout(
      query({
        prompt: 'p',
        options: {
          cwd: d,
          sessionsDir: d,
          fournisseur: 'mistral',
          env: { MISTRAL_API_KEY: 'cle-m' },
        },
      }),
    );
    assert.equal(ms.at(-1).result, 'ok');
    assert.equal(vues[0].url, 'https://api.mistral.ai/v1/chat/completions');
    assert.equal(vues[0].auth, 'Bearer cle-m');
    assert.throws(() => choisirFournisseur({ fournisseur: 'inconnu' }), /Fournisseur inconnu/);
  } finally {
    globalThis.fetch = avant;
  }
});

test('image rendue par un outil de l’application (forme MCP) convertie pour l’API', () => {
  assert.deepEqual(
    versBlocs([
      { type: 'image', data: 'QUJD', mimeType: 'image/jpeg' },
      { type: 'text', text: 'ok' },
    ]),
    [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } },
      { type: 'text', text: 'ok' },
    ],
  );
  const deja = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A' } };
  assert.deepEqual(versBlocs([deja]), [deja]);
});

test('la réflexion des échanges précédents n’est jamais renvoyée', async () => {
  const { oterReflexion } = await import('../src/query.js');
  const messages = [
    { role: 'user', content: [{ type: 'text', text: 'ouvre le drone' }] },
    {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: '…', signature: 'abc' },
        { type: 'text', text: 'Ouvert.' },
      ],
    },
    { role: 'assistant', content: [{ type: 'redacted_thinking', data: 'x' }] },
  ];
  oterReflexion(messages);
  assert.deepEqual(messages[1].content, [{ type: 'text', text: 'Ouvert.' }]);
  assert.deepEqual(messages[2].content, [{ type: 'text', text: '…' }]);
});

test('un message envoyé pendant le travail est lu entre deux étapes, sans arrêter la tâche', async () => {
  const d = await dossierTemp();
  const f = path.join(d, 'drone.txt');
  const arrivees = [];
  const c = cerveau([
    [texte('Je commence le S500.'), appel('a1', 'Write', { file_path: f, content: 'S500' })],
    [appel('a2', 'Write', { file_path: f, content: 'F450' })],
    [texte('Fait : F450.')],
  ]);
  // Le message arrive pendant la première étape.
  const premier = c.appeler.bind(c);
  let n = 0;
  c.appeler = async (x) => {
    const r = await premier(x);
    if (n++ === 0) arrivees.push({ texte: 'non, un DJI F450' });
    return r;
  };
  const ms = await tout(
    query({
      prompt: 'Fais-moi un drone S500',
      options: {
        cwd: d,
        fournisseur: c,
        permissionMode: 'acceptEdits',
        sessionsDir: d,
        messagesArrives: () => arrivees.splice(0),
      },
    }),
  );
  // Deuxième appel : résultat de l'outil, puis le message de la personne dans le même tour.
  const envoye = c.recus[1].at(-1);
  assert.equal(envoye.role, 'user');
  assert.equal(envoye.content[0].type, 'tool_result');
  assert.match(envoye.content[1].text, /non, un DJI F450/);
  assert.equal(ms.at(-1).subtype, 'success');
  assert.equal(await fs.readFile(f, 'utf8'), 'F450');
});

test('un message arrivé pendant la réponse finale est traité avant de rendre la main', async () => {
  const d = await dossierTemp();
  const arrivees = [];
  const c = cerveau([[texte('Voilà le plan.')], [texte('D’accord, en plusieurs pièces.')]]);
  const premier = c.appeler.bind(c);
  let n = 0;
  c.appeler = async (x) => {
    const r = await premier(x);
    if (n++ === 0) arrivees.push({ texte: 'fais-le en plusieurs pièces' });
    return r;
  };
  const ms = await tout(
    query({
      prompt: 'Un drone',
      options: {
        cwd: d,
        fournisseur: c,
        sessionsDir: d,
        messagesArrives: () => arrivees.splice(0),
      },
    }),
  );
  assert.equal(c.recus.length, 2);
  assert.match(c.recus[1].at(-1).content[0].text, /plusieurs pièces/);
  assert.equal(ms.at(-1).result, 'D’accord, en plusieurs pièces.');
});

test('Edit sur plusieurs lignes dans un fichier Windows (CRLF) : trouvé, fins de ligne gardées', async () => {
  const d = await dossierTemp();
  const f = path.join(d, 'windows.txt');
  await fs.writeFile(f, 'un\r\ndeux\r\ntrois\r\n');
  const c = cerveau([
    [appel('a1', 'Read', { file_path: f })],
    [appel('a2', 'Edit', { file_path: f, old_string: 'un\ndeux', new_string: 'a\nb\nc' })],
    [texte('ok')],
  ]);
  await tout(
    query({
      prompt: 'p',
      options: { cwd: d, fournisseur: c, permissionMode: 'acceptEdits', sessionsDir: d },
    }),
  );
  assert.equal(await fs.readFile(f, 'utf8'), 'a\r\nb\r\nc\r\ntrois\r\n');
});

test('flux coupé avant la fin : la réponse est redemandée, jamais rendue tronquée', async (t) => {
  const sse = (...l) => new Response(l.map((x) => `data: ${JSON.stringify(x)}\n\n`).join(''));
  const bloc = (x) => [
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: x } },
  ];
  const reponses = [
    sse(...bloc('La moitié de')),
    sse(...bloc('La réponse entière.'), {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn' },
    }),
  ];
  const appels = t.mock.method(globalThis, 'fetch', async () => reponses.shift());
  const r = await fournisseurAnthropic({ baseUrl: 'http://test', cle: 'x' }).appeler({
    modele: 'claude-test',
    messages: [{ role: 'user', content: [texte('bonjour')] }],
    outils: [],
    maxTokens: 100,
  });
  assert.equal(appels.mock.callCount(), 2);
  assert.equal(r.contenu[0].text, 'La réponse entière.');
  assert.equal(r.arret, 'end_turn');
});
