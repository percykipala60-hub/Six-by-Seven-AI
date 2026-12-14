using System.Globalization;
using System.Text.Json;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.UI;

namespace Six.Windows;

/// <summary>
/// Barre du haut de Six, la même que dans l'app Electron (apps/bureau/barre.html, barre.js, commandeBarre de main.cjs) :
/// précédent, suivant, recharger, espace (Chat, Cosinus, Responsive), puis Session, VS Code, Fichiers, Terminal et
/// Réglages.
///
/// La page dit ce qu'elle a (window.sixBureau.signaler : connecte, cosinus, chat, volet, session, vscode) ; la barre
/// envoie des commandes fixes à la page (événement « six-bureau »), jamais de code venu d'ailleurs. Le pont annonce la
/// version 2 : la page cache alors ses propres boutons Session, VS Code et volets, qui sont ici.
///
/// Navigateur : celui de l'app (Navigateur.cs), dans le volet du Chat et de Cosinus.
/// </summary>
public sealed partial class MainWindow
{
    private static readonly Dictionary<string, string> Espaces = new()
    {
        ["/chat"] = "Chat",
        ["/cosinus"] = "Cosinus",
        ["/responsive"] = "Responsive",
        ["/reglages"] = "Réglages",
    };

    /// <summary>Ce que la page a signalé (fusionné, comme etatApp dans main.cjs).</summary>
    private readonly Dictionary<string, JsonElement> _etatPage = new();
    private InterfaceMaj.Selection? _selectionInterface;

    private void PreparerBarre()
    {
        BarreTitre.SizeChanged += (_, _) => PlacerZonesCliquables();
        GroupeOutils.SizeChanged += (_, _) => PlacerZonesCliquables();
        AppWindow.Changed += (_, e) =>
        {
            if (e.DidSizeChange || e.DidPresenterChange) PlacerZonesCliquables();
        };
    }

    /// <summary>La page a changé quelque chose (pont : signaler).</summary>
    private void Signaler(JsonElement e)
    {
        if (e.ValueKind != JsonValueKind.Object) return;
        foreach (var p in e.EnumerateObject())
            if (p.Name is "connecte" or "cosinus" or "chat" or "volet" or "terminal" or "session" or "vscode" or "ongletsNavigateurEnHaut")
                _etatPage[p.Name] = p.Value.Clone();
        RafraichirBarre();
    }

    private bool Vrai(string cle) => _etatPage.TryGetValue(cle, out var v) && v.ValueKind == JsonValueKind.True;

