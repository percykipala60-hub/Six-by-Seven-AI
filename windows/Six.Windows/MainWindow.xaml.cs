using System.Runtime.InteropServices;
using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Microsoft.Web.WebView2.Core;
using Windows.Graphics;
using Windows.System;

namespace Six.Windows;

/// <summary>
/// La fenêtre de Six : Six en ligne dans WebView2 (moteur d'Edge, déjà présent sur Windows 10 et 11).
///
/// Sécurité (comme l'app Electron) :
/// - profil WebView2 propre à Six (%LOCALAPPDATA%\Six\WebView2), connexions gardées d'un lancement à l'autre ;
/// - la fenêtre ne quitte pas l'origine de Six, sauf le passage par la connexion (voir Navigation) ;
/// - micro, caméra, notifications et presse-papiers : seulement pour Six, jamais pour un autre site ;
/// - pont window.sixBureau (Pont.cs) limité à la connexion par le navigateur et aux réglages, pour Six seulement.
/// </summary>
public sealed partial class MainWindow : Window
{
    private readonly Uri _app = Navigation.AdresseApp();
    private readonly ProfilsWindows _profils;
    private Interface? _interface;
    private readonly ConnexionNavigateur _connexion = new();
    private readonly EspaceLocal _espace;
    private readonly Fichiers _fichiers;
    private readonly SemaphoreSlim _uneQuestion = new(1, 1);
    private readonly Ordinateur _ordinateur;
    private readonly Pastille _pastille;
    private ArretUrgence? _arretUrgence;
    private string? _agentPilote;
    private bool _pilotageWeb;
    private Pont? _pont;
    private readonly Terminaux _terminaux;
    private Navigateur? _navigateur;

