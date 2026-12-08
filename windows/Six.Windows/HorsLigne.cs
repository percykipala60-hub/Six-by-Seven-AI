using System.Net.NetworkInformation;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Six.Windows;

/// <summary>
/// Six injoignable : l'écran de Six remplace toujours la page d'erreur d'Edge, et la page revient toute seule.
/// - hors ligne (aucun réseau) : « Vous êtes hors ligne » ;
/// - réseau présent mais Six ne répond pas (mise à jour du serveur, coupure) : « Six revient dans un instant ».
/// Tant que l'écran est affiché, Six vérifie toutes les 4 secondes (et dès que le réseau change) que le serveur
/// répond, puis recharge la page où vous étiez.
/// </summary>
public sealed partial class MainWindow
{
    private static readonly HttpClient Sonde = new() { Timeout = TimeSpan.FromSeconds(4) };
    private Microsoft.UI.Dispatching.DispatcherQueueTimer? _reprise;
    private bool _sondeEnCours;

    private void PreparerHorsLigne()
    {
        try
        {
            ErreurLogo.Source = new BitmapImage(new Uri(Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico")));
        }
        catch
        {
            /* logo absent : l'écran reste lisible */
        }
        NetworkChange.NetworkAvailabilityChanged += (_, _) => DispatcherQueue.TryEnqueue(() => _ = SonderAsync());
        _reprise = DispatcherQueue.CreateTimer();
        _reprise.Interval = TimeSpan.FromSeconds(4);
        _reprise.Tick += (_, _) => _ = SonderAsync();
    }

    /// <summary>Six injoignable : écran de Six (jamais celui d'Edge), puis reprise automatique.</summary>
    private void MontrerHorsLigne()
    {
        var reseau = NetworkInterface.GetIsNetworkAvailable();
        MontrerErreur(
            reseau ? "Six revient dans un instant" : "Vous êtes hors ligne",
            reseau
                ? "Six ne répond pas pour le moment. Votre travail est gardé : la page revient dès que Six répond."
                : "Six a besoin d'Internet. Dès que la connexion revient, vous reprenez là où vous en étiez.",
            peutReessayer: true);
        ErreurAttente.Visibility = Visibility.Visible;
        _reprise?.Start();
    }

    private void ArreterReprise()
    {
        _reprise?.Stop();
        ErreurAttente.Visibility = Visibility.Collapsed;
    }

    /// <summary>Le serveur de Six répond de nouveau : on recharge la page où l'on était.</summary>
    private async Task SonderAsync()
    {
        if (_sondeEnCours || Erreur.Visibility != Visibility.Visible || _reprise is not { IsRunning: true }) return;
        _sondeEnCours = true;
        try
        {
            using var r = await Sonde.GetAsync(new Uri(_app, "/api/version"), HttpCompletionOption.ResponseHeadersRead);
            if (r.IsSuccessStatusCode && Erreur.Visibility == Visibility.Visible) Reessayer_Click(this, new RoutedEventArgs());
        }
        catch
        {
            /* toujours injoignable : prochain essai */
        }
        finally
        {
            _sondeEnCours = false;
        }
    }
}
