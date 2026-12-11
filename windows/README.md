# Six pour Windows (application native)

Application Windows native de Six : **WinUI 3** (C# / .NET) et **WebView2** (le moteur d'Edge, déjà présent sur
Windows 10 et 11). Elle vit à côté de l'app de bureau Electron ([`app/apps/bureau`](../app/apps/bureau)), qu'elle
remplacera fonction par fonction.

## Ce que fait la version 0.1

- une fenêtre Windows native : barre de titre de Windows prolongée par Six (fond Mica), icône de Six, titre de la page
  dans la barre des tâches et Alt+Tab ;
- Six en ligne (`https://app.sixbysevenai.com/cosinus`) affiché dans WebView2, avec un profil propre à Six
  (`%LOCALAPPDATA%\Six\WebView2`) : la connexion reste d'un lancement à l'autre ;
- mêmes règles de navigation que l'app Electron : la fenêtre reste sur Six, sauf le passage par la connexion
  (Supabase, Google, Apple) et GitHub ; tout autre lien s'ouvre dans le navigateur de l'ordinateur ;
- micro, caméra, notifications, presse-papiers : accordés à Six seulement, jamais à un autre site ;
- une seule fenêtre : relancer Six ramène la fenêtre ouverte au premier plan ;
- lancé depuis une app empaquetée qui virtualise ses fichiers (l'app Claude…), Six se relance par l'Explorateur
  (`HorsVirtualisation.cs`) : sinon il écrirait dans une copie de `%LOCALAPPDATA%\Six` propre à cette app, avec un
  second profil (autre compte connecté, autorisations à refaire) ;
- taille et position retrouvées au lancement suivant (`%LOCALAPPDATA%\Six\fenetre.json`) ;
- écran « Six est injoignable » avec « Réessayer » quand l'ordinateur est hors ligne, et un message clair si
  WebView2 manque.

## Le pont avec la page (`window.sixBureau`, version 2)

La page de Six reconnaît l'app Windows à `sixBureau.app === 'windows'` (`app/apps/web/lib/plateforme.ts`) :
`plateforme()` vaut « bureau » (réglages de l'app, appareil d'ordinateur), mais `estBureau()` reste réservé à l'app
Electron complète, pour que la page ne propose pas ce que l'app Windows n'a pas encore (navigateur intégré,
environnements, terminal de Cosinus). Le reste est détecté fonction par fonction par la page (espace local,
pilotage de l'ordinateur).

| Fonction | Rôle |
|---|---|
| `connexion.ouvrir(url)` | connexion Google / Apple dans le navigateur de l'ordinateur (adresse `https://*.supabase.co` seulement), retour par `six://auth?…` |
| `connexion.premierPlan()` | ramène la fenêtre devant à la fin de la connexion |
| `reglages({ action })` | `lire`, `demarrage` (lancer au démarrage, clé Run de l'utilisateur), `eveil` (garder l'ordinateur éveillé tant que Six est ouvert), `retirer-autorisations` (contrôle de l'ordinateur) ; la réponse donne aussi `autorisations` |
| `ordinateur.piloter(commande)` | contrôle de l'ordinateur par l'agent de Six (ci-dessous) ; `{ ok, resultat }` ou `{ ok: false, erreur }` |
| `voix.disponible()`, `voix.transcrire(audio, langue)` | dictée locale par le moteur de Six (`app/scripts/transcription-locale.py`, `127.0.0.1:8765`), démarré par l'app quand `.local-tools/voice` est présent (`Voix.cs`) |
| `montrerFichier(chemin)`, `ouvrirDossier(chemin)` | fichier montré dans l'Explorateur, dossier ouvert (chemins absolus qui existent) |
| `choisirDossier()` | sélecteur de dossier de Windows ; le dossier choisi est autorisé pour l'espace local |
| `ouvrirElement(chemin, avec)` | `defaut` (application de l'ordinateur ; jamais un programme ou un script), `vscode`, `terminal` (PowerShell dans le dossier) |
| `cheminFichierAttendu(fichier)` | chemin complet d'un fichier joint (WebView2 ne le donne que par message : `cheminFichier` reste vide) |
| `espaceLocal` | adresse de l'espace de travail local (ci-dessous) |
| `signaler(etat)` | accepté, sans effet (l'app Windows n'a pas de barre du haut à mettre à jour) |

**Espace de travail local** (`EspaceLocal.cs`, portage de `app/apps/bureau/fichiers.cjs`) : mêmes questions, mêmes
réponses et mêmes limites que l'app Electron. WebView2 ne laisse pas `fetch()` appeler un protocole maison
(`six-espace://`), donc l'app intercepte l'adresse `https://espace.six.invalid/api/sixtouch/espace` : le domaine
`.invalid` n'existe sur aucun réseau, rien ne part de l'ordinateur si l'interception manquait. Seuls les dossiers
choisis dans le sélecteur ou autorisés par la personne (« Faire confiance à ce dossier ? », qui n'autorise que sur un
vrai clic sur « Autoriser » ; « Refuser » a le clavier) sont lus ; jamais en dehors (« .. », liens symboliques,
éléments cachés refusés). Dossier par défaut : `Documents\Six`. Dossiers autorisés :
`%LOCALAPPDATA%\Six\dossiers-autorises.json`.

**Contrôle de l'ordinateur** (`Ordinateur.cs`, portage de `app/apps/bureau/ordinateur.cjs`, et `Commandes.cs`,
portage de `commandes.cjs`) : mêmes actions pour l'agent (fenetres, observer, capture, cliquer, remplir, taper,
raccourci, focaliser, ouvrir, applications, fermer, attendre, etat, arreter, commande) et mêmes protections. Le
travail bas niveau est fait par `app/apps/bureau/ordinateur-windows.ps1`, le même module que l'app Electron (copié à
côté de `Six.exe` à la construction ; il sait aussi faire la capture d'écran).
- Accord demandé dans la fenêtre de Six (« Refuser » a le clavier ; seul un vrai clic sur « Autoriser cette fois » ou
  « Toujours autoriser » autorise) : pour l'ordinateur une fois par lancement, puis par application en mode Manuel,
  et pour chaque commande en mode Manuel. Mode Plan : Six regarde mais n'agit pas.
- Toujours interdits : sécurité et connexion de Windows, terminaux, gestionnaires de mots de passe, Six lui-même ;
  champs de mot de passe ; clics engageants (acheter, payer, supprimer, envoyer, publier…) ; commandes dangereuses
  (formatage, registre, arrêt…).
- Pastille « Six utilise votre ordinateur » toujours au-dessus pendant qu'il pilote, avec « Arrêter » ; arrêt
  d'urgence Ctrl+Alt+Échap partout. Un arrêt retire tout, même « Toujours autoriser », et l'accord est redemandé
  même en mode « Sans restrictions » (plus strict que l'app Electron, qui reprend seule dans ce mode).
- Différence avec l'app Electron : les commandes du terminal demandent aussi l'accord pour l'ordinateur ; la
  construction SolidWorks (`cao`) n'est pas encore là. Autorisations permanentes :
  `%LOCALAPPDATA%\Six\ordinateur-autorisations.json`.

Sécurité : le pont n'existe que dans la page principale sur l'origine de Six ; chaque message est vérifié (origine)
côté C# ; une réponse n'est jamais envoyée si la page affichée n'est plus sur Six ; le pont est gelé et ne peut pas
être remplacé par la page ; l'espace local refuse toute autre origine.

**Lien `six://`** : l'app Electron de Six utilise le même protocole. L'app Windows ne le prend que le temps d'une
connexion, puis le rend à l'app qui l'avait (ce qu'il y avait est gardé dans `%LOCALAPPDATA%\Six\protocole-precedent.txt`
et rendu au lancement suivant si l'app s'arrête en pleine connexion).

**Ordre de mise en ligne** : la page en ligne doit avoir le changement de `plateforme.ts` *avant* qu'on distribue
cette version de l'app Windows. Sinon la page en ligne prendrait l'app Windows pour l'app Electron complète.

## Construire et lancer

Il faut le SDK .NET 11 (`winget install Microsoft.DotNet.SDK.11`). Le Windows App SDK est téléchargé par NuGet.

```powershell
cd windows\Six.Windows
dotnet build
dotnet run
```

`SIX_URL` vise un autre serveur, par exemple le serveur de développement :

```powershell
$env:SIX_URL = "http://localhost:3000/cosinus"; dotnet run
```

Version à distribuer (un dossier autonome, sans .NET à installer) :

```powershell
dotnet publish -c Release -r win-x64 -o publish\win-x64
```

## Installer et mettre à jour

Installateur et mises à jour par [Velopack](https://velopack.io) : `SixWindows-windows-Setup.exe` installe l'app pour
la personne seule (sans droits d'administrateur) dans `%LOCALAPPDATA%\SixWindows`, avec le raccourci « Six pour
Windows » (nom distinct de l'app Electron « Six », qui garde le sien) et une entrée dans Paramètres > Applications.
L'identifiant est `SixWindows` et non `Six` : `%LOCALAPPDATA%\Six` garde les données de l'app (profil WebView2,
autorisations) et une désinstallation l'effacerait.

- **Publier une version** : `git tag windows-vX.Y.Z && git push origin windows-vX.Y.Z`. Le workflow
  `.github/workflows/windows.yml` construit l'installateur (x64, autonome) et le publie comme version GitHub du dépôt
  (canal `windows`). Sans étiquette (à la main ou sur une demande de fusion), il construit seulement l'installateur
  (artefact du workflow).
- **Mises à jour** (`MisesAJour.cs`) : 20 s après le lancement, l'app regarde les versions GitHub ; une nouvelle
  version est téléchargée sans rien interrompre et installée à la fermeture de Six. Réglages : `miseAJour.etat`.
- **À la main** : `dotnet publish windows/Six.Windows -c Release -r win-x64 --self-contained -o publier`, puis
  `vpk pack --packId SixWindows --packVersion X.Y.Z --packDir publier --mainExe Six.exe --packTitle "Six pour
  Windows" --icon windows/Six.Windows/Assets/six.ico --channel windows` (`dotnet tool install -g vpk` ;
  `DOTNET_ROLL_FORWARD=Major` si seul .NET 11 est installé).
- Pas encore signé : Windows SmartScreen avertit au premier lancement de l'installateur (« Informations
  complémentaires » > « Exécuter quand même ») tant qu'il n'y a pas de certificat de signature de code.
- `EnableMsixTooling` reste activé dans le projet : sans lui, la publication n'emporte pas les ressources XAML et
  l'app publiée se ferme au lancement.

## Fichiers

| Fichier | Rôle |
|---|---|
| `Six.Windows/Program.cs` | point d'entrée, une seule fenêtre à la fois |
| `Six.Windows/App.xaml(.cs)` | l'application WinUI |
| `Six.Windows/MainWindow.xaml(.cs)` | la fenêtre : barre de titre, WebView2, autorisations, erreurs |
| `Six.Windows/Navigation.cs` | où la fenêtre peut aller (reprise de `apps/bureau/main.cjs`) |
| `Six.Windows/EtatFenetre.cs` | taille et position retenues |
| `Six.Windows/Pont.cs` | `window.sixBureau` : script injecté, messages vérifiés |
| `Six.Windows/ConnexionNavigateur.cs` | connexion dans le navigateur de l'ordinateur |
| `Six.Windows/ProtocoleSix.cs` | lien `six://` pris puis rendu |
| `Six.Windows/ReglagesOrdinateur.cs` | lancer au démarrage, garder éveillé, version |
| `Six.Windows/Fichiers.cs` | Explorateur, sélecteur de dossier, ouvrir un fichier ou un dossier |
| `Six.Windows/Voix.cs` | dictée locale (moteur de transcription de Six) |
| `Six.Windows/EspaceLocal.cs` | espace de travail local (dossiers de l'ordinateur pour Six en ligne) |
| `Six.Windows/Ordinateur.cs`, `AideOrdinateur.cs` | contrôle de l'ordinateur : protections, puis module `ordinateur-windows.ps1` |
| `Six.Windows/Commandes.cs` | commandes PowerShell ou Python lancées par Six |
| `Six.Windows/MisesAJour.cs` | mises à jour (Velopack, versions GitHub `windows-v*`) |
| `Six.Windows/Pastille.cs` | pastille « Six utilise votre ordinateur » et arrêt d'urgence Ctrl+Alt+Échap |
| `Six.Windows/Assets/six.ico` | icône (tirée de `app/apps/web/public/icon-512.png`) |

## Suite prévue

1. ~~Compléter le pont : chemin des fichiers joints, dictée locale, fichiers et dossiers, espace de travail local~~ (fait).
2. ~~Navigateur intégré de Cosinus et du Chat~~ (fait, `Navigateur.cs` : WebView2 posées sur la zone du volet, un profil par discussion) ; barre de saisie flottante et afficheur Word / Excel faits aussi.
3. ~~Pilotage de l'ordinateur~~ (fait) ; ~~terminal de Cosinus~~ (fait, `Terminal.cs`) ; ~~construction SolidWorks~~ (fait, `Cao.cs`).
4. ~~Installateur et mises à jour~~ (fait, Velopack) ; reste la signature de code (certificat) pour SmartScreen.

## Ce que l'app Electron (le .exe « Six ») a et que l'app Windows n'a pas encore (relevé du 10/12)

Depuis rattrapé : navigateur intégré (`Navigateur.cs`), mises à jour pilotées par la page (`MisesAJour.cs`), icône près de l'horloge et Six qui reste ouvert quand on ferme sa fenêtre (`IconeNotification.cs`, `ArrierePlan.cs`), accord dans la conversation (`AccordConversation.cs`), pièces SolidWorks par code (`Cao.cs`, même `executer-cao.ps1`), menu des espaces avec icône, rôle et coche (`Barre.cs`), travail en arrière-plan des discussions du téléphone (`TravailArrierePlan.cs`), lueur sur les bords de l'écran pendant que Six pilote l'ordinateur (`Lueur.cs`), afficheur Word / Excel / PowerPoint du navigateur (`Navigateur.cs`, `MontrerDocumentAsync`), barre de saisie posée par-dessus le site (`NavigateurFlottant.cs`, mêmes `flottant.html/js/css` ; sous Windows un panneau opaque compact découpé à son rectangle, car WinUI ne laisse pas voir une WebView2 à travers une autre), moteur d'agent sur l'ordinateur (`AgentLocal.cs` et `windows/agent/hote-agent.cjs` : le même `agent.cjs` dans un processus Node lié à Six ; Node et le SDK figé par `windows/agent/package-lock.json` sont ajoutés à l'installateur par `windows.yml`, environ 440 Mo avant compression, comme l'installateur Electron).

Comparaison de `app/apps/bureau` (preload.cjs, main.cjs) avec ce dossier :

| Fonction de l'app Electron | Fichiers Electron | Effet de l'absence dans l'app Windows |
|---|---|---|
| Plusieurs comptes (profils) | `profils.cjs` (`profils`) | rien à rattraper pour l'instant : dans l'app Electron aussi, les profils restent coupés (drapeau `--six-profils-v1`) |
| Bulle d'aide de la barre | `bulle.html` | les boutons de la barre ont l'info-bulle de Windows ; la pastille et la lueur sont là (`Pastille.cs`, `Lueur.cs`) |

## SDK de pilotage de l'ordinateur (`Six.Pilote`)

Notre propre SDK pour lire et actionner les fenêtres de Windows, à la place du module PowerShell
`ordinateur-windows.ps1` (phase 1 du SDK de Six ; ensuite : protections partagées, puis moteur d'agent).

| Projet | Rôle |
|---|---|
| `Six.Pilote` | La bibliothèque : UI Automation (lire les fenêtres, activer, remplir), `SendInput` (clics, frappe Unicode, raccourcis), presse-papiers, capture JPEG (GDI + WIC), applications du menu Démarrer. Appels à Windows générés à la compilation par CsWin32 (Microsoft) : aucune dépendance à l'exécution, code compatible NativeAOT. |
| `Six.Pilote.Hote` | `six-pilote.exe` : la bibliothèque en programme autonome (un fichier, .NET compris). Même protocole que le module PowerShell : une commande JSON par ligne sur l'entrée, une réponse par ligne sur la sortie. |
| `Six.Pilote.Tests` | Tests sur une vraie fenêtre d'essai (remplir avec accents et emoji, cliquer, cocher, mot de passe refusé, frappe en arrière-plan, capture, raccourcis, liste des fenêtres comparée à UI Automation). |

- Six pour Windows lance `six-pilote.exe` (publié à côté de `Six.exe`, cible `PubliePilote`) dans son propre
  processus : si une application pilotée se fige, seul le pilote est bloqué et il est relancé. Le module PowerShell
  reste livré en secours. Les protections (accords, applications interdites, clics engageants, arrêt d'urgence)
  restent dans `Ordinateur.cs`, appliquées AVANT chaque commande.
- L'app Electron (`app/apps/bureau`) garde le module PowerShell.
- Différences voulues avec le module PowerShell : les fenêtres réduites sont listées (`reduite: true`) ; la liste
  des fenêtres vient de Windows directement (quelques ms au lieu d'environ 400 ms) ; la frappe est en Unicode, sans
  passer par la disposition du clavier ; coordonnées en vrais pixels sur les écrans à 125 % ou 150 %.
- Commandes en plus du module PowerShell (proposées à l'agent seulement dans Six pour Windows, `ordinateurGestes`) :
  `lire` (tout le texte), `chercher` (dans toute la fenêtre, même hors de l'écran), `attendre_element` (apparition ou
  disparition), `defiler`, `observer` d'une zone (`element`), `choisir` (liste déroulante, y compris les listes
  Win32/WinForms par leurs messages), `double_clic`, `clic_droit`, `glisser`. Les menus ouverts sont lus avec la fenêtre ;
  Chrome, Edge, Electron et Firefox sont relus le temps que leur accessibilité s'ouvre. Protections dans `Ordinateur.cs`
  (mot de passe, actions engageantes, observation préalable ; défiler, lire, chercher et attendre restent permis en mode Plan).
- Tests : `dotnet test windows/Six.Pilote.Tests` (ouvre une petite fenêtre quelques secondes).