    public MainWindow()
    {
        InitializeComponent();
        _profils = new ProfilsWindows(_app);

        _espace = new EspaceLocal(
            Path.Combine(_profils.Dossier, "dossiers-autorises.json"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Six"),
            _app.GetLeftPart(UriPartial.Authority),
            DemanderConfianceAsync);
        _fichiers = new Fichiers(WinRT.Interop.WindowNative.GetWindowHandle(this), _espace);
        _ = Voix.DemarrerAsync();
        // Terminal de Cosinus (Terminal.cs) : la sortie de chaque shell part vers la page.
        _terminaux = new Terminaux(e => DispatcherQueue.TryEnqueue(() => _pont?.Envoyer("terminal", e)));
        Closed += (_, _) => _terminaux.Dispose();
        Closed += (_, _) => FermerTravailleurs();
        Closed += (_, _) => Voix.Arreter();
        Closed += (_, _) => FermerMoteur();
        // Mises à jour (MisesAJour.cs) : regardées un peu après le lancement, installées à la fermeture.
        _ = Task.Delay(TimeSpan.FromSeconds(20)).ContinueWith(_ => MisesAJour.VerifierAsync()).Unwrap();
        Closed += (_, _) => MisesAJour.InstallerALaFermeture();
        MisesAJour.Change += e => DispatcherQueue.TryEnqueue(() => _pont?.Envoyer("mise-a-jour", e));

        // Contrôle de l'ordinateur par Six (Ordinateur.cs) : pastille pendant qu'il pilote, arrêt d'urgence partout.
        _ordinateur = new Ordinateur(Path.Combine(_profils.Dossier, "ordinateur-autorisations.json"), DemanderAccordAsync);
        _pastille = new Pastille(DispatcherQueue, AnnulerPilotage);
        _pastille.Fin += () =>
        {
            _ordinateur.ModeFocus(false);
            _pilotageWeb = false;
            _agentPilote = null;
        };
        _ordinateur.Activite += etape =>
        {
            if (!_pastille.Affichee) _ordinateur.ModeFocus(true);
            _pastille.Signaler(etape);
        };
        _arretUrgence = new ArretUrgence(WinRT.Interop.WindowNative.GetWindowHandle(this), ArreterOrdinateur, AnnulerPilotage);
        _pastille.Raccourci = _arretUrgence;
        Closed += (_, _) =>
        {
            _arretUrgence?.Dispose();
            _arretUrgence = null;
            _pastille.Fermer();
            _ordinateur.Dispose();
        };

        SystemBackdrop = new MicaBackdrop();
        ExtendsContentIntoTitleBar = true;
        SetTitleBar(ZoneGlisser);
        PreparerBarre();
        PreparerHorsLigne();
        AppWindow.TitleBar.PreferredHeightOption = TitleBarHeightOption.Standard; // boutons de Windows de 32 px, à la hauteur de la barre de Six
        AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico"));
        AppWindow.Title = "Six";

        PlacerFenetre();
        // Fermer la fenêtre la cache : Six reste près de l'horloge (ArrierePlan.cs, IconeNotification.cs).
        PreparerArrierePlan();
        Closed += (_, _) => RelancerSiDemande(); // en dernier : après tous les autres gestes de fermeture

        _ = DemarrerAsync();
    }

    // ---------- Moteur web ----------

    private async Task DemarrerAsync()
    {
        try
        {
            var dossier = Path.Combine(_profils.Dossier, "WebView2");
            var environnement = await CoreWebView2Environment.CreateWithOptionsAsync(
                null, dossier, new CoreWebView2EnvironmentOptions { Language = "fr-FR" });
            await Vue.EnsureCoreWebView2Async(environnement);
        }
        catch (Exception e) when (e is COMException or FileNotFoundException)
        {
            MontrerErreur(
                "Le moteur WebView2 est introuvable",
                "Six pour Windows s'affiche avec WebView2, le moteur d'Edge. Installez « Microsoft Edge WebView2 Runtime » "
                + "depuis le site de Microsoft, puis relancez Six.",
                peutReessayer: false);
            return;
        }

        var c = Vue.CoreWebView2;
        var reglages = c.Settings;
        reglages.IsStatusBarEnabled = false; // pas d'adresse affichée en bas au survol d'un lien
        reglages.IsPasswordAutosaveEnabled = false;
        reglages.IsGeneralAutofillEnabled = false;
        reglages.IsSwipeNavigationEnabled = false;
#if DEBUG
        reglages.AreDevToolsEnabled = true;
#else
        reglages.AreDevToolsEnabled = false;
#endif

        c.NavigationStarting += SurDebutNavigation;
        c.NavigationCompleted += SurFinNavigation;
        c.NewWindowRequested += SurNouvelleFenetre;
        c.PermissionRequested += SurDemandeAutorisation;
        c.NotificationReceived += (_, e) =>
        {
            if (!e.Notification.IsSilent && Uri.TryCreate(e.SenderOrigin, UriKind.Absolute, out var origine)
                && Navigation.MemeOrigine(origine, _app))
                MessageBeep(0x40);
        };
        c.DocumentTitleChanged += (_, _) => MettreTitre(c.DocumentTitle);
        // Barre du haut (Barre.cs) : précédent / suivant et espace suivent l'historique de la page.
        c.HistoryChanged += (_, _) => RafraichirBarre();
        c.SourceChanged += (_, _) => RafraichirBarre();
        c.ProcessFailed += SurPanneMoteur;
        c.AddWebResourceRequestedFilter(
            EspaceLocal.Filtre,
            CoreWebView2WebResourceContext.All,
            CoreWebView2WebResourceRequestSourceKinds.All);
        c.WebResourceRequested += SurRequeteEspace;
        // Interface de Six embarquée dans l'app (Interface.cs) : servie depuis le .exe, l'API reste en ligne.
        _selectionInterface = await InterfaceMaj.ChoisirAsync(_app);
        _interface = new Interface(_app, _selectionInterface.Dossier);
        if (_interface.Disponible)
        {
            c.AddWebResourceRequestedFilter(
                _interface.Filtre,
                CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            c.WebResourceRequested += SurRequeteInterface;
        }
        // Navigateur de Cosinus et du Chat (Navigateur.cs) : même moteur, un profil séparé par discussion.
        _navigateur = new Navigateur(
            CalqueNavigateur,
            Vue,
            WinRT.Interop.WindowNative.GetWindowHandle(this),
            () => Vue.CoreWebView2?.Environment,
            (type, donnees) => _pont?.Envoyer(type, donnees),
            _profils.Dossier,
            ConfirmerAsync);
        _navigateur.OngletsBarreChanges += RafraichirOngletsNavigateur;
        _pont = new Pont(c, _app, ExecuterAsync);
        await _pont.InstallerAsync();

        c.Navigate(_app.AbsoluteUri);
    }

    /// <summary>Ce que la page demande par window.sixBureau (déjà vérifié : vient de Six).</summary>
    private async Task<object?> ExecuterAsync(string commande, System.Text.Json.JsonElement args)
    {
        switch (commande)
        {
            case "connexion":
                var url = args.ValueKind == System.Text.Json.JsonValueKind.Object
                    && args.TryGetProperty("url", out var u) ? u.GetString() : null;
                return new { url = await _connexion.OuvrirAsync(url) };
            case "premier-plan":
                RamenerDevant();
                return null;
            case "reglages":
                return ReglagesOrdinateur.Executer(args, _ordinateur);
            case "profils":
                return await _profils.CommanderAsync(
                    args,
                    () => ConfirmerAsync("Déconnecter tous les comptes Six de ce PC ?", "Les comptes devront se reconnecter sur cet ordinateur."),
                    () => DispatcherQueue.TryEnqueue(() => Quitter(relancer: true)));
            case "terminal":
                return _terminaux.Piloter(args);
            case "signaler":
                Signaler(args);
                return null;
            case "theme":
                _ = SuivreThemeAsync();
                return null;
            case "ordinateur":
                if (Texte(args, "action") == "arreter") _pastille.Fermer();
                else if (Texte(args, "action") != "etat") _pilotageWeb = true;
                return await _ordinateur.PiloterAsync(args);
            case "voix-disponible":
                return await Voix.DisponibleAsync();
            case "transcrire":
                return await Voix.TranscrireAsync(args);
            case "montrer-fichier":
                return Fichiers.Montrer(Texte(args, "chemin"));
            case "ouvrir-dossier":
                return await Fichiers.OuvrirDossierAsync(Texte(args, "chemin"));
            case "choisir-dossier":
                return await _fichiers.ChoisirDossierAsync();
            case "ouvrir-vscode":
                return await _fichiers.OuvrirVSCodeAsync(Texte(args, "dossier"));
            case "ouvrir-element":
                return await Fichiers.OuvrirElementAsync(Texte(args, "chemin"), Texte(args, "avec"));
            case "agent":
                return await AgentAsync(args);
            case "travail-arriere-plan":
                return TravailArrierePlan(Texte(args, "chemin"));
            case "accord-recu":
            case "accord-reponse":
                return RecevoirAccord(commande, args);
            case "mise-a-jour":
                switch (Texte(args, "action"))
                {
                    case "telecharger":
                        _ = MisesAJour.TelechargerAsync();
                        return MisesAJour.EtatPage();
                    case "installer":
                        return MisesAJour.InstallerMaintenant();
                    default:
                        return MisesAJour.EtatPage();
                }
            case "navigateur":
                if (_navigateur != null && Texte(args, "action") == "agent")
                {
                    _pilotageWeb = true;
                    _pastille.Signaler("Agit dans le navigateur");
                }
                return _navigateur is null ? false : await _navigateur.PiloterAsync(args);
            default:
                throw new InvalidOperationException("Commande inconnue de l'app Windows.");
        }
    }

    private static string? Texte(System.Text.Json.JsonElement args, string nom) =>
        args.ValueKind == System.Text.Json.JsonValueKind.Object
        && args.TryGetProperty(nom, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String
            ? v.GetString()
            : null;

    /// <summary>Requête de la page vers l'espace de travail local : servie par l'app, jamais par le réseau.</summary>
    private void SurRequeteInterface(CoreWebView2 sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var r = e.Request;
        var rsc = r.Headers.Contains("RSC") && r.Headers.GetHeader("RSC") == "1";
        if (_interface?.Fichier(r.Method, r.Uri, rsc) is not { } fichier) return; // réseau
        try
        {
            e.Response = _interface.Reponse(sender.Environment, fichier);
        }
        catch
        {
            /* fichier illisible : le réseau prend le relais */
        }
    }

    private async void SurRequeteEspace(CoreWebView2 sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var requete = e.Request;
        if (!requete.Uri.StartsWith(EspaceLocal.Filtre[..^1], StringComparison.OrdinalIgnoreCase)) return;
        var report = e.GetDeferral();
        try
        {
            var origine = requete.Headers.Contains("Origin") ? requete.Headers.GetHeader("Origin") : null;
            var reponse = await _espace.RepondreAsync(requete.Method, requete.Uri, origine, async () =>
            {
                if (requete.Content is null) return "";
                using var lecteur = new StreamReader(requete.Content.AsStreamForRead());
                return await lecteur.ReadToEndAsync();
            });
            var entetes = string.Join("\r\n", reponse.Entetes.Select(h => $"{h.Key}: {h.Value}"));
            e.Response = sender.Environment.CreateWebResourceResponse(
                new MemoryStream(reponse.Corps).AsRandomAccessStream(),
                reponse.Statut,
                reponse.Statut < 400 ? "OK" : "Erreur",
                entetes);
        }
        finally
        {
            report.Complete();
        }
    }

    /// <summary>Arrêt d'urgence (Ctrl+Alt+Échap ou « Arrêter » sur la pastille) : tout est retiré, il faudra un nouvel accord.</summary>
    private void ArreterOrdinateur()
    {
        _ordinateur.RappelALOrdre();
        InterrompreTache();
    }

    private void AnnulerPilotage()
    {
        _ordinateur.AnnulerPilotage();
        InterrompreTache();
    }

    private void InterrompreTache()
    {
        if (_agentPilote is { } id) Ecrire(new { t = "arreter", id });
        _agentPilote = null;
        if (_pilotageWeb && Vue.CoreWebView2 is { } c && Uri.TryCreate(c.Source, UriKind.Absolute, out var u)
            && Navigation.MemeOrigine(u, _app))
            _ = c.ExecuteScriptAsync("document.querySelector('button.seven-arreter')?.click()");
        _pilotageWeb = false;
        _pastille.MontrerArret();
    }

    [DllImport("user32.dll")] private static extern bool MessageBeep(uint type);

    /// <summary>
    /// Demande d'accord du contrôle de l'ordinateur, dans la fenêtre de Six : « Refuser » (choisi au clavier par
    /// défaut), « Autoriser cette fois » (jusqu'à la fermeture de Six) et, si possible, « Toujours autoriser ». Comme
    /// pour les dossiers, seul un vrai clic sur un bouton autorise ; tout le reste vaut « non ».
    /// </summary>
    private async Task<string> DemanderAccordAsync(Demande d)
    {
        if (!DispatcherQueue.HasThreadAccess)
        {
            var t = new TaskCompletionSource<Task<string>>();
            if (!DispatcherQueue.TryEnqueue(() => t.SetResult(DemanderAccordAsync(d)))) return "non";
            return await await t.Task;
        }
        await _uneQuestion.WaitAsync();
        try
        {
            if (_pastille.Affichee) _pastille.Signaler("Attend votre accord");
            RamenerDevant();
            if (await AccordDansConversationAsync(d) is { } reponse) return reponse;
            var choix = "non";
            var cadre = new Microsoft.UI.Xaml.Controls.StackPanel { Spacing = 10 };
            cadre.Children.Add(new Microsoft.UI.Xaml.Controls.TextBlock { Text = d.Texte, TextWrapping = TextWrapping.Wrap });
            var element = new Microsoft.UI.Xaml.Controls.StackPanel { Spacing = 2 };
            element.Children.Add(new Microsoft.UI.Xaml.Controls.TextBlock
            {
                Text = $"{d.Nom}  ·  {d.Badge}",
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                TextWrapping = TextWrapping.Wrap,
            });
            if (!string.IsNullOrEmpty(d.Detail))
                element.Children.Add(new Microsoft.UI.Xaml.Controls.TextBlock
                {
                    Text = d.Detail,
                    FontFamily = new FontFamily("Cascadia Mono, Consolas"),
                    FontSize = 12,
                    Opacity = 0.8,
                    TextWrapping = TextWrapping.Wrap,
                    IsTextSelectionEnabled = true,
                });
            cadre.Children.Add(new Microsoft.UI.Xaml.Controls.Border
            {
                Child = element,
                Padding = new Thickness(12),
                CornerRadius = new CornerRadius(8),
                BorderThickness = new Thickness(1),
                BorderBrush = (Brush)Application.Current.Resources["CardStrokeColorDefaultBrush"],
                Background = (Brush)Application.Current.Resources["CardBackgroundFillColorDefaultBrush"],
            });
            var question = new Microsoft.UI.Xaml.Controls.ContentDialog
            {
                XamlRoot = Content.XamlRoot,
                Title = d.Titre,
                Content = new Microsoft.UI.Xaml.Controls.ScrollViewer { Content = cadre, MaxHeight = 360 },
                PrimaryButtonText = "Autoriser cette fois",
                SecondaryButtonText = d.Permanent ? "Toujours autoriser" : "",
                CloseButtonText = "Refuser",
                DefaultButton = Microsoft.UI.Xaml.Controls.ContentDialogButton.Close,
            };
            question.PrimaryButtonClick += (_, _) => choix = "une-fois";
            question.SecondaryButtonClick += (_, _) => choix = "toujours";
            question.Opened += (_, _) =>
            {
                if (Trouver(question, "CloseButton") is Microsoft.UI.Xaml.Controls.Control refuser)
                    refuser.Focus(FocusState.Programmatic);
            };
            var resultat = await question.ShowAsync();
            return resultat switch
            {
                Microsoft.UI.Xaml.Controls.ContentDialogResult.Primary when choix == "une-fois" => "une-fois",
                Microsoft.UI.Xaml.Controls.ContentDialogResult.Secondary when choix == "toujours" => "toujours",
                _ => "non",
            };
        }
        finally
        {
            _uneQuestion.Release();
        }
    }

    /// <summary>Élément nommé dans l'arbre affiché (par exemple un bouton du modèle d'une boîte de dialogue).</summary>
    private static FrameworkElement? Trouver(DependencyObject parent, string nom)
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(parent); i++)
        {
            var enfant = VisualTreeHelper.GetChild(parent, i);
            if (enfant is FrameworkElement { Name: var n } e && n == nom) return e;
            if (Trouver(enfant, nom) is { } trouve) return trouve;
        }
        return null;
    }

    /// <summary>
    /// « Faire confiance à ce dossier ? » : une question à la fois, dans la fenêtre de Six. Le dossier n'est autorisé
    /// que si la personne a vraiment appuyé sur « Autoriser » (événement du bouton) : le seul résultat de ShowAsync ne
    /// suffit pas, il a déjà valu « Autoriser » sans aucun clic. Tout le reste (Refuser, Échap, fenêtre fermée) refuse.
    /// </summary>
    private async Task<bool> DemanderConfianceAsync(string dossier)
    {
        await _uneQuestion.WaitAsync();
        try
        {
            RamenerDevant();
            var autorise = false;
            var question = new Microsoft.UI.Xaml.Controls.ContentDialog
            {
                XamlRoot = Content.XamlRoot,
                Title = "Faire confiance à ce dossier ?",
                Content = "Six y lit et y enregistre des fichiers, et ne touche qu’à ce dossier.\n\n" + dossier,
                PrimaryButtonText = "Autoriser",
                CloseButtonText = "Refuser",
                DefaultButton = Microsoft.UI.Xaml.Controls.ContentDialogButton.Close,
            };
            question.PrimaryButtonClick += (_, _) => autorise = true;
            // Le clavier arrive d'abord sur « Refuser » : une touche Entrée ou Espace égarée ne peut pas autoriser.
            question.Opened += (_, _) =>
            {
                if (Trouver(question, "CloseButton") is Microsoft.UI.Xaml.Controls.Control refuser)
                    refuser.Focus(FocusState.Programmatic);
            };
            var resultatQuestion = await question.ShowAsync();
            return autorise && resultatQuestion == Microsoft.UI.Xaml.Controls.ContentDialogResult.Primary;
        }
        finally
        {
            _uneQuestion.Release();
        }
    }

    /// <summary>Question oui / non du navigateur (effacer ses données) : « Annuler » a le clavier, seul un clic sur « Effacer » vaut oui.</summary>
    private async Task<bool> ConfirmerAsync(string titre, string texte)
    {
        await _uneQuestion.WaitAsync();
        try
        {
            var oui = false;
            var question = new Microsoft.UI.Xaml.Controls.ContentDialog
            {
                XamlRoot = Content.XamlRoot,
                Title = titre,
                Content = texte,
                PrimaryButtonText = "Effacer",
                CloseButtonText = "Annuler",
                DefaultButton = Microsoft.UI.Xaml.Controls.ContentDialogButton.Close,
            };
            question.PrimaryButtonClick += (_, _) => oui = true;
            question.Opened += (_, _) =>
            {
                if (Trouver(question, "CloseButton") is Microsoft.UI.Xaml.Controls.Control annuler)
                    annuler.Focus(FocusState.Programmatic);
            };
            var r = await question.ShowAsync();
            return oui && r == Microsoft.UI.Xaml.Controls.ContentDialogResult.Primary;
        }
        finally
        {
            _uneQuestion.Release();
        }
    }

    /// <summary>Lien six:// reçu de Windows (deuxième lancement de l'app par le navigateur).</summary>
    public void RecevoirLien(string? lien)
    {
        _connexion.Recevoir(lien);
        RamenerDevant();
    }

    private void SurDebutNavigation(CoreWebView2 sender, CoreWebView2NavigationStartingEventArgs e)
    {
        switch (Navigation.Decider(e.Uri, _app))
        {
            case Navigation.Decision.Autoriser:
                // Nouvelle page de Six : le navigateur se cache jusqu'à ce que le volet le replace.
                _navigateur?.Cacher();
                return;
            case Navigation.Decision.NavigateurExterne:
                e.Cancel = true;
                OuvrirDansNavigateur(e.Uri);
                return;
            default:
                e.Cancel = true;
                return;
        }
    }

    private void SurFinNavigation(CoreWebView2 sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        Chargement.IsActive = false;
        Chargement.Visibility = Visibility.Collapsed;
        if (e.IsSuccess)
        {
            Erreur.Visibility = Visibility.Collapsed;
            Vue.Visibility = Visibility.Visible;
            RafraichirBarre();
            _ = SuivreThemeAsync();
            return;
        }
        // Une navigation annulée par nos règles (lien externe) n'est pas une panne.
        if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        // Toute autre panne (hors ligne, connexion coupée ou réinitialisée, serveur arrêté…) : l'écran de Six, jamais
        // la page d'erreur d'Edge, et la page revient toute seule.
        MontrerHorsLigne();
    }

    /// <summary>Lien « nouvel onglet » ou fenêtre surgissante : jamais dans Six, toujours dans le navigateur.</summary>
    private void SurNouvelleFenetre(CoreWebView2 sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var cible) && Navigation.EstWeb(cible))
            OuvrirDansNavigateur(e.Uri);
    }

    private void SurDemandeAutorisation(CoreWebView2 sender, CoreWebView2PermissionRequestedEventArgs e)
    {
        var deSix = Uri.TryCreate(e.Uri, UriKind.Absolute, out var origine) && Navigation.MemeOrigine(origine, _app);
        if (!deSix)
        {
            e.State = CoreWebView2PermissionState.Deny;
            return;
        }
        // Six lui-même : messages vocaux et dictée (micro), scanner du code QR (caméra), avis de fin de réponse
        // (notifications), coller une image (presse-papiers). Windows garde la main : si le micro est coupé dans
        // Paramètres > Confidentialité, il le reste. Le reste (position, capteurs…) : refusé.
        e.State = e.PermissionKind switch
        {
            CoreWebView2PermissionKind.Microphone
                or CoreWebView2PermissionKind.Camera
                or CoreWebView2PermissionKind.Notifications
                or CoreWebView2PermissionKind.ClipboardRead => CoreWebView2PermissionState.Allow,
            _ => CoreWebView2PermissionState.Deny,
        };
        e.SavesInProfile = true;
    }

    private void SurPanneMoteur(CoreWebView2 sender, CoreWebView2ProcessFailedEventArgs e)
    {
        if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited
            or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)
        {
            MontrerErreur(
                "L'affichage de Six s'est arrêté",
                "Cela arrive parfois après une mise en veille. Rechargez pour reprendre là où vous en étiez.",
                peutReessayer: true);
        }
    }

    private static void OuvrirDansNavigateur(string adresse)
    {
        if (Uri.TryCreate(adresse, UriKind.Absolute, out var cible) && Navigation.EstWeb(cible))
            _ = Launcher.LaunchUriAsync(cible);
    }

    // ---------- Affichage ----------

    private void MettreTitre(string titre)
    {
        var t = string.IsNullOrWhiteSpace(titre) ? "Six" : titre.Trim();
        AppWindow.Title = t; // barre des tâches et Alt+Tab
    }

    private void MontrerErreur(string titre, string texte, bool peutReessayer)
    {
        Chargement.IsActive = false;
        Chargement.Visibility = Visibility.Collapsed;
        Vue.Visibility = Visibility.Collapsed;
        _navigateur?.Cacher();
        ErreurTitre.Text = titre;
        ErreurTexte.Text = texte;
        ErreurBouton.Visibility = peutReessayer ? Visibility.Visible : Visibility.Collapsed;
        ArreterReprise();
        Erreur.Background = BarreTitre.Background;
        Erreur.Visibility = Visibility.Visible;
    }

    private void Reessayer_Click(object sender, RoutedEventArgs e)
    {
        ArreterReprise();
        Erreur.Visibility = Visibility.Collapsed;
        Chargement.Visibility = Visibility.Visible;
        Chargement.IsActive = true;
        Vue.Visibility = Visibility.Visible;
        if (Vue.CoreWebView2 is { } c)
        {
            var adresse = Uri.TryCreate(c.Source, UriKind.Absolute, out var u) && Navigation.MemeOrigine(u, _app)
                ? c.Source
                : _app.AbsoluteUri;
            c.Navigate(adresse);
        }
        else
        {
            _ = DemarrerAsync();
        }
    }

    // ---------- Fenêtre ----------

    /// <summary>Deuxième lancement de l'app : cette fenêtre revient devant (et sort de la barre des tâches).</summary>
    public void RamenerDevant()
    {
        if (!AppWindow.IsVisible) AppWindow.Show();
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized } p) p.Restore();
        Activate();
        SetForegroundWindow(Win32Interop.GetWindowFromWindowId(AppWindow.Id));
    }

    private void PlacerFenetre()
    {
        if (AppWindow.Presenter is OverlappedPresenter presentoir)
        {
            // Taille minimale en pixels de l'écran : 470 × 360 points à l'échelle de Windows (125 %, 150 %…), assez pour
            // que la barre du haut tienne entière (Précédent, logo, outils et boutons de Windows).
            var echelle = GetDpiForWindow(Win32Interop.GetWindowFromWindowId(AppWindow.Id)) / 96.0;
            if (echelle <= 0) echelle = 1;
            presentoir.PreferredMinimumWidth = (int)Math.Ceiling(470 * echelle);
            presentoir.PreferredMinimumHeight = (int)Math.Ceiling(360 * echelle);
        }

        var etat = EtatFenetre.Lire();
        var zone = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary).WorkArea;
        if (etat is not null && SurUnEcran(etat))
        {
            AppWindow.MoveAndResize(new RectInt32(etat.X, etat.Y, etat.Largeur, etat.Hauteur));
            if (etat.Agrandie && AppWindow.Presenter is OverlappedPresenter p) p.Maximize();
            return;
        }

        // Premier lancement : 1280 × 820 (ou l'écran s'il est plus petit), centrée.
        var largeur = Math.Min(1280, zone.Width - 40);
        var hauteur = Math.Min(820, zone.Height - 40);
        AppWindow.MoveAndResize(new RectInt32(
            zone.X + (zone.Width - largeur) / 2, zone.Y + (zone.Height - hauteur) / 2, largeur, hauteur));
    }

    /// <summary>La fenêtre retrouvée est encore sur un écran branché (sinon : taille par défaut).</summary>
    private static bool SurUnEcran(EtatFenetre etat)
    {
        var centre = new PointInt32(etat.X + etat.Largeur / 2, etat.Y + 20);
        var ecran = DisplayArea.GetFromPoint(centre, DisplayAreaFallback.None);
        return ecran is not null;
    }

    private void RetenirFenetre()
    {
        var agrandie = AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Maximized };
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized }) return;
        // Agrandie : on garde la taille d'avant pour la prochaine fois qu'elle sera rétrécie.
        if (agrandie && EtatFenetre.Lire() is { } avant)
        {
            (avant with { Agrandie = true }).Enregistrer();
            return;
        }
        var p = AppWindow.Position;
        var t = AppWindow.Size;
        new EtatFenetre(p.X, p.Y, t.Width, t.Height, agrandie).Enregistrer();
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(nint hwnd);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(nint hwnd);
}
