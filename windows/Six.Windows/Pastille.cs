using System.Runtime.InteropServices;
using Microsoft.UI;
using Windows.UI;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Text;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Six.Windows;

/// <summary>
/// Pastille « Six utilise votre ordinateur » (comme compact.html de l'app Electron) : petite fenêtre toujours
/// au-dessus, en haut au centre de l'écran, affichée pendant que Six pilote l'ordinateur, sans prendre le focus.
/// « Arrêter » coupe le contrôle tout de suite (il faudra un nouvel accord). Elle se retire seule après un moment
/// sans action. Ses boutons ne peuvent pas être cliqués par Six : ses fenêtres sont exclues du contrôle.
/// </summary>
public sealed class Pastille
{
    private static readonly TimeSpan Inactivite = TimeSpan.FromSeconds(25);
    private readonly Action _arreter;
    private readonly DispatcherQueueTimer _minuterie;
    private Window? _fenetre;
    private TextBlock? _etape;
    private TextBlock? _titre;
    private Border? _touche;
    private Border? _cadre;
    private readonly SolidColorBrush _fond = new(Colors.Black);
    private readonly SolidColorBrush _encre = new(Colors.White);
    private readonly SolidColorBrush _teinte = new(Colors.Transparent);
    private readonly SolidColorBrush _bord = new(Colors.Transparent);
    private readonly SolidColorBrush _surAccent = new(Colors.Black);
    private ElementTheme _theme = ElementTheme.Dark;
    public ArretUrgence? Raccourci { get; set; }
    public event Action? Fin;
    private Button? _bouton;
    private readonly SolidColorBrush _accent = new(Colors.DodgerBlue);
    /// <summary>Lueur sur les bords de l'écran, affichée avec la pastille (Lueur.cs).</summary>
    private readonly Lueur _lueur = new();

    public Pastille(DispatcherQueue file, Action arreter)
    {
        _arreter = arreter;
        _minuterie = file.CreateTimer();
        _minuterie.IsRepeating = false;
        _minuterie.Tick += (_, _) => Fermer();
    }

    public bool Affichee => _fenetre != null;

    public void AppliquerTheme(Color fond, Color encre, Color accent, bool sombre, Color lueur)
    {
        _theme = sombre ? ElementTheme.Dark : ElementTheme.Light;
        if (_cadre != null) _cadre.RequestedTheme = _theme;
        _encre.Color = encre;
        _fond.Color = Color.FromArgb(255, (byte)((fond.R * 15 + accent.R) / 16),
            (byte)((fond.G * 15 + accent.G) / 16), (byte)((fond.B * 15 + accent.B) / 16));
        _teinte.Color = Color.FromArgb(36, accent.R, accent.G, accent.B);
        _bord.Color = Color.FromArgb(110, accent.R, accent.G, accent.B);
        static double Canal(byte valeur) => valeur <= 10 ? valeur / 3294.6 : Math.Pow((valeur / 255.0 + 0.055) / 1.055, 2.4);
        var luminance = 0.2126 * Canal(accent.R) + 0.7152 * Canal(accent.G) + 0.0722 * Canal(accent.B);
        _surAccent.Color = luminance > 0.179 ? Colors.Black : Colors.White;
        _accent.Color = accent;
        _lueur.AppliquerAccent(lueur);
    }

    /// <summary>Une action de Six : la pastille s'affiche (ou reste) et repart pour un moment.</summary>
    public void Signaler(string etape)
    {
        if (_fenetre == null) Ouvrir();
        _lueur.Montrer();
        if (_titre != null) _titre.Text = "Six utilise votre PC";
        if (_touche != null) _touche.Visibility = Raccourci?.ActiverEchap() == true ? Visibility.Visible : Visibility.Collapsed;
        if (_etape != null) _etape.Text = Libelle(etape);
        if (_bouton != null)
        {
            _bouton.IsEnabled = true;
            _bouton.Visibility = Visibility.Visible;
        }
        _minuterie.Stop();
        _minuterie.Interval = Inactivite;
        _minuterie.Start();
    }

    /// <summary>Après un arrêt (bouton ou Ctrl+Alt+Échap) : la pastille le dit, puis se retire.</summary>
    public void MontrerArret()
    {
        Raccourci?.LibererEchap();
        if (_fenetre == null) Ouvrir();
        _lueur.Cacher();
        if (_titre != null) _titre.Text = "Pilotage interrompu";
        if (_etape != null) _etape.Text = "Arrêt demandé à Six.";
        if (_bouton != null)
        {
            _bouton.IsEnabled = false;
            _bouton.Visibility = Visibility.Collapsed;
        }
        _minuterie.Stop();
        _minuterie.Interval = TimeSpan.FromSeconds(4);
        _minuterie.Start();
    }

