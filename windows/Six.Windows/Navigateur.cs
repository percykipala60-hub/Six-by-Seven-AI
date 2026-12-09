using System.Text.Json;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using Windows.Storage.Streams;

namespace Six.Windows;

/// <summary>
/// Navigateur intégré de Cosinus (portage partiel de apps/bureau/navigateur.cjs) : une page web affichée dans un second
/// WebView2 posé sur la zone du volet. Ce qui n'est pas encore là (onglets, recherche dans la page, sélection d'éléments,
/// menu, barre flottante, agent sur la page) n'est pas exposé à la page : elle ne montre que ce que l'app sait faire
/// (navigateurIntegre() et les appels optionnels de NavigateurNatif.tsx).
///
/// Sécurité : ce WebView2 n'a pas le pont window.sixBureau (le script n'est installé que dans la vue de Six) ; il a son
/// propre profil (%LOCALAPPDATA%\Six\WebView2-navigateur), refuse les permissions (micro, caméra, notifications) et
/// n'ouvre que des adresses http(s).
/// </summary>
public sealed class Navigateur
{
    private readonly WebView2 _vue;
    private readonly string _dossier;
    private readonly Action<string, object> _envoyer;
    private readonly Func<(double Largeur, double Hauteur)> _zone;
    private Task? _initialisation;
    private bool _chargement;

    public Navigateur(WebView2 vue, string dossier, Action<string, object> envoyer, Func<(double, double)> zone)
    {
        _vue = vue;
        _dossier = dossier;
        _envoyer = envoyer;
        _zone = zone;
    }

    /// <summary>Crée le moteur au premier usage (rien n'est lancé tant que la personne n'ouvre pas le navigateur).</summary>
    public Task InitialiserAsync() => _initialisation ??= InitialiserCoreAsync();

    private async Task InitialiserCoreAsync()
    {
        var environnement = await CoreWebView2Environment.CreateWithOptionsAsync(
            null, _dossier, new CoreWebView2EnvironmentOptions { Language = "fr-FR" });
        await _vue.EnsureCoreWebView2Async(environnement);
        var c = _vue.CoreWebView2;
        c.Settings.IsStatusBarEnabled = false;
        c.Settings.AreDevToolsEnabled = false;
        c.Settings.IsPasswordAutosaveEnabled = false;
        c.Settings.IsGeneralAutofillEnabled = false;
        c.Settings.IsSwipeNavigationEnabled = false;

        c.NavigationStarting += (_, e) =>
        {
            if (!EstAdresseAutorisee(e.Uri)) e.Cancel = true;
            else { _chargement = true; Etat(); }
        };
        c.NavigationCompleted += (_, _) => { _chargement = false; Etat(); };
        c.SourceChanged += (_, _) => Etat();
        c.DocumentTitleChanged += (_, _) => Etat();
        c.HistoryChanged += (_, _) => Etat();
        // Les nouvelles fenêtres restent dans le même volet (pas d'onglets pour l'instant).
        c.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (EstAdresseAutorisee(e.Uri)) c.Navigate(e.Uri);
        };
        // Aucune permission pour les pages du navigateur (micro, caméra, notifications, position…).
        c.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
    }

    private static bool EstAdresseAutorisee(string adresse) =>
        adresse == "about:blank"
        || (Uri.TryCreate(adresse, UriKind.Absolute, out var u) && Navigation.EstWeb(u));

    /// <summary>Commandes venues de la page (window.sixBureau.navigateur), même forme que l'app Electron.</summary>
    public async Task<object?> PiloterAsync(JsonElement args)
    {
        var action = Texte(args, "action") ?? "";
        if (action == "cacher")
        {
            _vue.Visibility = Visibility.Collapsed;
            return null;
        }

        await InitialiserAsync();
        var c = _vue.CoreWebView2;
        switch (action)
        {
            case "afficher":
                Afficher(args.TryGetProperty("bornes", out var bornes) ? bornes : default);
                return null;
            case "ouvrir":
                var url = Texte(args, "url");
                if (url is null || !Uri.TryCreate(url, UriKind.Absolute, out var cible) || !Navigation.EstWeb(cible))
                    return false;
                c.Navigate(cible.AbsoluteUri);
                return true;
            case "retour":
                if (c.CanGoBack) c.GoBack();
                return null;
            case "avant":
                if (c.CanGoForward) c.GoForward();
                return null;
            case "recharger":
                c.Reload();
                return null;
            case "etat":
                Etat();
                return null;
            case "capture":
                return await CaptureAsync(c);
            default:
                throw new InvalidOperationException("Commande de navigateur pas encore disponible dans Six pour Windows.");
        }
    }

    private void Afficher(JsonElement bornes)
    {
        var (largeur, hauteur) = _zone();
        var x = Borne(Nombre(bornes, "x"), 0, largeur);
        var y = Borne(Nombre(bornes, "y"), 0, hauteur);
        _vue.Margin = new Thickness(x, y, 0, 0);
        _vue.Width = Borne(Nombre(bornes, "largeur"), 0, largeur - x);
        _vue.Height = Borne(Nombre(bornes, "hauteur"), 0, hauteur - y);
        _vue.Visibility = Visibility.Visible;
    }

    /// <summary>Image de la page affichée (PNG en data URL), ou null si le navigateur n'est pas visible.</summary>
    private async Task<string?> CaptureAsync(Microsoft.Web.WebView2.Core.CoreWebView2 c)
    {
        if (_vue.Visibility != Visibility.Visible) return null;
        using var flux = new InMemoryRandomAccessStream();
        await c.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, flux);
        if (flux.Size == 0) return null;
        var octets = new byte[flux.Size];
        using var lecteur = new DataReader(flux.GetInputStreamAt(0));
        await lecteur.LoadAsync((uint)flux.Size);
        lecteur.ReadBytes(octets);
        return "data:image/png;base64," + Convert.ToBase64String(octets);
    }

    /// <summary>État de la page pour la barre et le volet (forme de l'app Electron : url, titre, charge…).</summary>
    private void Etat()
    {
        if (_initialisation is null || _initialisation.Status != TaskStatus.RanToCompletion) return;
        var c = _vue.CoreWebView2;
        _envoyer("navigateur-etat", new
        {
            url = c.Source ?? "",
            titre = c.DocumentTitle ?? "",
            charge = _chargement,
            retour = c.CanGoBack,
            avant = c.CanGoForward,
            zoom = 100, // le zoom de la page n'est pas encore exposé par WebView2 dans l'app WinUI
        });
    }

    private static string? Texte(JsonElement args, string nom) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(nom, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString()
            : null;

    private static double Nombre(JsonElement args, string nom) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(nom, out var v) && v.TryGetDouble(out var d)
            ? d
            : 0;

    private static double Borne(double valeur, double min, double max)
    {
        if (double.IsNaN(valeur)) return min;
        return Math.Clamp(valeur, min, Math.Max(min, max));
    }
}
