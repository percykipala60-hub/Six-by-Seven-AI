# Suivi des travaux — Six

Liste courte, mise à jour à chaque avancée. On garde seulement ce qui sert encore ; ce qui est fini et sans suite est résumé en une ligne.

_Dernière mise à jour : 28/11/2026, 10:45_

## En cours

- **Six jumeau de Claude Code (demandé le 28/11) :** plan dans `Mémoire de dernière tâches/2026-11-28-six-jumeau.md`. Manquent surtout : terminal (`executer_commande`), remplacement exact / recherche de fichiers et de texte, mémoire écrite par Six, recherche web (SearXNG), sous-agents. Tout en gratuit/local.
- **Règle à apprendre (v8, demandée le 28/11) :** avant d'ouvrir une application, Six vérifie si elle est déjà ouverte (observer / liste des fenêtres) et ne la rouvre jamais en boucle. À faire : exercices du bureau simulé où l'app est déjà ouverte au départ, réussis seulement sans « ouvrir » répété (le simulateur répond déjà « déjà ouverte », mais rien ne pénalise la répétition).
- **IA — entraînement v7** (contrôle de l'ordinateur, continue v6) : lancé à 10:05, étape 65/480 à 10:45, ~28 s/étape → fin vers 14:00, puis installation `six-perso-v7` et évaluations automatiques (fin vers 15:00). Journal : `ia/journal-v7.log`.
  - Données v7 : 359 parcours réussis gardés sur 650 + 276 démos.

## Déjà fait (IA)

- Corpus de vos documents (224 docx/pptx, données perso masquées) + fiche de style + mémoire de documents dans Cosinus.
- LoRA sur Qwen3.5-4B, chaque version continue la précédente :
  | Version | Perte vérif. | Navigateur | Ordinateur | Banc général |
  | --- | --- | --- | --- | --- |
  | v4 | 1.50 | 45/48 | — | 8.9 |
  | v5 | 1.48 | 45/48 | — | 9.1 |
  | v6 (contrôle) | — | 45/48 | 24/33 | 8.9 |
  | v6 sur variantes jamais vues | — | — | 57/120 | — |
- Bureau simulé : 11 exercices, dont honnêteté (tâche partielle, application absente).
- L'app utilise `IA_LOCALE_MODELE=six-perso-v5` (à changer vers la meilleure version).

## À faire (IA)

1. Lire les résultats v7 (comparer à v6 : variantes 57/120, ordinateur 24/33, navigateur 45/48).
2. Si v7 est meilleure : passer l'app sur `six-perso-v7`.
3. Ajouter des exercices « erreur corrigée » à partir des vraies erreurs que vous signalez.
4. Place disque : anciens dossiers de fusion/f16 (~50 Go) à supprimer — seulement avec votre accord.

## Plan proposé : Six en 5 parties (une seule base, 4 spécialistes + 1 chef)

- **Une base Qwen3.5-4B en mémoire + un petit adaptateur LoRA par spécialité** (quelques centaines de Mo chacun) : tient dans 8 Go, changement de spécialiste presque instantané, et chacun s'entraîne sans abîmer les autres.
  1. **Rapports** (TFC, mémoire, APA, PowerPoint) : vos documents (base v5).
  2. **Web** (navigation) : `navigateur*.jsonl`.
  3. **Ordinateur** (tâches complètes : applications, SolidWorks…) : suite de v7.
  4. **Culture générale** : un 4B ne peut pas tout retenir → base + recherche dans une encyclopédie hors ligne (Wikipédia) plutôt qu'un entraînement.
  5. **Chef (routeur + surveillant)** : choisit le spécialiste pour chaque demande, note les réussites/échecs vérifiés, garde un tableau des scores et revient automatiquement à la version précédente si une nouvelle fait moins bien. Entraîné sur nos corpus déjà étiquetés par domaine (pas de téléchargement).
- Construit à partir de ce qu'on a (v4, v5, v6, v7) → ce sera la **v8**.
- Ordre : (a) routeur + tableau des scores, (b) séparer les adaptateurs à partir de v7, (c) culture générale par recherche.
- À vérifier : que l'échange d'adaptateurs à chaud marche avec Qwen3.5 (llama.cpp `llama-server` le permet ; Ollama, moins sûr).

## App (branche `fix/cle-recents-honnetete`)

- **28/11 12:5x : 3 commits poussés sur GitHub** (plug-ins/Gmail/comptes, Remote/panneau/actions, limite de débit). Contrôles avant envoi : 401 + 106 + 11 tests OK.
- **28/11 ~13:40 : EN LIGNE** (main 684f580) sur app.sixbysevenai.com : /remote, /plugins, /chat répondent 200. Le serveur (1 Go) manquait de mémoire à la vérification des types de Next → sautée dans Docker (déjà faite avant l'envoi et en CI). SSH vers le serveur maintenant autorisé.
- **28/11 après-midi (poussé + en cours de mise en ligne) :** copie sans erreur ; interrupteur Remote activable sans message ; liens app.sixbysevenai.com ouverts dans l'app installée (fichiers `/.well-known/…` ; **il faut une nouvelle version de l'app iPhone (TestFlight) et Android** ; Android a besoin de `ANDROID_CERT_SHA256` sur le serveur) ; **Remote dans l'écran de discussion normal** (Récents avec logo Remote, `?r=…`, message affiché tout de suite, revient dans la barre s'il échoue ; `/remote` → Chat). Electron pointe maintenant sur le site en ligne.
- **Décisions (28/11, à faire) :**
  1. **Chat** : pas de Remote (les discussions suivent déjà le compte). Seulement **Partager** = lien en lecture seule (personne d'autre n'écrit).
  2. **Cosinus sur téléphone et sur le web** : aucun environnement (ni dossier, ni cloud) ; il ne marche qu'**à travers un ordinateur connecté**. Écran « Ajouter un ordinateur » → **code QR** affiché par l'app de bureau, scanné par le téléphone (jeton à usage unique, même compte) → l'ordinateur apparaît (point vert s'il est en ligne) → on choisit un environnement de l'ordinateur et on lance la tâche ; le PC la fait, le téléphone suit en direct.
  3. **Web ≈ téléphone** (pas tout à fait) : retirer tout ce qui est environnement sur le web.