    private static string Libelle(string action) => action switch
    {
        "observer" or "capture" or "fenetres" => "Regarde l'écran",
        "cliquer" => "Clique",
        "double_clic" => "Double-clique",
        "clic_droit" => "Ouvre le menu contextuel",
        "defiler" => "Fait défiler la fenêtre",
        "glisser" => "Déplace un élément",
        "choisir" => "Sélectionne une option",
        "lire" => "Lit la fenêtre",
        "chercher" => "Recherche un élément",
        "attendre_element" => "Attend un élément",
        "remplir" or "taper" => "Écrit",
        "raccourci" => "Raccourci clavier",
        "ouvrir" => "Ouvre une application",
        "focaliser" => "Change de fenêtre",
        "attendre" => "Attend l'application",
        "fermer" => "Ferme une fenêtre",
        "applications" => "Cherche une application",
        _ when action.Length > 0 && char.IsUpper(action[0]) => action,
        _ => "Pilotage en cours",
    };

    private void Ouvrir()
    {
        _titre = new TextBlock { Foreground = _encre, FontWeight = FontWeights.SemiBold, FontSize = 14 };
        _etape = new TextBlock { Foreground = _encre, FontSize = 12, Opacity = 0.75, TextTrimming = TextTrimming.CharacterEllipsis };
        var textes = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Spacing = 1 };
        textes.Children.Add(_titre);
        textes.Children.Add(_etape);

        // Signal d'activité dans la couleur du thème.
        var signal = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2, HorizontalAlignment = HorizontalAlignment.Center };
        foreach (var taille in new[] { 7, 15, 21, 12, 6 })
            signal.Children.Add(new Border { Width = 2.5, Height = taille, Background = _accent,
                CornerRadius = new CornerRadius(2), VerticalAlignment = VerticalAlignment.Center });
        var icone = new Border { Width = 38, Height = 38, CornerRadius = new CornerRadius(19),
            Background = _teinte, Child = signal, VerticalAlignment = VerticalAlignment.Center };

        _touche = new Border
        {
            BorderThickness = new Thickness(1), BorderBrush = _surAccent, CornerRadius = new CornerRadius(5),
            Padding = new Thickness(4, 1, 4, 2), Opacity = 0.9, VerticalAlignment = VerticalAlignment.Center,
            Child = new TextBlock { Text = "Échap", FontSize = 11, Foreground = _surAccent }
        };
        var commande = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 7 };
        commande.Children.Add(new Border { Width = 9, Height = 9, Background = _surAccent,
            CornerRadius = new CornerRadius(2), VerticalAlignment = VerticalAlignment.Center });
        commande.Children.Add(new TextBlock { Text = "Arrêter", FontSize = 13, FontWeight = FontWeights.SemiBold,
            Foreground = _surAccent, VerticalAlignment = VerticalAlignment.Center });
        commande.Children.Add(_touche);
        _bouton = new Button
        {
            Content = commande, Background = _accent, Foreground = _surAccent, BorderThickness = new Thickness(0),
            Padding = new Thickness(14, 0, 11, 0), Height = 36, CornerRadius = new CornerRadius(18),
            VerticalAlignment = VerticalAlignment.Center
        };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(_bouton, "Arrêter le pilotage");
        _bouton.Resources["ButtonBackgroundPointerOver"] = _accent;
        _bouton.Resources["ButtonBackgroundPressed"] = _accent;
        _bouton.PointerEntered += (_, _) => commande.Opacity = 0.75;
        _bouton.PointerExited += (_, _) => commande.Opacity = 1;
        _bouton.Click += (_, _) => _arreter();

        var grille = new Grid { ColumnSpacing = 11 };
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(textes, 1);
        Grid.SetColumn(_bouton, 2);
        grille.Children.Add(icone);
        grille.Children.Add(textes);
        grille.Children.Add(_bouton);
        _cadre = new Border { RequestedTheme = _theme, Background = _fond, BorderBrush = _bord,
            BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(30),
            Padding = new Thickness(10, 0, 11, 0), Child = grille };
        var racine = new Grid { Background = _fond };
        racine.Children.Add(_cadre);
        var f = new Window { Title = "Six utilise votre ordinateur", Content = racine };
        var presentation = OverlappedPresenter.Create();
        presentation.IsAlwaysOnTop = true;
        presentation.IsResizable = false;
        presentation.IsMaximizable = false;
        presentation.IsMinimizable = false;
        presentation.SetBorderAndTitleBar(false, false);
        f.AppWindow.SetPresenter(presentation);
        f.AppWindow.IsShownInSwitchers = false;
        f.AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico"));
        var echelle = GetDpiForWindow(WinRT.Interop.WindowNative.GetWindowHandle(f)) / 96.0;
        int largeur = (int)(380 * echelle), hauteur = (int)(60 * echelle);
        var zone = DisplayArea.Primary.WorkArea;
        f.AppWindow.MoveAndResize(new global::Windows.Graphics.RectInt32(
            zone.X + (zone.Width - largeur) / 2, zone.Y + (int)(12 * echelle), largeur, hauteur));
        var region = CreateRoundRectRgn(0, 0, largeur + 1, hauteur + 1, hauteur, hauteur);
        if (region != 0 && SetWindowRgn(WinRT.Interop.WindowNative.GetWindowHandle(f), region, true) == 0)
            DeleteObject(region);
        f.Closed += (_, _) =>
        {
            if (_fenetre == f) { _fenetre = null; Fermer(); }
        };
        _fenetre = f;
        // Affichée sans prendre le focus : Six travaille dans une autre fenêtre.
        f.AppWindow.Show(activateWindow: false);
    }

    public void Fermer()
    {
        Raccourci?.LibererEchap();
        Fin?.Invoke();
        _titre = null;
        _cadre = null;
        _touche = null;
        _minuterie.Stop();
        _lueur.Cacher();
        var f = _fenetre;
        _fenetre = null;
        _etape = null;
        _bouton = null;
        f?.Close();
    }

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr fenetre);
    [DllImport("gdi32.dll")] private static extern nint CreateRoundRectRgn(int x, int y, int droite, int bas, int largeur, int hauteur);
    [DllImport("user32.dll")] private static extern int SetWindowRgn(nint fenetre, nint region, bool repeindre);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(nint region);
}

