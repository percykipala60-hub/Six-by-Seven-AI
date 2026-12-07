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

Pas encore : le pont avec la page (`window.sixBureau`). Sans lui, la page se comporte comme sur le web : pas de
navigateur intégré dans Cosinus, pas de pilotage de l'ordinateur, pas de terminal ni de fichiers locaux, et la
connexion Google / Apple se fait dans la fenêtre (et non dans le navigateur de l'ordinateur par `six://auth`).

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
| `Six.Windows/Assets/six.ico` | icône (tirée de `app/apps/web/public/icon-512.png`) |

## Suite prévue

1. **Pont `window.sixBureau`** (WebView2 `AddHostObjectToScript` ou messages) en commençant par la connexion
   (`six://auth` enregistré pour l'utilisateur, relais `/api/connexion/relais`), puis la dictée, les fichiers locaux.
   La page doit pouvoir savoir quelles fonctions l'app native offre : à prévoir dans `apps/web/lib/plateforme.ts`.
2. Navigateur intégré de Cosinus (un second WebView2 posé sur la zone du volet).
3. Pilotage de l'ordinateur et terminal (reprise de `ordinateur.cjs`, `terminal.cjs`).
4. Installateur (MSIX signé ou programme d'installation) et mises à jour.
