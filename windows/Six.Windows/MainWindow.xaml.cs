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
    private readonly ConnexionNavigateur _connexion = new();
    private bool _premierAffichage = true;

    public MainWindow()
    {
        InitializeComponent();

        SystemBackdrop = new MicaBackdrop();
        ExtendsContentIntoTitleBar = true;
        SetTitleBar(BarreTitre);
        AppWindow.TitleBar.PreferredHeightOption = TitleBarHeightOption.Tall;
        AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico"));
        AppWindow.Title = "Six";

        PlacerFenetre();
        AppWindow.Closing += (_, _) => RetenirFenetre();

        _ = DemarrerAsync();
    }

    // ---------- Moteur web ----------

    private async Task DemarrerAsync()
    {
        try
        {
            var dossier = Path.Combine(EtatFenetre.Dossier, "WebView2");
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
        c.DocumentTitleChanged += (_, _) => MettreTitre(c.DocumentTitle);
        c.ProcessFailed += SurPanneMoteur;
        await new Pont(c, _app, ExecuterAsync).InstallerAsync();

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
                return ReglagesOrdinateur.Executer(args);
            default:
                throw new InvalidOperationException("Commande inconnue de l'app Windows.");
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
            _premierAffichage = false;
            Erreur.Visibility = Visibility.Collapsed;
            Vue.Visibility = Visibility.Visible;
            return;
        }
        // Une navigation annulée par nos règles (lien externe) n'est pas une panne.
        if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        if (_premierAffichage
            || e.WebErrorStatus is CoreWebView2WebErrorStatus.Disconnected
                or CoreWebView2WebErrorStatus.HostNameNotResolved
                or CoreWebView2WebErrorStatus.CannotConnect
                or CoreWebView2WebErrorStatus.ConnectionAborted
                or CoreWebView2WebErrorStatus.Timeout)
        {
            MontrerErreur(
                "Six est injoignable",
                "Vérifiez la connexion à Internet de l'ordinateur, puis réessayez.",
                peutReessayer: true);
        }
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
        TitreFenetre.Text = t;
        AppWindow.Title = t; // barre des tâches et Alt+Tab
    }

    private void MontrerErreur(string titre, string texte, bool peutReessayer)
    {
        Chargement.IsActive = false;
        Chargement.Visibility = Visibility.Collapsed;
        Vue.Visibility = Visibility.Collapsed;
        ErreurTitre.Text = titre;
        ErreurTexte.Text = texte;
        ErreurBouton.Visibility = peutReessayer ? Visibility.Visible : Visibility.Collapsed;
        Erreur.Visibility = Visibility.Visible;
    }

    private void Reessayer_Click(object sender, RoutedEventArgs e)
    {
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
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized } p) p.Restore();
        Activate();
        SetForegroundWindow(Win32Interop.GetWindowFromWindowId(AppWindow.Id));
    }

    private void PlacerFenetre()
    {
        if (AppWindow.Presenter is OverlappedPresenter presentoir)
        {
            presentoir.PreferredMinimumWidth = 480;
            presentoir.PreferredMinimumHeight = 360;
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
}