/// <summary>
/// Arrêt d'urgence : Ctrl+Alt+Échap, partout dans Windows, tant que Six est ouvert (RegisterHotKey sur la fenêtre de
/// Six ; le message WM_HOTKEY est lu par une sous-classe de la fenêtre).
/// </summary>
public sealed class ArretUrgence : IDisposable
{
    private const int Id = 0x5158;
    private const int IdEchap = Id + 1;
    private bool _echap;
    private readonly bool _ecoute;
    private const uint ModAlt = 0x1, ModControl = 0x2, ModNoRepeat = 0x4000, VkEchap = 0x1B, WmHotkey = 0x0312;
    private readonly IntPtr _fenetre;
    private readonly SousClasse _procedure; // gardée en vie tant que la sous-classe est posée
    private readonly bool _enregistre;

    public ArretUrgence(IntPtr fenetre, Action surArret, Action annuler)
    {
        _fenetre = fenetre;
        _procedure = (h, msg, w, l, _, _) =>
        {
            if (msg == WmHotkey && w == Id) surArret();
            if (msg == WmHotkey && w == IdEchap && _echap) annuler();
            return DefSubclassProc(h, msg, w, l);
        };
        _ecoute = SetWindowSubclass(fenetre, _procedure, Id, IntPtr.Zero);
        // Raccourci déjà pris par une autre application : la pastille et la commande « arreter » restent.
        _enregistre = _ecoute && RegisterHotKey(fenetre, Id, ModControl | ModAlt | ModNoRepeat, VkEchap);
    }

    public bool Actif => _enregistre;

    public bool ActiverEchap() =>
        _echap || (_echap = _ecoute && RegisterHotKey(_fenetre, IdEchap, ModNoRepeat, VkEchap));

    public void LibererEchap()
    {
        if (_echap) UnregisterHotKey(_fenetre, IdEchap);
        _echap = false;
    }

    public void Dispose()
    {
        LibererEchap();
        if (_enregistre) UnregisterHotKey(_fenetre, Id);
        RemoveWindowSubclass(_fenetre, _procedure, Id);
    }

    private delegate IntPtr SousClasse(IntPtr h, uint msg, IntPtr w, IntPtr l, nuint id, IntPtr donnees);

    [DllImport("comctl32.dll")]
    private static extern bool SetWindowSubclass(IntPtr h, SousClasse p, nuint id, IntPtr donnees);

    [DllImport("comctl32.dll")]
    private static extern bool RemoveWindowSubclass(IntPtr h, SousClasse p, nuint id);

    [DllImport("comctl32.dll")]
    private static extern IntPtr DefSubclassProc(IntPtr h, uint msg, IntPtr w, IntPtr l);

    [DllImport("user32.dll")]
    private static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);

    [DllImport("user32.dll")]
    private static extern bool UnregisterHotKey(IntPtr h, int id);
}
