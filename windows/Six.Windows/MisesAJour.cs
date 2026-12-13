using Velopack;
using Velopack.Sources;

namespace Six.Windows;

/// <summary>
/// Mises à jour de Six pour Windows (Velopack) : publiées comme versions GitHub du dépôt de Six (étiquettes
/// windows-v*, canal « windows », voir .github/workflows/windows.yml). Comme dans l'app Electron (mise-a-jour.cjs) :
/// au lancement, après un moment, l'app regarde s'il y a une nouvelle version et la télécharge sans rien
/// interrompre ; la page (MiseAJourBureau.tsx, pont sixBureau.miseAJour) affiche le bouton, le progrès, et
/// « Redémarrer » l'installe tout de suite. Sans clic, elle s'installe quand Six se ferme. Rien hors installation
/// (dotnet run, dossier bin) ni hors ligne.
/// </summary>
public static class MisesAJour
{
    public const string Depot = "https://github.com/percykipala60-hub/Six-by-Seven-AI";
    public const string Canal = "windows";

    /// <summary>« a-jour », « recherche », « telechargee » (installée à la fermeture), « non-installee » ou « erreur ».</summary>
    public static string Etat { get; private set; } = "non-installee";
    public static string? NouvelleVersion { get; private set; }
    private static UpdateManager? _gestionnaire;
    private static UpdateInfo? _info;
    private static VelopackAsset? _prete;
    private static int _progres;
    private static readonly object Verrou = new();
    private static Task? _verification;
    private static Task? _telechargement;

    /// <summary>Changement d'état, pour la page (événement « mise-a-jour » du pont). Appelé sur n'importe quel fil.</summary>
    public static event Action<object>? Change;

    /// <summary>Version installée (Velopack), ou null hors installation.</summary>
    public static string? VersionInstallee => _gestionnaire?.CurrentVersion?.ToString();

    /// <summary>État au format de la page : aucune, disponible, telechargement, prete, erreur.</summary>
    public static object EtatPage() => new
    {
        etat = Etat switch
        {
            "telechargee" => "prete",
            "telechargement" => "telechargement",
            "disponible" => "disponible",
            "erreur" when _info is not null => "erreur",
            _ => "aucune",
        },
        version = NouvelleVersion,
        progres = _progres,
    };

    private static void Signaler(string etat)
    {
        Etat = etat;
        Change?.Invoke(EtatPage());
    }

    private static UpdateManager Gestionnaire() =>
        _gestionnaire ??= new UpdateManager(new GithubSource(Depot, null, false), new UpdateOptions { ExplicitChannel = Canal });

    public static Task VerifierAsync()
    {
        lock (Verrou)
        {
            if (_prete is not null) return Task.CompletedTask;
            if (_verification is { IsCompleted: false }) return _verification;
            if (_telechargement is { IsCompleted: false }) return _telechargement;
            return _verification = VerifierInterneAsync();
        }
    }

    private static async Task VerifierInterneAsync()
    {
        try
        {
            if (!Gestionnaire().IsInstalled) return;
            Signaler("recherche");
            _info = await _gestionnaire!.CheckForUpdatesAsync();
            if (_info is null)
            {
                NouvelleVersion = null;
                _progres = 0;
                Signaler("a-jour");
                return;
            }
            NouvelleVersion = _info.TargetFullRelease.Version.ToString();
            Signaler("disponible");
            await TelechargerAsync();
        }
        catch (Exception)
        {
            // Hors ligne, GitHub injoignable : on réessaiera au prochain lancement.
            Signaler(_gestionnaire?.IsInstalled == true ? "erreur" : "non-installee");
        }
    }

    /// <summary>Téléchargement (un seul à la fois) ; la page le lance aussi (« Mise à jour disponible », « Réessayer »).</summary>
    public static Task TelechargerAsync()
    {
        lock (Verrou)
        {
            if (_prete is not null || _info is null || _gestionnaire is null || Etat == "recherche")
                return Task.CompletedTask;
            if (_telechargement is { IsCompleted: false }) return _telechargement;
            return _telechargement = TelechargerInterneAsync(_gestionnaire, _info);
        }
    }

    private static async Task TelechargerInterneAsync(UpdateManager gestionnaire, UpdateInfo info)
    {
        try
        {
            _progres = 0;
            Signaler("telechargement");
            var dernier = -1;
            await gestionnaire.DownloadUpdatesAsync(info, p =>
            {
                _progres = p;
                if (p / 5 != dernier / 5) Change?.Invoke(EtatPage());
                dernier = p;
            });
            _prete = info.TargetFullRelease;
            _progres = 100;
            Signaler("telechargee");
        }
        catch (Exception)
        {
            Signaler("erreur");
        }
    }

    /// <summary>« Redémarrer pour mettre à jour » : Six se ferme, s'installe et se rouvre à jour.</summary>
    public static bool InstallerMaintenant()
    {
        if (_gestionnaire is null || _prete is null) return false;
        try
        {
            _gestionnaire.ApplyUpdatesAndRestart(_prete);
            return true;
        }
        catch (Exception)
        {
            return false;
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