    private string? TexteEtat(string cle) =>
        _etatPage.TryGetValue(cle, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private string CheminPage()
    {
        var source = Vue.CoreWebView2?.Source;
        return Uri.TryCreate(source, UriKind.Absolute, out var u) && Navigation.MemeOrigine(u, _app)
            ? u.AbsolutePath
            : "";
    }

    /// <summary>Boutons montrés et enfoncés d'après la page (même logique que barre.js).</summary>
    private void RafraichirBarre()
    {
        if (!DispatcherQueue.HasThreadAccess)
        {
            DispatcherQueue.TryEnqueue(RafraichirBarre);
            return;
        }
        var c = Vue.CoreWebView2;
        var chemin = CheminPage();
        var connecte = Vrai("connecte");
        var cosinus = Vrai("cosinus") && chemin.StartsWith("/cosinus", StringComparison.Ordinal);
        var chat = Vrai("chat") && chemin.StartsWith("/chat", StringComparison.Ordinal);

        BoutonRetour.IsEnabled = c?.CanGoBack == true;
        BoutonAvant.IsEnabled = c?.CanGoForward == true;
        NomEspace.Text = Espaces.TryGetValue(chemin, out var nom) ? "·  " + nom : "";

        // Pas connecté (écran de connexion) : aucun bouton d'outil ni de réglages.
        Montrer(BoutonReglages, connecte);
        BoutonReglages.IsChecked = chemin == "/reglages";
        Montrer(BoutonNavigateur, connecte && (cosinus || chat));
        BoutonNavigateur.IsChecked = TexteEtat("volet") == "navigateur";
        var montrerOnglets = connecte && (cosinus || chat) && BoutonNavigateur.IsChecked == true && Vrai("ongletsNavigateurEnHaut");
        if ((DefilementOnglets.Visibility == Visibility.Visible) != montrerOnglets)
        {
            Montrer(ZoneGlisser, !montrerOnglets);
            Montrer(ZoneGlisserOnglets, montrerOnglets);
            SetTitleBar(montrerOnglets ? ZoneGlisserOnglets : ZoneGlisser);
        }
        Montrer(DefilementOnglets, montrerOnglets);
        Montrer(BoutonNouvelOnglet, montrerOnglets);
        Montrer(BoutonFichiers, connecte && cosinus);
        BoutonFichiers.IsChecked = TexteEtat("volet") == "fichiers";
        Montrer(BoutonTerminal, connecte && cosinus);
        BoutonTerminal.IsChecked = TexteEtat("volet") == "terminal" || Vrai("terminal");
        Montrer(BoutonSession, connecte && (cosinus || chat));
        BoutonSession.IsChecked = Vrai("session");
        Montrer(BoutonVSCode, connecte && cosinus && Vrai("vscode"));
        if (BoutonVSCode.Visibility == Visibility.Visible && LogoVSCode.Source is null)
            LogoVSCode.Source = new SvgImageSource(new Uri(_app, "/visual-studio-code.svg"));

        DispatcherQueue.TryEnqueue(PlacerZonesCliquables);
    }

    private static void Montrer(UIElement e, bool visible) =>
        e.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;

    private void RafraichirOngletsNavigateur(IReadOnlyList<Navigateur.OngletBarre> onglets)
    {
        OngletsNavigateur.Children.Clear();
        foreach (var onglet in onglets)
        {
            var choisir = new Microsoft.UI.Xaml.Controls.Primitives.ToggleButton
            {
                Height = 26, MaxWidth = 155, IsChecked = onglet.Actif,
                Padding = new Thickness(8, 0, 8, 0), IsTabStop = true,
                Content = new TextBlock { Text = onglet.Titre, TextTrimming = TextTrimming.CharacterEllipsis },
            };
            ToolTipService.SetToolTip(choisir, onglet.Titre);
            choisir.Click += async (_, _) => await CommanderOngletAsync("onglet-choisir", onglet.Id);
            var fermer = new Button { Content = "×", Height = 26, Padding = new Thickness(5, 0, 5, 0) };
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(fermer, $"Fermer {onglet.Titre}");
            fermer.Click += async (_, _) => await CommanderOngletAsync("onglet-fermer", onglet.Id);
            var groupe = new StackPanel { Orientation = Orientation.Horizontal };
            groupe.Children.Add(choisir);
            groupe.Children.Add(fermer);
            OngletsNavigateur.Children.Add(groupe);
        }
    }

    private async Task CommanderOngletAsync(string action, int id = 0)
    {
        if (_navigateur is not null && CheminPage() != "" && BoutonNavigateur.IsChecked == true)
            await _navigateur.PiloterAsync(JsonSerializer.SerializeToElement(new { action, id }));
    }

    private async void NouvelOnglet_Click(object sender, RoutedEventArgs e) =>
        await CommanderOngletAsync("onglet-nouveau");

    /// <summary>Commande fixe vers la page (comme versApp de main.cjs) ; seulement si la page est Six.</summary>
    private void VersPage(object detail)
    {
        var c = Vue.CoreWebView2;
        if (c is null || CheminPage() == "") return;
        var json = JsonSerializer.Serialize(detail);
        _ = c.ExecuteScriptAsync($"window.dispatchEvent(new CustomEvent('six-bureau', {{ detail: {json} }}))");
    }

    private void Retour_Click(object sender, RoutedEventArgs e) =>
        _ = Vue.CoreWebView2?.ExecuteScriptAsync("history.back()");

    private void Avant_Click(object sender, RoutedEventArgs e) =>
        _ = Vue.CoreWebView2?.ExecuteScriptAsync("history.forward()");

    private void Recharger_Click(object sender, RoutedEventArgs e) => Vue.CoreWebView2?.Reload();

    private void Espace_Click(object sender, RoutedEventArgs e)
    {
        if (sender is MenuFlyoutItem { Tag: string chemin } && Espaces.ContainsKey(chemin))
            VersPage(new { type = "aller", chemin });
    }

    /// <summary>Espaces du menu, comme menu.html de l'app Electron : nom, rôle, icône (Segoe Fluent Icons).</summary>
    private static readonly (string Chemin, string Nom, string Role, string Icone)[] MenuDesEspaces =
    [
        ("/chat", "Chat", "Discuter librement avec Six", ""),
        ("/cosinus", "Cosinus", "Six travaille pour vous : rapports, recherches, fichiers", ""),
        ("/responsive", "Responsive", "Comprendre une conversation et y répondre", ""),
    ];

    /// <summary>Menu des espaces rempli à l'ouverture : l'espace ouvert est coché, le rôle de chacun en info-bulle.</summary>
    private void MenuEspaces_Opening(object? sender, object e)
    {
        MenuEspaces.Items.Clear();
        var actuel = CheminPage();
        foreach (var (chemin, nom, role, icone) in MenuDesEspaces)
        {
            var element = new RadioMenuFlyoutItem
            {
                Text = nom,
                Tag = chemin,
                GroupName = "espaces",
                IsChecked = actuel.StartsWith(chemin, StringComparison.Ordinal),
                Icon = new FontIcon { Glyph = icone },
            };
            ToolTipService.SetToolTip(element, role);
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetHelpText(element, role);
            element.Click += Espace_Click;
            MenuEspaces.Items.Add(element);
        }
        MenuEspaces.Items.Add(new MenuFlyoutSeparator());
        var versionApp = MisesAJour.VersionInstallee
            ?? typeof(MainWindow).Assembly.GetName().Version?.ToString()
            ?? "inconnue";
        MenuEspaces.Items.Add(new MenuFlyoutItem { Text = $"Six pour Windows · {versionApp}", IsEnabled = false });
        if (_selectionInterface is { } selection)
        {
            var version = selection.Version is { Length: >= 7 } commit ? $" · {commit[..7]}" : "";
            MenuEspaces.Items.Add(new MenuFlyoutItem { Text = $"Interface · {selection.Source}{version}", IsEnabled = false });
            if (selection.DisponibleAuRedemarrage)
                MenuEspaces.Items.Add(new MenuFlyoutItem { Text = "Copie locale prête pour le prochain lancement", IsEnabled = false });
        }
        if (MisesAJour.Etat == "telechargee")
            MenuEspaces.Items.Add(new MenuFlyoutItem { Text = "Mise à jour Windows prête · redémarrage requis", IsEnabled = false });
    }

    private void Reglages_Click(object sender, RoutedEventArgs e)
    {
        VersPage(new { type = "aller", chemin = "/reglages" });
        RafraichirBarre(); // l'état enfoncé suit la page, pas le clic
    }

    private void Navigateur_Click(object sender, RoutedEventArgs e)
    {
        VersPage(new { type = "volet", onglet = "navigateur" });
        RafraichirBarre();
    }

    private void Fichiers_Click(object sender, RoutedEventArgs e)
    {
        VersPage(new { type = "volet", onglet = "fichiers" });
        RafraichirBarre();
    }

    private void Terminal_Click(object sender, RoutedEventArgs e)
    {
        VersPage(new { type = "volet", onglet = "terminal" });
        RafraichirBarre();
    }

    private void Session_Click(object sender, RoutedEventArgs e)
    {
        VersPage(new { type = "session" });
        RafraichirBarre();
    }

    private void VSCode_Click(object sender, RoutedEventArgs e) => VersPage(new { type = "vscode" });

    /// <summary>
    /// Place des boutons de Windows (réduire, agrandir, fermer) laissée libre à droite, et barre resserrée quand la
    /// fenêtre est étroite : le nom de l'espace se retire d'abord, puis Suivant et Recharger. Précédent, le logo et
    /// les outils restent toujours. Seule la partie vide de la barre (ZoneGlisser) déplace la fenêtre.
    /// </summary>
    private void PlacerZonesCliquables()
    {
        if (Content?.XamlRoot is not { } racine) return;
        var echelle = racine.RasterizationScale;
        PlaceBoutonsWindows.Width = new GridLength(Math.Max(0, AppWindow.TitleBar.RightInset / echelle));
        var largeur = BarreTitre.ActualWidth;
        if (largeur <= 0) return;
        NomEspace.Visibility = largeur >= 640 ? Visibility.Visible : Visibility.Collapsed;
        var etroite = largeur < 560;
        BoutonAvant.Visibility = etroite ? Visibility.Collapsed : Visibility.Visible;
        BoutonRecharger.Visibility = etroite ? Visibility.Collapsed : Visibility.Visible;
    }

    private const string LireTheme = """
        (() => {
          const r = getComputedStyle(document.documentElement);
          return {
            fond: r.getPropertyValue('--bg').trim(), texte: r.getPropertyValue('--ink').trim(),
            logoFond: r.getPropertyValue('--icon-bg').trim(), logoEncre: r.getPropertyValue('--icon-ink').trim(),
            accent: r.getPropertyValue('--icon-accent').trim(),
            marque: r.getPropertyValue('--brand').trim()
          };
        })()
        """;

    /// <summary>Couleurs du thème de Six (clair, sombre, couleur) : la barre et les boutons de Windows les suivent.</summary>
    private async Task SuivreThemeAsync()
    {
        var c = Vue.CoreWebView2;
        if (c is null || CheminPage() == "") return;
        string json;
        try
        {
            json = await c.ExecuteScriptAsync(LireTheme);
        }
        catch
        {
            return;
        }
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind != JsonValueKind.Object) return;
        var fond = Couleur(doc.RootElement.GetProperty("fond").GetString());
        var texte = Couleur(doc.RootElement.GetProperty("texte").GetString());
        if (fond is not { } f) return;
        BarreTitre.Background = new SolidColorBrush(f);
        var sombre = 0.2126 * f.R + 0.7152 * f.G + 0.0722 * f.B < 128;
        var encre = texte ?? (sombre ? Colors.White : Colors.Black);
        if (Couleur(doc.RootElement.GetProperty("logoFond").GetString()) is { } logoFond)
            LogoFond.Background = new SolidColorBrush(logoFond);
        if (Couleur(doc.RootElement.GetProperty("logoEncre").GetString()) is { } logoEncre)
            LogoGlyphe.Stroke = new SolidColorBrush(logoEncre);
        var accent = Couleur(doc.RootElement.GetProperty("accent").GetString()) ?? Colors.DodgerBlue;
        LogoTrait.Stroke = new SolidColorBrush(accent);
        var lueur = Couleur(doc.RootElement.GetProperty("marque").GetString()) ?? accent;
        _pastille.AppliquerTheme(f, encre, accent, sombre, lueur);
        if (BarreTitre.Resources["FondSurvol"] is SolidColorBrush survol)
            survol.Color = Color.FromArgb(23, encre.R, encre.G, encre.B);
        if (BarreTitre.Resources["FondActif"] is SolidColorBrush actif)
            actif.Color = Color.FromArgb(38, encre.R, encre.G, encre.B);
        if (Content is FrameworkElement racine)
            racine.RequestedTheme = sombre ? ElementTheme.Dark : ElementTheme.Light;
        var tb = AppWindow.TitleBar;
        var symbole = texte ?? (sombre ? Colors.White : Colors.Black);
        tb.ButtonForegroundColor = symbole;
        tb.ButtonHoverForegroundColor = symbole;
        tb.ButtonBackgroundColor = Colors.Transparent;
        tb.ButtonInactiveBackgroundColor = Colors.Transparent;
        tb.ButtonHoverBackgroundColor = Color.FromArgb(28, symbole.R, symbole.G, symbole.B);
        tb.ButtonPressedBackgroundColor = Color.FromArgb(44, symbole.R, symbole.G, symbole.B);
    }

