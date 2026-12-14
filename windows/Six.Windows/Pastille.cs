using System.Runtime.InteropServices;
using Microsoft.UI;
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

    public void AppliquerAccent(global::Windows.UI.Color accent)
    {
        if (_accent.Color == accent) return;
        _accent.Color = accent;
        _lueur.AppliquerAccent(accent);
    }

    /// <summary>Une action de Six : la pastille s'affiche (ou reste) et repart pour un moment.</summary>
    public void Signaler(string etape)
    {
        if (_fenetre == null) Ouvrir();
        _lueur.Montrer();
        if (_titre != null)
            _titre.Text = Raccourci?.ActiverEchap() == true
                ? "Six utilise votre PC · Échap pour arrêter"
                : "Six utilise votre PC · Cliquez sur Arrêter";
        if (_etape != null) _etape.Text = Libelle(etape);
        if (_bouton != null)
        {
            _bouton.IsEnabled = true;
            _bouton.Content = "Arrêter";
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
            _bouton.Content = "Arrêté";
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
        var titre = new TextBlock { Text = "Six utilise votre ordinateur", FontWeight = FontWeights.SemiBold, FontSize = 14 };
        _titre = titre;
        _etape = new TextBlock { Text = "Ctrl + Alt + Échap pour l'arrêter", FontSize = 12, Opacity = 0.75, TextTrimming = TextTrimming.CharacterEllipsis };
        _bouton = new Button { Content = "Arrêter", VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(12, 0, 0, 0) };
        _bouton.Click += (_, _) =>
        {
            if (_bouton != null) _bouton.IsEnabled = false;
            _arreter();
        };
        var point = new Microsoft.UI.Xaml.Shapes.Ellipse
        {
            Width = 10,
            Height = 10,
            Fill = _accent,
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(0, 0, 12, 0),
        };
        var textes = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        textes.Children.Add(titre);
        textes.Children.Add(_etape);
        var grille = new Grid { Padding = new Thickness(16, 8, 10, 8) };
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(textes, 1);
        Grid.SetColumn(_bouton, 2);
        grille.Children.Add(point);
        grille.Children.Add(textes);
        grille.Children.Add(_bouton);

        var f = new Window { Title = "Six utilise votre ordinateur", Content = grille, SystemBackdrop = new MicaBackdrop() };
        var presentation = OverlappedPresenter.Create();
        presentation.IsAlwaysOnTop = true;
        presentation.IsResizable = false;
        presentation.IsMaximizable = false;
        presentation.IsMinimizable = false;
        presentation.SetBorderAndTitleBar(true, false);
        f.AppWindow.SetPresenter(presentation);
        f.AppWindow.IsShownInSwitchers = false;
        f.AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico"));
        var echelle = GetDpiForWindow(WinRT.Interop.WindowNative.GetWindowHandle(f)) / 96.0;
        int largeur = (int)(490 * echelle), hauteur = (int)(68 * echelle);
        var zone = DisplayArea.Primary.WorkArea;
        f.AppWindow.MoveAndResize(new global::Windows.Graphics.RectInt32(
            zone.X + (zone.Width - largeur) / 2, zone.Y + (int)(12 * echelle), largeur, hauteur));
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
