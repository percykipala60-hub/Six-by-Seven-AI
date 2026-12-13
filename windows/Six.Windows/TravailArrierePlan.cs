using System.Text.RegularExpressions;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;

namespace Six.Windows;

/// <summary>
/// Discussion écrite depuis le téléphone, traitée sans l'ouvrir devant la personne (PresenceBureau.tsx), comme les
/// fenêtres « travailleur » de l'app Electron : une page de Six cachée (même moteur, même compte), avec le même pont,
/// qui se ferme au bout de 20 minutes. Seule la page visible de Six peut en lancer ; une page cachée, jamais.
/// </summary>
public sealed partial class MainWindow
{
    private static readonly Regex CheminTravail = new(@"^/cosinus\?c=[\w-]{1,80}$");
    private static readonly TimeSpan TravailMax = TimeSpan.FromMinutes(20);
    private readonly Dictionary<string, WebView2> _travailleurs = new();

    private bool TravailArrierePlan(string? chemin)
    {
        if (chemin is null || !CheminTravail.IsMatch(chemin) || Vue.CoreWebView2?.Environment is not { } env) return false;
        if (_travailleurs.ContainsKey(chemin)) return true;
        // Dans l'arbre de la fenêtre (WebView2 en a besoin pour tourner), invisible et sans clic.
        var vue = new WebView2
        {
            Width = 1,
            Height = 1,
            Opacity = 0,
            IsHitTestVisible = false,
            IsTabStop = false,
        };
        CalqueNavigateur.Children.Add(vue);
        _travailleurs[chemin] = vue;
        _ = DemarrerTravailleurAsync(chemin, vue, env);
        return true;
    }

    private async Task DemarrerTravailleurAsync(string chemin, WebView2 vue, CoreWebView2Environment env)
    {
        void Fermer()
        {
            if (!_travailleurs.Remove(chemin)) return;
            CalqueNavigateur.Children.Remove(vue);
            vue.Close();
        }
        try
        {
            await vue.EnsureCoreWebView2Async(env);
            var c = vue.CoreWebView2;
            c.Settings.AreDevToolsEnabled = false;
            c.Settings.IsPasswordAutosaveEnabled = false;
            c.Settings.IsGeneralAutofillEnabled = false;
            // Rien d'autre que Six : pas d'autre site, pas de fenêtre, aucune autorisation.
            c.NavigationStarting += (_, e) =>
            {
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) || !Navigation.MemeOrigine(u, _app)) e.Cancel = true;
            };
            c.NewWindowRequested += (_, e) => e.Handled = true;
            c.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            c.ProcessFailed += (_, _) => DispatcherQueue.TryEnqueue(Fermer);
            c.AddWebResourceRequestedFilter(EspaceLocal.Filtre, CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
            c.WebResourceRequested += SurRequeteEspace;
            if (_interface?.Disponible == true)
            {
                c.AddWebResourceRequestedFilter(_interface.Filtre, CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
                c.WebResourceRequested += SurRequeteInterface;
            }
            var pont = new Pont(c, _app, (commande, args) =>
                commande == "travail-arriere-plan"
                    || (commande == "profils" && Texte(args, "action") is not ("lire" or "memoriser" or "effacer"))
                    ? Task.FromResult<object?>(false) : ExecuterAsync(commande, args),
                travailleur: true);
            await pont.InstallerAsync();
            c.Navigate(new Uri(_app, chemin).AbsoluteUri);
            await Task.Delay(TravailMax);
        }
        catch
        {
            /* moteur indisponible : la discussion attendra que la personne l'ouvre */
        }
        Fermer();
    }

    private void FermerTravailleurs()
    {
        foreach (var vue in _travailleurs.Values) vue.Close();
        _travailleurs.Clear();
    }
}