    /// <summary>« #11141c », « #fff » ou « rgb(17, 20, 28) » ; null sinon.</summary>
    internal static Color? Couleur(string? css)
    {
        if (string.IsNullOrWhiteSpace(css)) return null;
        var t = css.Trim();
        if (t.StartsWith('#'))
        {
            var h = t[1..];
            if (h.Length == 3) h = string.Concat(h.Select(ch => $"{ch}{ch}"));
            if (h.Length is 6 or 8
                && uint.TryParse(h[..6], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var v))
                return Color.FromArgb(255, (byte)(v >> 16), (byte)(v >> 8), (byte)v);
            return null;
        }
        if (t.StartsWith("rgb", StringComparison.OrdinalIgnoreCase))
        {
            var debut = t.IndexOf('(');
            var fin = t.IndexOf(')');
            if (debut < 0 || fin <= debut) return null;
            var parts = t[(debut + 1)..fin].Split([',', ' ', '/'], StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 3
                && byte.TryParse(parts[0], CultureInfo.InvariantCulture, out var r)
                && byte.TryParse(parts[1], CultureInfo.InvariantCulture, out var g)
                && byte.TryParse(parts[2], CultureInfo.InvariantCulture, out var b))
                return Color.FromArgb(255, r, g, b);
        }
        return null;
    }
}
