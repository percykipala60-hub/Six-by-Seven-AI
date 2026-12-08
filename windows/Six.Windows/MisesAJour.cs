using Velopack;
using Velopack.Sources;

namespace Six.Windows;

/// <summary>
/// Mises à jour de Six pour Windows (Velopack) : publiées comme versions GitHub du dépôt de Six (étiquettes
/// windows-v*, canal « windows », voir .github/workflows/windows.yml). Au lancement, après un moment, l'app regarde
/// s'il y a une nouvelle version, la télécharge sans rien interrompre, et l'installe quand Six se ferme : le
/// lancement suivant est à jour. Rien ne se passe hors installation (dotnet run, dossier bin) ni hors ligne.
/// </summary>
public static class MisesAJour
{
    public const string Depot = "https://github.com/percykipala60-hub/Six-by-Seven-AI";
    public const string Canal = "windows";

    /// <summary>« a-jour », « recherche », « telechargee » (installée à la fermeture), « non-installee » ou « erreur ».</summary>
    public static string Etat { get; private set; } = "non-installee";
    public static string? NouvelleVersion { get; private set; }
    private static UpdateManager? _gestionnaire;
    private static VelopackAsset? _prete;

    /// <summary>Version installée (Velopack), ou null hors installation.</summary>
    public static string? VersionInstallee => _gestionnaire?.CurrentVersion?.ToString();

    public static async Task VerifierAsync()
    {
        try
        {
            _gestionnaire ??= new UpdateManager(
                new GithubSource(Depot, null, false),
                new UpdateOptions { ExplicitChannel = Canal });
            if (!_gestionnaire.IsInstalled) return;
            Etat = "recherche";
            var info = await _gestionnaire.CheckForUpdatesAsync();
            if (info is null)
            {
                Etat = "a-jour";
                return;
            }
            await _gestionnaire.DownloadUpdatesAsync(info);
            _prete = info.TargetFullRelease;
            NouvelleVersion = _prete.Version.ToString();
            Etat = "telechargee";
        }
        catch (Exception)
        {
            // Hors ligne, GitHub injoignable, version abîmée : on réessaiera au prochain lancement.
            Etat = _gestionnaire?.IsInstalled == true ? "erreur" : "non-installee";
        }
    }

    /// <summary>À la fermeture de Six : la mise à jour téléchargée s'installe, sans fenêtre et sans relancer.</summary>
    public static void InstallerALaFermeture()
    {
        if (_gestionnaire is null || _prete is null) return;
        try
        {
            _gestionnaire.WaitExitThenApplyUpdates(_prete, silent: true, restart: false);
        }
        catch (Exception)
        {
            // Velopack l'appliquera au prochain lancement (SetAutoApplyOnStartup).
        }
    }
}
