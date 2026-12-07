using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Six.Windows;

/// <summary>
/// Liens six:// (retour de la connexion Google ou Apple). L'app Electron de Six utilise le même protocole : pour ne pas
/// la gêner, l'app Windows ne le prend que le temps d'une connexion, puis rend la main à l'app qui l'avait.
/// Ce qu'il y avait avant est gardé dans %LOCALAPPDATA%\Six\protocole-precedent.txt (rendu au lancement suivant si
/// l'app s'est arrêtée en pleine connexion).
/// </summary>
public static partial class ProtocoleSix
{
    private const string Cle = @"Software\Classes\six";
    private const string Commande = Cle + @"\shell\open\command";
    private const string Absent = "<absent>";

    private static string Sauvegarde => Path.Combine(EtatFenetre.Dossier, "protocole-precedent.txt");
    private static string NotreCommande => $"\"{Environment.ProcessPath}\" \"%1\"";

    /// <summary>Six://… passe par cette app jusqu'à <see cref="Rendre"/>.</summary>
    public static void Prendre()
    {
        try
        {
            using var actuelle = Registry.CurrentUser.OpenSubKey(Commande);
            var avant = actuelle?.GetValue(null) as string;
            if (avant == NotreCommande) return;
            Directory.CreateDirectory(EtatFenetre.Dossier);
            if (!File.Exists(Sauvegarde)) File.WriteAllText(Sauvegarde, avant ?? Absent);

            using var cle = Registry.CurrentUser.CreateSubKey(Cle);
            if (cle.GetValue(null) is null) cle.SetValue(null, "URL:six");
            cle.SetValue("URL Protocol", "");
            using var commande = Registry.CurrentUser.CreateSubKey(Commande);
            commande.SetValue(null, NotreCommande);
        }
        catch
        {
            // Registre inaccessible : la connexion par e-mail reste possible.
        }
    }

    /// <summary>Rend six:// à l'app qui l'avait (ou le retire s'il n'existait pas).</summary>
    public static void Rendre()
    {
        try
        {
            if (!File.Exists(Sauvegarde)) return;
            var avant = File.ReadAllText(Sauvegarde);
            using (var actuelle = Registry.CurrentUser.OpenSubKey(Commande))
            {
                // Une autre app a repris six:// entre-temps : on n'y touche plus.
                if (actuelle?.GetValue(null) as string != NotreCommande)
                {
                    File.Delete(Sauvegarde);
                    return;
                }
            }
            if (avant == Absent) Registry.CurrentUser.DeleteSubKeyTree(Cle, throwOnMissingSubKey: false);
            else
            {
                using var commande = Registry.CurrentUser.CreateSubKey(Commande);
                commande.SetValue(null, avant);
            }
            File.Delete(Sauvegarde);
        }
        catch
        {
            // On réessaiera au prochain lancement.
        }
    }

    /// <summary>Le lien six:// d'une ligne de commande (« "Six.exe" "six://auth?code=…" »), ou null.</summary>
    public static string? LienDans(string? ligne)
    {
        if (string.IsNullOrEmpty(ligne)) return null;
        var m = LienRegex().Match(ligne);
        return m.Success ? m.Value : null;
    }

    [GeneratedRegex("""six://[^\s"]+""", RegexOptions.IgnoreCase)]
    private static partial Regex LienRegex();
}
