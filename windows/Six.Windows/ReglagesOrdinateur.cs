using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Win32;

namespace Six.Windows;

/// <summary>
/// Réglages → Application de bureau : lancer au démarrage, garder l'ordinateur éveillé, version, et autorisations
/// permanentes du contrôle de l'ordinateur (et leur retrait). Mêmes actions que l'app Electron (six:reglages-bureau).
/// </summary>
public static class ReglagesOrdinateur
{
    private const string CleDemarrage = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string NomDemarrage = "Six (Windows)";
    private static bool _eveil;

    public static object Executer(JsonElement commande, Ordinateur ordinateur)
    {
        if (commande.ValueKind != JsonValueKind.Object) throw new ArgumentException("Réglage invalide.");
        var action = commande.TryGetProperty("action", out var a) ? a.GetString() : null;
        var valeur = commande.TryGetProperty("valeur", out var v) && v.ValueKind == JsonValueKind.True;
        switch (action)
        {
            case "lire":
                break;
            case "demarrage":
                LancerAuDemarrage(valeur);
                break;
            case "eveil":
                GarderEveille(valeur);
                break;
            case "retirer-autorisations":
                ordinateur.RetirerAutorisations();
                break;
            default:
                throw new ArgumentException("Réglage inconnu.");
        }
        return new
        {
            version = Version(),
            demarrage = LanceAuDemarrage(),
            eveil = _eveil,
            autorisations = ordinateur.Autorisations(),
            // État des mises à jour (MisesAJour.cs) : « telechargee » = installée à la fermeture de Six.
            miseAJour = new { etat = MisesAJour.Etat, version = MisesAJour.NouvelleVersion },
        };
    }

    private static string Version()
    {
        if (MisesAJour.VersionInstallee is { } installee) return $"{installee} (Windows)";
        var v = Assembly.GetExecutingAssembly().GetName().Version ?? new Version(0, 1, 0);
        return $"{v.Major}.{v.Minor}.{v.Build} (Windows)";
    }

    private static string CommandeDemarrage => $"\"{Environment.ProcessPath}\"";

    private static bool LanceAuDemarrage()
    {
        using var cle = Registry.CurrentUser.OpenSubKey(CleDemarrage);
        return cle?.GetValue(NomDemarrage) as string == CommandeDemarrage;
    }

    /// <summary>Désinstallation : Six ne se lance plus au démarrage de Windows.</summary>
    public static void RetirerDuDemarrage()
    {
        try
        {
            LancerAuDemarrage(false);
        }
        catch (Exception)
        {
            // registre inaccessible : rien d'autre à faire
        }
    }

    private static void LancerAuDemarrage(bool oui)
    {
        using var cle = Registry.CurrentUser.CreateSubKey(CleDemarrage);
        if (oui) cle.SetValue(NomDemarrage, CommandeDemarrage);
        else cle.DeleteValue(NomDemarrage, throwOnMissingValue: false);
    }

    /// <summary>
    /// Empêche la mise en veille tant que Six est ouvert (l'écran peut s'éteindre). Appelé sur le fil de l'interface,
    /// qui vit aussi longtemps que l'app ; Windows lève la demande de lui-même quand l'app se ferme.
    /// </summary>
    private static void GarderEveille(bool oui)
    {
        const uint continu = 0x80000000, systeme = 0x00000001;
        if (SetThreadExecutionState(oui ? continu | systeme : continu) != 0) _eveil = oui;
    }

    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint etat);
}