- **Cosinus à travers un ordinateur — FAIT (28/11, 903f661, poussé, mise en ligne en cours) :** volet Chat/Cosinus séparés ; Chat sans Remote (« Partager » d'origine = lecture seule) ; app de bureau qui se signale + grand QR ; téléphone/web « Ajouter un ordinateur » (liste, point vert, QR ou code 6 chiffres) → environnement de l'ordinateur → tâche exécutée par l'ordinateur, suivie en direct ; SQL `setup_ordinateurs_supabase.sql` appliqué. App locale sur `six-perso-v7`. **Pas encore essayé avec un vrai téléphone.**
- **Environnements Cloud (28/11) :** les 3 « Environnement cloud » vides renommés Cloud / Cloud 2 / Cloud 3 ; nouveaux sans nom → noms uniques. Décidé : dépôt **facultatif** ; quand un environnement est relié à GitHub, Six y enregistre son travail (commit sur la branche) — **fait (2d83037)**, à essayer (l'app GitHub doit avoir « Contents : lecture et écriture »). **Supabase fait (f355a17)** : Réglages → Cloud → Supabase (jeton chiffré, `SIX_CHIFFREMENT_CLE` ajoutée sur le serveur), projet par environnement, outil `appliquer_sql` avec accord à chaque script. Pas encore essayé en vrai. **Environnements locaux absents sur le téléphone** : créés quand Electron tournait en local → à recréer dans l'app de bureau (site en ligne).
- **Routeur fait (28/11) :** `lib/routeur.ts` classe chaque demande (conversation / rapport / ordinateur / web / culture) et choisit le modèle local (`IA_LOCALE_MODELE_<SPÉCIALITÉ>`, sinon v7 pour ordinateur+web, v5 pour le reste). Rapport sans format → Word, joint dans la discussion ; PDF si demandé ; « va sur Word » = contrôle de l'ordinateur.
- **Rapports (28/11 soir) :** réponse de rapport = carte document jointe (Word par défaut, PDF si demandé) ; Cosinus : fichiers créés téléchargeables depuis la discussion (9186f4d). Spécialiste rapport local = `six` (Qwen3.5 9B, celui du « bon rapport » du début) via `IA_LOCALE_MODELE_RAPPORT=six`.
- **Fusion avec Dayn (28/11 soir) :** ses 4 commits (aperçus de documents et sites, modèles Figma, modèles PowerPoint) fusionnés ; conflits `routeur.ts` / `types.ts` résolus en gardant les deux (4e88f0e).
- **Rôles des modèles (changés 29/11, la v5 étant la meilleure en rapports) :** v5 = rapports · v4 = conversation (défaut) · v6 = culture générale · v7 = action (ordinateur + navigateur) · v8 = le meilleur partout. `.env.local` : défaut=six-perso-v4, RAPPORT=six-perso-v5 (puis six-perso-v5-rapport si meilleur), CULTURE=six-perso-v6, AGENT=six-perso-v7.
- **FAIT (29/11, 00:26) : v5 → spécialiste rapports sur les MEILLEURS rapports** `six-perso-v5-rapport` (`ia/outils/preparer_v5_rapports.py` : 18 rapports notés ≥ 60/100, 376 exemples + 80 rejoués ; 37 min). Vérification sur ces rapports 1.323 → 1.282 (perplexité 3.76 → 3.60) ; banc 8.8 (v4-rapport 8.3 ; logique 10, honnêteté 10) ; références inventées 0/24 (comme la v5), répétition 0.010 (v5 0.053), 3.2 s par réponse (v5 5.2 s). **Branché en local : `IA_LOCALE_MODELE_RAPPORT=six-perso-v5-rapport`.** Prochaine étape : les autres spécialités.
- **2e tour v5-rapport (29/11, 00:31) : SUPPRIMÉ à la demande.** Écart sur ses propres exemples de contrôle 0.990 → 1.029 (mesure faussée : contrôle déjà vu au 1er tour) ; banc 9.1. Leçon : `entrainer.py` retire les doublons, donc « compter double » ne marche pas ; toujours comparer sur la même vérification que le tour précédent.
- **3e tour v5-rapport (29/11) : pas mieux, SUPPRIMÉ** — vérification 1.2822 → 1.2837, banc 8.7 (1er tour 8.8). **On garde `six-perso-v5-rapport` (1er tour).** Le modèle 4B semble plafonner sur ce corpus : pour aller plus loin, il faut plus de rapports de la personne (ou le 9B).
- **FAIT (28/11, 23:12) : v4 → spécialiste rapports** `six-perso-v4-rapport` (2 époques, 44 min) : vérification 1.517 → 1.483 (perplexité 4.56 → 4.41), banc 8.3 de moyenne (calcul 10, code 10, logique 8.8, consignes 8.3). Branché en local : `IA_LOCALE_MODELE_RAPPORT=six-perso-v4-rapport`. Le test des références inventées n'a rien écrit dans le journal (à relancer).
- Barre de saisie qui passait sous le panneau de session : corrigé. Volet « Plein écran » (discussion → bulle en bas à droite, Échap pour revenir) ; panneau de session ancré seulement ≥ 1280 px. Poussé sur main avec le commit de Dayn (aperçu de site « contenu non vérifié ») fusionné (ef95c03). Pas encore mis en ligne.
- **Discussion en barre flottante** (volet large ou plein écran, comme Codex : conversation dépliable, bulle) et **zoom des images jointes** (clic → plein écran). Poussé sur main (613ee14, commit de Dayn « fichier coupé » fusionné), mise en ligne lancée. Pas vu à l'écran (volet navigateur = app de bureau).
- **Serveur local** relancé depuis cette session (panneau d'aperçu) après son arrêt.
- **Entraînements à venir (v8, demandés) :** rapport (spécialiste rédaction), culture générale (recherche + sources), navigateur, contrôle (v7 → plus), et un modèle « chef » pour le routeur. Un entraînement à la fois sur la carte (≈ 3–5 h chacun).
- **À voir :** téléphone qui montre encore « environnement » → capture demandée.
- **Classement des modèles (nos tests) :**
  | Spécialité | 1er | 2e | 3e |
  | --- | --- | --- | --- |
  | Conversation | v5 | v4 | v7 (a régressé) |
  | Rapports (style, consignes) | **v5-rapport** (banc 8.8, répétition 0.01) | v5 | v4-rapport (8.3) |
  | Contrôle de l'ordinateur | v7 (30/33 ; 97/120 variantes) | v6 (24/33 ; 57/120) | v5/v4 (non entraînées) |
  | Navigation web | v4 = v5 = v6 = v7 (45/48) | | |
  | Culture générale | v5/v7 (≈ 8.8–9 au banc) — trop petit pour retenir : agent de recherche (sources) puis le spécialiste rapport rédige | | |
  | Chef (gestion) | règles (instantané) ; en ligne : Claude | | |
- **Constat v7 (28/11) :** en conversation elle est moins bonne (récite son identité, sèche) — oubli dû à l'entraînement 100 % contrôle (v6, v7). Réglage local : Chat = `six-perso-v5`, agent = `six-perso-v7` (`IA_LOCALE_MODELE_AGENT`, 332a3cb). **Leçon pour la v8 :** spécialistes séparés (adaptateurs) ou toujours rejouer de la conversation/rapports en entraînant le contrôle ; ne pas réciter l'identité si on ne la demande pas ; tutoiement dans les réponses du Chat.
- **Vérifié (28/11) :** compte GitHub bien relié, mais **aucun** des 4 environnements (Six Cloud, Six Cloud 2, Six Cloud 3, Mon cloud) n'a de dépôt rattaché (`depot_github` vide) → ils ne peuvent pas s'afficher « GitHub ». → **les 3 « Six Cloud » vides supprimés** (demandé par l'utilisateur). Reste « Mon cloud » (12 fichiers).
- **Interface (28/11, nuit) :** barre flottante en ordre (saisie seule, outils et conversation au-dessus) ; la discussion garde au moins 460 px ; photos envoyées en grand comme dans Claude ; aperçu 1024 px (zoom net) ; plus de bande blanche à gauche du navigateur intégré (relancer l'app de bureau).
- **Remote complet (29/11) :** photos, rapports (Word/PDF) et fichiers créés visibles et téléchargeables sur le téléphone ; photos du téléphone envoyées à l'ordinateur. Stockage privé `six-remote` + colonne `six_remote_envois.pieces` (`app/setup_remote_fichiers_supabase.sql`, appliqué). Les liens de partage publics restent en texte seul. Bandeau « Ouvrir dans l'app Six » sur les pages de partage ; Android ouvre l'app directement (proxy.ts) ; iPhone : nouvelle compilation sur Mac nécessaire.
- **Fichiers (29/11) :** tout type accepté en pièce jointe (PowerPoint lu, binaires joints tels quels, 50 Mo), copié dans le stockage privé ; un clic l'ouvre (PDF…) ou le télécharge sur tous les appareils, expéditeur compris. Arrêter depuis le téléphone abandonne aussi les messages en attente (`six_remote_annuler`). L'app de bureau n'ouvre plus ses propres discussions « à distance » et ouvre d'elle-même celle où le téléphone a écrit.
- **FAIT (29/11) : espace de travail local avec Six en ligne** — l'app de bureau sert les dossiers de l'ordinateur par `six-espace://` (`apps/bureau/fichiers.cjs` ; dossiers choisis = autorisés, sinon fenêtre « Autoriser ? » une fois, liste dans userData/dossiers-autorises.json). Le site passe par `urlEspace()` (lib/recuperer.ts). L'agent en ligne lit et enregistre par l'app (`lib/agent/pont-espace.ts`, demandes « espace », dossier temporaire sur le serveur). **Téléphone (FAIT, 29/11) :** le PC publie la liste des fichiers de l'environnement (`six_direct_discussions.espace`, toutes les minutes et après chaque enregistrement) ; le volet Fichiers du téléphone la montre (`components/ExplorateurDistant.tsx`) ; un fichier touché est demandé au PC (`six_espace_demandes`), qui le dépose dans le stockage privé, puis il s'ouvre (`app/setup_remote_espace_supabase.sql`, appliqué). La discussion doit être ouverte dans l'app de bureau.
- Menus au premier plan en verre dépoli + « Changer de compte » en panneau flottant (5bd575e, 47ae51b).
- **EN PAUSE (28/11, à reprendre) — Fichiers du PC à distance + « bras sur le PC » :** (1) `bureau/fichiers.cjs` : lister / lire / tout lister, limité aux dossiers choisis (racines gardées dans userData quand `six:choisir-dossier` choisit un dossier) ; IPC `six:fichiers` ; (2) l'Explorateur passe par l'app de bureau quand le serveur n'a pas le disque ; (3) téléphone/web : demandes « fichiers » vers le PC appairé (colonne `resultat` dans `six_ordinateur_demandes`), volet Fichiers visible seulement si appairé, pas de navigateur interne. Serveur en ligne : Claude et OpenAI pour l'instant (Six pas encore hébergé).
- **Electron (28/11 soir) :** relancé sur le serveur local (`SIX_URL=http://localhost:3000/cosinus`) pour tester Six v7 (`IA_LOCALE_MODELE=six-perso-v7`).
- **Règle (28/11) : Cosinus ne travaille jamais sans bras.** Web = téléphone : environnements seulement via l'ordinateur appairé, affichés après appairage ; « Nouvel environnement » réservé à l'app de bureau (8c8626f).
- **Problème de fond (28/11) :** l'app de bureau pointée sur le site en ligne ne peut pas utiliser les dossiers du PC (ni Ollama) : c'est le serveur en ligne qui travaille, et il ne voit pas l'ordinateur. **Solution retenue (proposée, à valider) : « le cerveau en ligne, les mains sur le PC »** (comme Claude Desktop) : l'app de bureau garde le site en ligne ; l'IA tourne en ligne (Six en ligne, Claude/OpenAI) ; les outils sur les dossiers locaux (lister, lire, écrire, modifier) passent par l'app de bureau (pont Electron, comme `ordinateur` et `executer_commande`), avec accord par dossier. Ollama = dans l'app Windows (les bras), le choix du modèle se fait en ligne ; le serveur passe par l'app pour parler à Ollama. Claude (ou tout modèle en ligne) pilote les mêmes bras. Noms : « Six Cloud », « GitHub · propriétaire/dépôt » (fait, ff931a0) ; à faire : montrer branche et dossier sous le nom. Web : pas de dossier local (Cloud/GitHub ou ordinateur appairé).
- **FAIT (daeb060) — un seul « Remote » :** panneau de session (bureau, Cosinus) = « Sur mes téléphones » (par défaut) + « Lien de partage » (+ adresses en étiquettes). SQL appliqué. Pas encore essayé en vrai.
- (Proposition d'origine) **un seul « Remote » :** l'appairage QR = confiance téléphone ↔ ordinateur (une fois). Ensuite toute discussion Cosinus de cet ordinateur apparaît d'office sur les téléphones appairés (plus d'interrupteur), et le téléphone peut aussi y lancer de nouvelles tâches. Le lien ne sert plus qu'à partager avec **d'autres personnes** (lecture seule, ou écriture pour des adresses autorisées). Option : « Ne pas montrer cette discussion sur mes téléphones ».
- **v7 TERMINÉE (14:37) et installée (`six-perso-v7`) :** variantes jamais vues 97/120 (v6 : 57), bureau simulé 30/33 (v6 : 24), navigateur 45/48 (=), banc général 9.1 (v6 : 8.9 ; français 10). → nette progression ; à faire : passer l'app sur `IA_LOCALE_MODELE=six-perso-v7`.
- (Historique) **v7 : l'entraînement a planté à 13:00 (mémoire vidéo prise par Ollama quand Six a répondu dans le Chat)** → relancé depuis la sauvegarde 330/480 (`outils/chaine/lancer-v7-reprise.sh`, journal `ia/journal-v7-reprise.log`). **Ne pas utiliser Six (Ollama) pendant un entraînement.**
- **28/11 ~13:00 : `main` avancé jusqu'à la branche (1d708b0) sur GitHub, tests OK.** Reste : lancer la mise à jour sur le serveur (commande PowerShell donnée à l'utilisateur).
- (Ancien) **Pour mettre en ligne :** (1) fusionner la branche dans `main` (PR sur GitHub : https://github.com/percykipala60-hub/Six-by-Seven-AI/compare/main...fix/cle-recents-honnetete) ; (2) sur le serveur : `cd /home/six/six && sudo -u six git pull && cd deploy && docker compose run --rm site && docker compose up -d --build && docker compose restart caddy`. Je n'ai pas l'autorisation SSH (bloquée par les permissions).
- **Outil terminal fait (28/11) :** `executer_commande` (PowerShell ou Python) dans l'app de bureau — `app/apps/bureau/commandes.cjs` : accord par programme (refuser / une fois / toujours, retiré par l'arrêt d'urgence), commandes dangereuses toujours refusées, 2 min max ; la commande et sa sortie s'affichent dans les actions. 3 tests OK. Pas encore essayé avec Six en vrai (Electron à relancer). Prochain du « jumeau » : remplacer_texte / trouver_fichiers / chercher_texte.
- **Menus (28/11) :** se ferment en cliquant ailleurs ou avec Échap ; « Raccourcis clavier » caché sur téléphone ; plus de mention des dossiers de l'ordinateur dans Cosinus en ligne. Menu latéral : icônes Projets/Artéfacts/Plug-ins, « Plus » → Tâches planifiées ; Remote retiré du menu (page `/remote` toujours là).
- **À vérifier :** comment ouvrir `/remote` sur téléphone sans l'entrée du menu.

- 28/11 : GitHub vérifié — tout le travail de Dayn est déjà dans `main` ; `main` fusionné dans la branche (sans conflit, pas encore poussé).
- Changements non commités (Gmail, plug-ins, Remote, choix de compte, profils du bureau, historique par compte, artéfacts) : tous branchés dans l'app, types OK, tests OK (7/7). À ranger en commits séparés par fonction, sur votre accord.
- Commits : attendre (d'abord régler le Remote).
- Barres de recherche simplifiées (28/11) : 32 px, un seul cadre discret, plus de double bleu (Réglages, Plug-ins, menu, environnements, Travail).
- Remote (28/11) : « adresses autorisées à écrire » en plus du propriétaire ; message bloqué en « traitement » repris après 3 min sans signal du PC (le PC signale chaque minute). Code + test OK.
- `app/setup_remote_supabase.sql` appliqué dans Supabase (projet « six ») le 28/11 : succès.
- Bureau (28/11) : erreur « six:profils … safeStorage.decryptString » corrigée (session illisible oubliée → reconnexion simple) ; barre Plug-ins élargie ; Electron relancé sur `SIX_URL=http://localhost:3000/cosinus`.
- Panneau de session (28/11) : bouton « liste » en haut à droite de Cosinus et du Chat → Environnement (nom, dossier), Remote (interrupteur + « … » : accès, adresses autorisées), Contexte (jetons), Sorties (fichiers livrés, cliquables), Tâches en cours. Remote activé → bouton « Partager » en haut (lien + copier). L'ancien bloc Remote en haut de la discussion est retiré. Types, lint, tests OK ; pas encore vu à l'écran par moi.
- **Remote v2 (proposé 28/11, attend la vidéo « Remote Mobile ») :** en privé, plus de lien : les discussions du PC apparaissent d'elles-mêmes sur le téléphone du même compte, avec les actions en direct (étapes, terminal, liste de tâches, modifications de fichiers). Techno : rester sur Supabase mais passer au **Realtime** (canal par compte, au lieu de relire toutes les 2 s) + garder les derniers événements en table pour un téléphone qui arrive en retard. Le lien reste pour le public et les adresses autorisées.
- Vidéo « Version mobile 5 Remote » vue (28/11) : sur le téléphone, la discussion du PC en direct. En haut : menu, titre + dossier, anneau du contexte, « … », bouton de session. Fil : texte de l'IA + lignes repliables (« 3 commandes (1 échec) », « Modifié X.tsx +147 −36 », « En cours… »), en bas « 2 tâches en cours », bannière « Me prévenir à la fin », saisie « Mettre un message en file » avec micro et stop.
  - **Étape 1 faite (28/11) :** `lib/actions-agent.ts` (genre lecture/modification/recherche/ordinateur, fichier, +/− lignes, échec) ; la boucle de l'agent émet `{type:'action'}` en direct et `actions` à la fin ; `components/ActionsAgent.tsx` affiche des lignes compactes repliables (« 2 lectures (1 échec) », « Modifié r.docx +2 −1 », « en cours ») pendant et après le travail. Types OK, 3 tests OK. Pas vu à l'écran. Suite complète : 393 OK, 1 échec hors sujet (`premium.test.ts` dépasse 5 s, modèle local occupé par la v7 ?) à revoir.
  - **Code visible (28/11) :** chaque action garde le code réellement lancé (`outil({paramètres})`) et le résultat ; on les voit en dépliant la ligne (PC et téléphone).
  - **Étape 2 faite (28/11) :** `app/setup_remote_direct_supabase.sql` appliqué (tables `six_direct_discussions` + `six_direct_evenements`, accès au seul propriétaire, ménage à 2 jours, Supabase Realtime). `lib/remote-direct.ts` (publier / lister / écouter). Remote privé activé → l'état de la discussion et chaque début/action/plan/fin/erreur partent en direct. Types, lint, 9 tests OK. Pas encore essayé en vrai (il faut l'écran du téléphone, étape 3).
  - **Étape 3 faite (28/11) :** page `/remote` (menu → « Remote ») : liste des discussions des appareils du compte (point vert = Six travaille), puis le fil en direct (plan, actions avec code, « Six travaille · N actions »). Rattrape les 200 derniers événements. Vue à l'écran (liste vide, connecté) ; pas encore testé avec une vraie tâche du PC. 4 tests OK.
  - **Panneau de session fixé à droite sur PC (≥ 1024 px)**, comme Claude : la page se décale, reste ouvert d'une fois sur l'autre ; menu sous le bouton sur petit écran. Vu à l'écran.
  - **Étape 4 faite (28/11) :** sur le téléphone, barre « Écrire à Six » / « Mettre un message en file » + bouton stop (pendant le travail) + « N en file ». Les messages passent par la file du remote ; l'arrêt passe par la colonne `arret` (appliquée dans Supabase), que le PC lit toutes les 2 s. Pas encore essayé avec un vrai téléphone.
  - **File → liste de tâches (28/11) :** plusieurs messages en attente (PC ou téléphone) partent en un seul tour, numérotés, avec la consigne de faire une liste de tâches et de cocher chaque tâche (`regrouperFile`). Les messages du téléphone rejoignent la même file.
  - **« Trop de demandes » corrigé (28/11) :** toutes les routes partageaient 20 appels/min par adresse (une tâche sur l'ordinateur se bloquait elle-même). Deux compteurs : « ia » 20/min, « leger » 120/min (relais ordinateur, compte, espaces, préchauffage). Suite complète : 400 tests OK.
  - **Étape 5 faite (28/11) :** bandeau « Me prévenir quand c'est fini » (Activer / fermer) sur le téléphone pendant que Six travaille ; à la fin : notification du téléphone si l'app est en arrière-plan, sinon bandeau « Six a fini : … ». Limite : l'écran Remote doit rester ouvert (onglet en arrière-plan OK). Une vraie notification app fermée demandera le « web push » (service worker + clés VAPID) — plus tard.
  - **Remote v2 : les 5 étapes sont codées et l'essai a réussi (28/11, deux onglets : PC + vue téléphone, même compte)** : la discussion apparaît seule sur le téléphone, « Six travaille » puis « à l'instant », message écrit depuis le téléphone → traité par le PC → réponse « reçu » visible au téléphone.
  - Corrigé pendant l'essai : droit `update(discussion)` manquant dans Supabase (l'enregistrement de la discussion échouait) — appliqué ; la publication réessaie 3 fois ; bouton « Partager » sur une ligne.
  - **Pour un vrai téléphone :** ajouter `ALLOWED_DEV_ORIGINS=172.20.10.5` dans `app/apps/web/.env.local` et redémarrer le serveur de dev, puis ouvrir `http://172.20.10.5:3000/remote` sur le téléphone (connexion e-mail + mot de passe). Puis commits.
  - **Idée (v8) :** Six doit travailler comme Claude, par du code (scripts, commandes) plutôt que par des clics « magiques » : un outil « exécuter du code » (PowerShell/Python, avec accord) + entraînement sur ce mode. À concevoir.
  - Étapes : (1) format d'événements commun (étape, commande, fichier modifié, tâches) affiché dans Six PC ; (2) publication Realtime par compte + table des derniers événements ; (3) écran mobile « Remote » qui liste les discussions du PC et les suit en direct ; (4) envoyer/mettre en file/arrêter depuis le téléphone ; (5) notification à la fin.
- **Design mobile :** suivre les vidéos « Version mobile 1–4 » (déjà résumées dans `Mémoire de dernière tâches/2026-11-27-revue-videos.md`) — priorité après le Remote.
- À essayer : activer un Remote privé avec une adresse autorisée et écrire depuis un autre compte.
- Gmail a besoin de `GMAIL_*` dans `.env.local` + `app/setup_gmail_supabase.sql` ; Remote a besoin de `app/setup_remote_supabase.sql` (voir `app/ESSAI-REMOTE.md`).

## 4B ou 9B ?

- Le 9B retient environ 2× plus, mais invente encore : pour la culture générale, la recherche reste nécessaire.
- Entraîner le 9B : impossible sur 8 Go de carte graphique (il en faut ~16 Go). Le faire tourner sans entraînement : oui (6,6 Go, déjà installé : `qwen3.5:9b`).
- Place : avec les adaptateurs, une spécialité coûte ~0,1–0,3 Go au lieu de 2,7 Go par modèle fusionné. Récupérable : ~50 Go d'anciens dossiers de fusion (accord nécessaire).
- Proposition : spécialistes et chef en 4B entraîné ; 9B non entraîné + recherche pour la culture générale.
