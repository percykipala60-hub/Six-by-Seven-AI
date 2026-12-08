using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Six.Windows;

/// <summary>
/// Terminal de Six (outil « executer_commande » de l'agent), comme apps/bureau/commandes.cjs :
/// - PowerShell ou Python, lancés sur l'ordinateur de la personne ;
/// - commandes dangereuses toujours refusées (formatage, suppression d'un disque, registre, arrêt…) ;
/// - mode Plan : aucune ; mode Manuel : accord demandé pour chaque commande ;
/// - 2 minutes au plus, sortie limitée.
/// </summary>
public static partial class Commandes
{
    private const int DelaiMs = 120_000;
    private const int SortieMax = 20_000;

    private static readonly Regex[] Interdites =
    [
        new(@"\bformat(-volume)?\b", RegexOptions.IgnoreCase),
        new(@"\bdiskpart\b", RegexOptions.IgnoreCase),
        new(@"\bbcdedit\b", RegexOptions.IgnoreCase),
        new(@"\bcipher\s+/w", RegexOptions.IgnoreCase),
        new(@"\bshutdown\b|\bstop-computer\b|\brestart-computer\b", RegexOptions.IgnoreCase),
        new(@"\breg(\.exe)?\s+(delete|add)\b|\bremove-item\s+[^|;]*hk(lm|cu):", RegexOptions.IgnoreCase),
        new(@"\bset-executionpolicy\b", RegexOptions.IgnoreCase),
        new(@"\b(rm|del|rd|rmdir|remove-item)\b[^|;]*\s(-r\b|-recurse\b|/s\b)[^|;]*\s[a-z]:\\?\s*($|[|;])", RegexOptions.IgnoreCase),
        new(@"\b(rm|remove-item)\s+-rf?\s+/(\s|$)", RegexOptions.IgnoreCase),
        new(@"\b(iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod)\b[^;]*\|\s*(iex|invoke-expression)\b", RegexOptions.IgnoreCase),
        new(@"\b(iex|invoke-expression)\s*\(?\s*(\(?\s*new-object|iwr|irm|invoke-webrequest|invoke-restmethod)", RegexOptions.IgnoreCase),
        new(@"\b(net\s+user|net\s+localgroup)\b[^|;]*\s/add\b", RegexOptions.IgnoreCase),
        new(@"\bvssadmin\b[^|;]*delete\b", RegexOptions.IgnoreCase),
    ];

    public static bool Interdite(string commande) => Interdites.Any(r => r.IsMatch(commande));

    /// <summary>Programme principal d'une commande (pour l'accord) : « git status » → « git ».</summary>
    public static string ProgrammeDe(string commande, string langage)
    {
        if (langage == "python") return "python";
        var sansAppel = Regex.Replace(commande.Trim(), @"^&\s*", "");
        var premier = Regex.Split(sansAppel, @"[\s|;&]+")[0];
        premier = Regex.Replace(premier, @"\.exe$", "", RegexOptions.IgnoreCase).ToLowerInvariant();
        return premier.Length > 60 ? premier[..60] : premier;
    }

    public static async Task<JsonObject> ExecuterAsync(
        JsonObject c, string conduite, Func<Demande, Task<string>> demander)
    {
        var commande = (c["commande"] as JsonValue)?.TryGetValue<string>(out var t) == true ? t.Trim() : "";
        var langage = (c["langage"] as JsonValue)?.TryGetValue<string>(out var l) == true && l == "python"
            ? "python" : "powershell";
        if (commande.Length == 0) throw new InvalidOperationException("Commande vide.");
        if (commande.Length > 20_000) throw new InvalidOperationException("Commande trop longue.");
        if (Interdite(commande))
            throw new InvalidOperationException(
                "Commande refusée : elle pourrait abîmer l'ordinateur (formatage, suppression de disque, registre, arrêt…). "
                + "Demande à la personne de la lancer elle-même si elle y tient.");
        var programme = ProgrammeDe(commande, langage);
        if (conduite == "plan")
            throw new InvalidOperationException(
                "Mode Plan : aucune commande n'est lancée. Présente ton plan ; la personne changera de mode pour l'exécuter.");
        if (conduite == "manuel")
        {
            var r = await demander(new Demande(
                $"Autoriser Six à lancer « {programme} » ?",
                "Six veut exécuter cette commande sur votre ordinateur.",
                programme,
                commande.Length > 600 ? commande[..600] : commande,
                "Commande",
                Permanent: false));
            if (r == "non") throw new InvalidOperationException($"La personne a refusé que Six lance « {programme} ».");
        }
        var dossier = (c["dossier"] as JsonValue)?.TryGetValue<string>(out var d) == true ? d : "";
        return await LancerAsync(commande, langage, dossier);
    }

    private static async Task<JsonObject> LancerAsync(string commande, string langage, string dossier)
    {
        var fichier = "";
        var info = new ProcessStartInfo
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            WorkingDirectory = dossier.Length > 0 && Directory.Exists(dossier)
                ? dossier
                : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        };
        info.Environment["PYTHONIOENCODING"] = "utf-8";
        if (langage == "python")
        {
            fichier = Path.Combine(Path.GetTempPath(), $"six-{Environment.ProcessId}-{DateTime.Now.Ticks}.py");
            await File.WriteAllTextAsync(fichier, commande, new UTF8Encoding(false));
            info.FileName = "python";
            info.ArgumentList.Add("-I");
            info.ArgumentList.Add(fichier);
        }
        else
        {
            info.FileName = "powershell.exe";
            foreach (var a in new[] { "-NoProfile", "-NonInteractive", "-Command", commande }) info.ArgumentList.Add(a);
        }

        var chrono = Stopwatch.StartNew();
        var sortie = new StringBuilder();
        var erreurs = new StringBuilder();
        int? code = null;
        try
        {
            using var p = new Process { StartInfo = info };
            p.OutputDataReceived += (_, e) => { lock (sortie) if (e.Data != null && sortie.Length <= SortieMax) sortie.AppendLine(e.Data); };
            p.ErrorDataReceived += (_, e) => { lock (erreurs) if (e.Data != null && erreurs.Length <= SortieMax) erreurs.AppendLine(e.Data); };
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            using var delai = new CancellationTokenSource(DelaiMs);
            try
            {
                await p.WaitForExitAsync(delai.Token);
                code = p.ExitCode;
            }
            catch (OperationCanceledException)
            {
                try { p.Kill(entireProcessTree: true); } catch (Exception) { /* déjà fini */ }
                lock (erreurs) erreurs.Append($"\nArrêtée après {DelaiMs / 1000} s (délai dépassé).");
            }
        }
        catch (System.ComponentModel.Win32Exception e)
        {
            erreurs.Append(e.Message);
        }
        finally
        {
            if (fichier.Length > 0) try { File.Delete(fichier); } catch (IOException) { /* fichier temporaire */ }
        }
        static string Couper(StringBuilder b)
        {
            lock (b) return b.Length > SortieMax ? b.ToString(0, SortieMax) + "\n… (coupé)" : b.ToString();
        }
        return new JsonObject
        {
            ["code"] = code,
            ["sortie"] = Couper(sortie),
            ["erreurs"] = Couper(erreurs),
            ["duree_ms"] = chrono.ElapsedMilliseconds,
        };
    }
}

/// <summary>Une demande d'accord à la personne (fenêtre de Six) ; Permanent : propose « Toujours autoriser ».</summary>
public sealed record Demande(string Titre, string Texte, string Nom, string? Detail, string Badge, bool Permanent = true);
