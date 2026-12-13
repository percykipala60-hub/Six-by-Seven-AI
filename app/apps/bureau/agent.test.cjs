const { test } = require('node:test');
const path = require('node:path');
const assert = require('node:assert/strict');
const http = require('node:http');
const { creerAgent, libelle, environnementPropre } = require('./agent.cjs');

test('aucune clé ni réglage d’IA de l’ordinateur ne passe au moteur', () => {
  process.env.ANTHROPIC_API_KEY = 'cle-secrete';
  process.env.OPENAI_API_KEY = 'autre-cle';
  process.env.MON_TOKEN = 'jeton';
  process.env.CLAUDE_CONFIG_DIR = 'ailleurs';
  const env = environnementPropre();
  for (const n of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'MON_TOKEN', 'CLAUDE_CONFIG_DIR'])
    assert.equal(env[n], undefined, n);
  assert.ok(env.PATH || env.Path);
});

test('le relais local refuse tout appel sans le secret du moteur, et transmet avec le jeton du compte', async () => {
  const recus = [];
  const serveur = http.createServer((req, res) => {
    recus.push({ url: req.url, auth: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"input_tokens":3}');
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const agent = creerAgent({
    origine: `http://127.0.0.1:${serveur.address().port}`,
    jeton: async () => 'jeton-du-compte',
    demanderAccord: async () => 'non',
    envoyer: () => {},
    dossierConfig: '.',
  });
  const port = await agent._relais();
  const sans = await fetch(`http://127.0.0.1:${port}/v1/messages/count_tokens`, {
    method: 'POST',
    body: '{}',
  });
  assert.equal(sans.status, 401);
  assert.equal(recus.length, 0);
  const avec = await fetch(`http://127.0.0.1:${port}/v1/messages/count_tokens`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agent._secret}`, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(avec.status, 200);
  assert.deepEqual(recus, [
    { url: '/api/relais-agent/v1/messages/count_tokens', auth: 'Bearer jeton-du-compte' },
  ]);
  const autre = await fetch(`http://127.0.0.1:${port}/v1/models`, {
    method: 'POST',
    headers: { authorization: `Bearer ${agent._secret}` },
  });
  assert.equal(autre.status, 404);
  agent.fermer();
  serveur.close();
});

test('les étapes s’affichent au nom de Six', () => {
  assert.equal(libelle('Read', { file_path: 'C:\\x\\plan.docx' }).texte, 'Six lit « plan.docx »');
  assert.equal(libelle('Bash', { command: 'npm test' }).genre, 'commande');
  assert.equal(libelle('WebSearch', { query: 'Goma' }).genre, 'recherche');
});

test('l’outil « ordinateur » rend la capture comme une image, et dit où Six travaille', () => {
  const { resultatOrdinateur } = require('./agent.cjs');
  const r = resultatOrdinateur({ app: 'notepad', image: 'data:image/jpeg;base64,QUJD' });
  assert.deepEqual(r.content[0], { type: 'image', data: 'QUJD', mimeType: 'image/jpeg' });
  assert.equal(r.content[1].text, '{"app":"notepad"}');
  assert.equal(resultatOrdinateur({ fait: 'ok' }).content[0].text, '{"fait":"ok"}');
  assert.equal(
    libelle('mcp__six__ordinateur', { action: 'ouvrir', app: 'Bloc-notes' }).texte,
    'Six ouvre « Bloc-notes »',
  );
  assert.equal(
    libelle('mcp__six__ordinateur', { action: 'cliquer', element: 'e3' }).texte,
    'Six travaille dans la fenêtre',
  );
});

test('jamais de message brut de l’API en anglais devant la personne', () => {
  const { reponsePropre } = require('./agent.cjs');
  assert.match(reponsePropre('Credit balance is too low'), /momentanément indisponible/);
  assert.match(reponsePropre('API Error: 500 {"type":"error"}'), /n’a pas pu répondre/);
  const brute =
    'messages.7.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation.';
  assert.match(reponsePropre(brute), /n’a pas pu traiter cette demande/);
  assert.doesNotMatch(reponsePropre(brute), /signature/);
  assert.match(
    reponsePropre(`J'ai ouvert le fichier.\n\n${brute}`),
    /^J'ai ouvert le fichier\.\n\nLe serveur/,
  );
  assert.equal(reponsePropre('Le message contient 3 messages.'), 'Le message contient 3 messages.');
  assert.equal(reponsePropre('Voici ton CV.'), 'Voici ton CV.');
  assert.equal(
    reponsePropre(
      'API Error: 402 {"error":"Vous avez atteint la limite de cette session. Elle se renouvelle dans 2 h."}',
    ),
    'Vous avez atteint la limite de cette session. Elle se renouvelle dans 2 h.',
  );
});

test('façons de faire : seul Manuel demande ; jamais une commande dangereuse sans accord', async () => {
  const demandes = [];
  const agent = creerAgent({
    origine: 'http://127.0.0.1:9',
    jeton: async () => '',
    demanderAccord: async (d) => {
      demandes.push(d.texte);
      return 'non';
    },
    envoyer: () => {},
    dossierConfig: '.',
  });
  const p = agent._permission;
  for (const mode of ['auto', 'modifications', 'sans-restrictions']) {
    assert.equal(
      (await p('Bash', { command: 'python -c "print(1)"' }, {}, mode)).behavior,
      'allow',
    );
    assert.equal((await p('Write', { file_path: 'D:/travail/a.txt' }, {}, mode)).behavior, 'allow');
  }
  assert.equal(demandes.length, 0);
  assert.equal(
    (
      await p(
        'Bash',
        { command: 'Remove-Item C:/dossier -Recurse -Force' },
        {},
        'sans-restrictions',
      )
    ).behavior,
    'deny',
  );
  assert.equal((await p('Bash', { command: 'format D:' }, {}, 'auto')).behavior, 'deny');
  assert.equal(
    (await p('Write', { file_path: 'C:/Windows/System32/x.dll' }, {}, 'auto')).behavior,
    'deny',
  );
  assert.equal((await p('Bash', { command: 'npm test' }, {}, 'manuel')).behavior, 'deny');
  assert.equal(demandes.length, 4);
  agent.fermer();
});

test('le fichier livré nommé dans la réponse devient une carte (dans le dossier seulement)', () => {
  const { fichiersNommes } = require('./agent.cjs');
  const existe = (f) => /Rapport|plan/.test(f);
  const texte = String.raw`Fichier : ${'`'}C:\Users\moi\siteg7\Rapport_Premiere_Guerre.docx${'`'} et C:/Users/moi/siteg7/plan.pdf, ailleurs : C:\Windows\Rapport.docx, absent : C:\Users\moi\siteg7\absent.pdf`;
  const r = fichiersNommes(texte, 'C:/Users/moi/siteg7', existe).map((f) =>
    f.split(String.fromCharCode(92)).join('/'),
  );
  assert.deepEqual(r, [
    'C:/Users/moi/siteg7/Rapport_Premiere_Guerre.docx',
    'C:/Users/moi/siteg7/plan.pdf',
  ]);
});

test('fichiersALivrer : le résultat seul, pas les scripts de travail (sauf demande de code)', () => {
  const { fichiersALivrer } = require('./agent.cjs');
  const fichiers = new Set([
    'C:/d/rapport.docx',
    'C:/d/fabriquer.py',
    'C:/d/donnees.json',
    'C:/d/app.ts',
  ]);
  // app.ts existait déjà (modifié) : gardé ; fabriquer.py et donnees.json créés pour le travail : retirés.
  const crees = new Set(['C:/d/rapport.docx', 'C:/d/fabriquer.py', 'C:/d/donnees.json']);
  assert.deepEqual(fichiersALivrer(fichiers, crees, 'Fais-moi un rapport Word sur les ventes'), [
    'C:/d/rapport.docx',
    'C:/d/app.ts',
  ]);
  assert.equal(
    fichiersALivrer(fichiers, crees, 'Écris un script Python qui trie mes photos').length,
    4,
  );
  assert.equal(fichiersALivrer(fichiers, crees, 'donne-moi le code').length, 4);
});

test('scripts de Six : choix de l’installateur, dossier par tâche, jamais livrés', () => {
  const { lireReglageScripts, atelierTache, fichiersALivrer } = require('./agent.cjs');
  const defaut = { garder: true, dossier: 'C:\\Users\\moi\\Documents\\Six\\Scripts de Six' };
  const sortie =
    '\r\nHKEY_CURRENT_USER\\Software\\Six\r\n    GarderScripts    REG_DWORD    0x0\r\n    DossierScripts    REG_SZ    D:\\Atelier\r\n';
  assert.deepEqual(lireReglageScripts(sortie, defaut), { garder: false, dossier: 'D:\\Atelier' });
  assert.deepEqual(lireReglageScripts(sortie.replace('0x0', '0x1'), defaut), {
    garder: true,
    dossier: 'D:\\Atelier',
  });
  assert.deepEqual(lireReglageScripts('', defaut), defaut);

  const quand = new Date(2026, 11, 10, 21, 5);
  const garde = atelierTache(
    { garder: true, dossier: 'D:\\Atelier' },
    'abc',
    'Rapport : ventes/2026 ?',
    quand,
  );
  assert.equal(garde.garder, true);
  assert.equal(garde.dossier, path.join('D:\\Atelier', '2026-12-10 21h05 Rapport ventes 2026'));
  const efface = atelierTache({ garder: false, dossier: 'D:\\Atelier' }, 'id/../x', 'Rapport');
  assert.equal(efface.garder, false);
  assert.ok(efface.dossier.endsWith(path.join('six-scripts', 'idx')));

  const fichiers = new Set([path.join(garde.dossier, 'faire.py'), 'C:/d/rapport.pdf']);
  assert.deepEqual(fichiersALivrer(fichiers, new Set(fichiers), 'Un rapport PDF', garde.dossier), [
    'C:/d/rapport.pdf',
  ]);
});

test('le SDK de Six est le moteur par défaut (Claude par le relais)', () => {
  const { moteurChoisi } = require('./agent.cjs');
  const avant = process.env.SIX_MOTEUR;
  delete process.env.SIX_MOTEUR;
  assert.equal(moteurChoisi(), 'six');
  process.env.SIX_MOTEUR = 'claude';
  assert.equal(moteurChoisi(), 'claude');
  process.env.SIX_MOTEUR = 'six-local';
  assert.equal(moteurChoisi(), 'six-local');
  process.env.SIX_MOTEUR = 'nimporte';
  assert.equal(moteurChoisi(), 'six');
  if (avant === undefined) delete process.env.SIX_MOTEUR;
  else process.env.SIX_MOTEUR = avant;
});

test('bout en bout : le SDK de Six fait une tâche avec Claude par le relais', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'six-moteur-'));
  const sse = (evenements) =>
    evenements.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const message = (contenu, arret) => [
    {
      type: 'message_start',
      message: {
        id: 'm',
        model: 'claude-sonnet-5-5',
        usage: { input_tokens: 10, output_tokens: 0 },
      },
    },
    ...contenu.flatMap((b, i) =>
      b.type === 'text'
        ? [
            { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } },
            { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: b.text } },
            { type: 'content_block_stop', index: i },
          ]
        : [
            {
              type: 'content_block_start',
              index: i,
              content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} },
            },
            {
              type: 'content_block_delta',
              index: i,
              delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) },
            },
            { type: 'content_block_stop', index: i },
          ],
    ),
    { type: 'message_delta', delta: { stop_reason: arret }, usage: { output_tokens: 5 } },
    { type: 'message_stop' },
  ];
  const appels = [];
  const serveur = http.createServer((req, res) => {
    let corps = '';
    req.on('data', (d) => (corps += d));
    req.on('end', () => {
      appels.push({
        url: req.url,
        auth: req.headers.authorization,
        corps: JSON.parse(corps || '{}'),
      });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(
        sse(
          appels.length === 1
            ? message(
                [
                  { type: 'text', text: 'J’écris le fichier.' },
                  {
                    type: 'tool_use',
                    id: 'w1',
                    name: 'Write',
                    input: {
                      file_path: path.join(dossier, 'bonjour.txt'),
                      content: 'Bonjour de Six',
                    },
                  },
                ],
                'tool_use',
              )
            : message(
                [{ type: 'text', text: `Fichier créé : ${path.join(dossier, 'bonjour.txt')}` }],
                'end_turn',
              ),
        ),
      );
    });
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const evenements = [];
  const avant = process.env.SIX_MOTEUR;
  delete process.env.SIX_MOTEUR;
  const agent = creerAgent({
    origine: `http://127.0.0.1:${serveur.address().port}`,
    jeton: async () => 'jeton-du-compte',
    demanderAccord: async () => 'oui',
    envoyer: (_id, e) => evenements.push(e),
    dossierConfig: dossier,
  });
  try {
    await agent.lancer({
      id: 't1',
      tache: 'Écris bonjour dans bonjour.txt',
      dossier,
      modele: 'venus',
      conduite: 'auto',
    });
    const fin = evenements.find((e) => e.type === 'fin' || e.type === 'erreur');
    assert.equal(fin?.type, 'fin', JSON.stringify(evenements.filter((e) => e.type === 'erreur')));
    assert.equal(fs.readFileSync(path.join(dossier, 'bonjour.txt'), 'utf8'), 'Bonjour de Six');
    assert.ok(appels.length >= 2);
    assert.ok(
      appels.every(
        (a) => a.url === '/api/relais-agent/v1/messages' && a.auth === 'Bearer jeton-du-compte',
      ),
    );
    assert.equal(appels[0].corps.model, 'claude-sonnet-5-5');
  } finally {
    agent.fermer();
    serveur.close();
    if (avant === undefined) delete process.env.SIX_MOTEUR;
    else process.env.SIX_MOTEUR = avant;
  }
});
