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
- taille et position retrouvées au lancement suivant (`%LOCALAPPDATA%\Six\fenetre.json`) ;
- écran « Six est injoignable » avec « Réessayer » quand l'ordinateur est hors ligne, et un message clair si
  WebView2 manque.

## Le pont avec la page (`window.sixBureau`, version 1)

La page de Six reconnaît l'app Windows à `sixBureau.app === 'windows'` (`app/apps/web/lib/plateforme.ts`) :
`plateforme()` vaut « bureau » (réglages de l'app, appareil d'ordinateur), mais `estBureau()` reste réservé à l'app
Electron complète, pour que la page ne propose pas ce que l'app Windows n'a pas encore (navigateur intégré,
environnements, pilotage de l'ordinateur, terminal). Le reste est détecté fonction par fonction par la page.

| Fonction | Rôle |
|---|---|
| `connexion.ouvrir(url)` | connexion Google / Apple dans le navigateur de l'ordinateur (adresse `https://*.supabase.co` seulement), retour par `six://auth?…` |
| `connexion.premierPlan()` | ramène la fenêtre devant à la fin de la connexion |
| `reglages({ action })` | `lire`, `demarrage` (lancer au démarrage, clé Run de l'utilisateur), `eveil` (garder l'ordinateur éveillé tant que Six est ouvert) |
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
| `Six.Windows/Assets/six.ico` | icône (tirée de `app/apps/web/public/icon-512.png`) |

## Suite prévue

1. ~~Compléter le pont : chemin des fichiers joints, dictée locale, fichiers et dossiers, espace de travail local~~ (fait).
2. Navigateur intégré de Cosinus (un second WebView2 posé sur la zone du volet).
3. Pilotage de l'ordinateur et terminal (reprise de `ordinateur.cjs`, `terminal.cjs`).
4. Installateur (MSIX signé ou programme d'installation) et mises à jour.
