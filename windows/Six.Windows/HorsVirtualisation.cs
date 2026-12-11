using System.Diagnostics;

namespace Six.Windows;

/// <summary>
/// Six lancé depuis une app empaquetée (MSIX) qui virtualise ses fichiers, comme l'app Claude : tout ce que Six écrit
/// dans %LOCALAPPDATA% part alors dans une copie propre à cette app (…\Packages\&lt;app&gt;\LocalCache\Local\Six), et
/// pas dans le vrai dossier de Six. Résultat vécu (11/12) : deux profils WebView2, chacun avec sa connexion et ses
/// autorisations ; selon la façon de lancer Six, il fallait se reconnecter et tout réautoriser.
/// Au lancement, Six le détecte (un fichier témoin écrit dans son dossier réapparaît dans une copie d'app) et se
/// relance par l'Explorateur de Windows, qui le démarre hors de cette virtualisation. Une seule relance : si la
/// relance est encore virtualisée, Six continue tel quel plutôt que de boucler.
/// </summary>
public static class HorsVirtualisation
{
    private const string NomSignal = "Local\\six-sortie-virtualisation";

    /// <summary>Vrai si Six vient de se relancer hors de la virtualisation : ce lancement doit s'arrêter.</summary>
    public static bool RelancerSiVirtualise()
    {
        try
        {
            // Lancement issu d'une relance : on prévient le lancement d'origine et on continue, quoi qu'il arrive.
            if (EventWaitHandle.TryOpenExisting(NomSignal, out var signal))
            {
                using (signal) signal.Set();
                return false;
            }
            if (!EstVirtualise()) return false;

            using var attente = new EventWaitHandle(false, EventResetMode.ManualReset, NomSignal);
            var exe = Environment.ProcessPath;
            if (exe is null) return false;
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{exe}\"") { UseShellExecute = false })?.Dispose();
            // Le nouveau Six signale son démarrage ; sans signal, ce lancement-ci continue (mieux que rien du tout).
            return attente.WaitOne(TimeSpan.FromSeconds(15));
        }
        catch
        {
            return false;
        }
    }

    /// <summary>Un fichier témoin écrit dans %LOCALAPPDATA%\Six atterrit-il dans la copie d'une app empaquetée ?</summary>
    private static bool EstVirtualise()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var paquets = Path.Combine(local, "Packages");
        if (!Directory.Exists(paquets)) return false;
        var nom = $"virtualisation-{Guid.NewGuid():N}.tmp";
        var temoin = Path.Combine(EtatFenetre.Dossier, nom);
        try
        {
            Directory.CreateDirectory(EtatFenetre.Dossier);
            File.WriteAllText(temoin, "");
            foreach (var paquet in Directory.EnumerateDirectories(paquets))
                if (File.Exists(Path.Combine(paquet, "LocalCache", "Local", "Six", nom)))
                    return true;
            return false;
        }
        catch
        {
            return false;
        }
        finally
        {
            try { File.Delete(temoin); } catch { /* témoin vide, sans importance */ }
        }
    }
}
