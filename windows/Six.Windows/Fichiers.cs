using System.Diagnostics;
using System.Text.RegularExpressions;
using Windows.Storage.Pickers;
using Windows.System;

namespace Six.Windows;

/// <summary>
/// Fichiers et dossiers de l'ordinateur demandés par la page (Volet Fichiers, menu « Ouvrir dans », Cosinus) :
/// mêmes règles que l'app Electron (apps/bureau/main.cjs : six:montrer-fichier, six:ouvrir-dossier,
/// six:choisir-dossier, six:ouvrir-element).
/// - seulement des chemins absolus qui existent ;
/// - rien n'est exécuté : un programme ou un script n'est jamais ouvert par « Ouvrir » ;
/// - un dossier choisi dans le sélecteur est autorisé pour l'espace de travail local.
/// </summary>
public sealed partial class Fichiers(nint fenetre, EspaceLocal espace)
{
    /// <summary>Extensions qui lanceraient un programme : refusées pour « Ouvrir » (liste de main.cjs).</summary>
    [GeneratedRegex(
        @"\.(exe|bat|cmd|com|pif|ps1|psm1|psd1|vb|vbs|vbe|js|jse|ws|wsf|wsh|sct|msi|msp|mst|msc|msix|msixbundle|appx|appxbundle|application|scr|lnk|url|scf|inf|reg|hta|chm|cpl|jar|xll|gadget|diagcab|settingcontent-ms|appref-ms)$",
        RegexOptions.IgnoreCase)]
    private static partial Regex Executable();

    public static bool EstExecutable(string chemin) => Executable().IsMatch(chemin);

    /// <summary>Chemin absolu complet (C:\… ou \\serveur\…), sinon null.</summary>
    public static string? Absolu(string? chemin) =>
        !string.IsNullOrWhiteSpace(chemin) && chemin.IndexOf('\0') < 0 && Path.IsPathFullyQualified(chemin)
            ? Path.GetFullPath(chemin)
            : null;

    /// <summary>Montre le fichier sélectionné dans l'Explorateur (rien n'est ouvert).</summary>
    public static bool Montrer(string? chemin)
    {
        if (Absolu(chemin) is not { } c || !File.Exists(c)) return false;
        Lancer("explorer.exe", $"/select,\"{c}\"");
        return true;
    }

    /// <summary>Ouvre un dossier existant dans l'Explorateur.</summary>
    public static async Task<bool> OuvrirDossierAsync(string? chemin)
    {
        if (Absolu(chemin) is not { } c || !Directory.Exists(c)) return false;
        return await Launcher.LaunchFolderPathAsync(c);
    }

    /// <summary>
    /// Ouvre le dossier local déjà autorisé de la discussion dans VS Code. Sans dossier utilisable, ouvre le
    /// sélecteur Windows. Renvoie « ouvert », « annule » ou « indisponible ».
    /// Le dossier n'est pas ajouté à l'espace de travail de Six.
    /// </summary>
    public async Task<string> OuvrirVSCodeAsync(string? dossierDiscussion)
    {
        try
        {
            if (Absolu(dossierDiscussion) is { } chemin && !chemin.StartsWith(@"\\", StringComparison.Ordinal)
                && espace.EstAutorise(chemin) && Directory.Exists(chemin))
                return await LancerVSCodeAsync(chemin);
            var selecteur = new FolderPicker
            {
                SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
                CommitButtonText = "Ouvrir dans VS Code",
            };
            selecteur.FileTypeFilter.Add("*");
            WinRT.Interop.InitializeWithWindow.Initialize(selecteur, fenetre);
            var dossier = await selecteur.PickSingleFolderAsync();
            if (dossier is null) return "annule";
            if (Absolu(dossier.Path) is not { } c || c.StartsWith(@"\\", StringComparison.Ordinal))
                return "indisponible";
            return await LancerVSCodeAsync(c);
        }
        catch
        {
            return "indisponible";
        }
    }

    private static async Task<string> LancerVSCodeAsync(string dossier) =>
        await Launcher.LaunchUriAsync(
            LienVSCode(dossier, dossier: true),
            new LauncherOptions { TreatAsUntrusted = false }) ? "ouvert" : "indisponible";

    // Encode chaque segment pour que #, %, ? et les accents restent dans le chemin envoyé à VS Code.
    private static Uri LienVSCode(string chemin, bool dossier)
    {
        var segments = chemin.Replace('\\', '/').TrimEnd('/').Split('/');
        for (var i = 1; i < segments.Length; i++)
            segments[i] = Uri.EscapeDataString(segments[i]);
        return new Uri("vscode://file/" + string.Join("/", segments) + (dossier ? "/" : ""));
    }

    /// <summary>Sélecteur de dossier de Windows ; le dossier choisi est autorisé pour l'espace local.</summary>
    public async Task<string?> ChoisirDossierAsync()
    {
        var selecteur = new FolderPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        selecteur.FileTypeFilter.Add("*");
        WinRT.Interop.InitializeWithWindow.Initialize(selecteur, fenetre);
        var dossier = await selecteur.PickSingleFolderAsync();
        if (dossier is null || Absolu(dossier.Path) is not { } c) return null;
        espace.Autoriser(c);
        return c;
    }

    /// <summary>
    /// Menu clic droit de l'explorateur de Cosinus : « defaut » (application de l'ordinateur ; un dossier dans
    /// l'Explorateur), « vscode », « terminal » (PowerShell ouvert dans le dossier). Un programme n'est jamais lancé.
    /// </summary>
    public static async Task<bool> OuvrirElementAsync(string? chemin, string? avec)
    {
        if (Absolu(chemin) is not { } c) return false;
        var dossier = Directory.Exists(c);
        if (!dossier && !File.Exists(c)) return false;
        switch (avec)
        {
            case "defaut":
                if (dossier) return await Launcher.LaunchFolderPathAsync(c);
                if (EstExecutable(c)) return false;
                var fichier = await global::Windows.Storage.StorageFile.GetFileFromPathAsync(c);
                return await Launcher.LaunchFileAsync(fichier);
            case "vscode":
                if (c.StartsWith(@"\\", StringComparison.Ordinal)) return false;
                return await Launcher.LaunchUriAsync(LienVSCode(c, dossier));
            case "terminal":
                var ici = dossier ? c : Path.GetDirectoryName(c);
                if (ici is null) return false;
                var info = new ProcessStartInfo("powershell.exe", "-NoExit")
                {
                    WorkingDirectory = ici,
                    UseShellExecute = true,
                };
                Process.Start(info)?.Dispose();
                return true;
            default:
                return false;
        }
    }

    private static void Lancer(string programme, string arguments)
    {
        using var p = Process.Start(new ProcessStartInfo(programme, arguments) { UseShellExecute = true });
    }
}
