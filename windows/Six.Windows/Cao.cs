using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Six.Windows;

/// <summary>
/// SolidWorks depuis Six en ligne, portage de app/apps/bureau/cao.cjs : le serveur écrit le programme de la pièce
/// (langage SixCAO, JSON d'opérations) ; l'app le construit ici avec executer-cao.ps1 (le même script que l'app
/// Electron) et renvoie les mesures. Aucune clé ni aucun modèle sur l'ordinateur.
/// Accord : la première pièce demande l'accord (une fois, ou toujours) ; refus = rien n'est lancé. Seul un programme
/// SixCAO est accepté : jamais de commande libre par ce chemin.
/// </summary>
internal sealed class Cao
{
    private static readonly HashSet<string> Operations = ["esquisse", "extrusion", "enlevement", "revolution"];
    private static string Script => Path.Combine(AppContext.BaseDirectory, "executer-cao.ps1");

    private readonly Func<Demande, Task<string>> _demander;
    private readonly string _stockage;
    private bool _toujours;
    private bool _uneFois;

    public Cao(string stockage, Func<Demande, Task<string>> demander)
    {
        _stockage = stockage;
        _demander = demander;
        try
        {
            _toujours = JsonNode.Parse(File.ReadAllText(stockage))?["toujours"]?.GetValue<bool>() == true;
        }
        catch
        {
            /* pas encore d'accord permanent */
        }
    }

    /// <summary>Le programme reçu est bien un programme SixCAO (et rien d'autre).</summary>
    internal static bool ProgrammeValide(JsonNode? p) =>
        p is JsonObject o
        && o["operations"] is JsonArray ops
        && ops.Count is > 0 and <= 200
        && ops.All(x => x is JsonObject op && op["op"] is JsonValue v && v.TryGetValue<string>(out var nom) && Operations.Contains(nom));

    /// <summary>Documents\Six\pieces, ou le sous-dossier « pieces » de l'environnement choisi.</summary>
    private static string DossierPieces(string? dossier)
    {
        var baseDossier = !string.IsNullOrEmpty(dossier) && Path.IsPathFullyQualified(dossier)
            ? dossier
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Six");
        var d = Path.Combine(baseDossier, "pieces");
        Directory.CreateDirectory(d);
        return d;
    }

    private async Task ExigerAccordAsync()
    {
        if (_toujours || _uneFois) return;
        var r = await _demander(new Demande(
            "Autoriser Six à construire des pièces dans SolidWorks ?",
            "Six ouvre SolidWorks et construit la pièce par code, puis l’enregistre dans vos documents.",
            "SolidWorks", "Construction de pièces par code", "Pièce"));
        if (r == "toujours")
        {
            _toujours = true;
            try
            {
                File.WriteAllText(_stockage, "{\"toujours\":true}");
            }
            catch
            {
                /* valable jusqu'à la fermeture */
            }
        }
        else if (r == "une-fois") _uneFois = true;
        else throw new InvalidOperationException("La personne a refusé que Six construise la pièce dans SolidWorks.");
    }

    /// <summary>Construit le programme et renvoie les mesures (ou une erreur lisible).</summary>
    public async Task<JsonNode?> ConstruireAsync(JsonObject c)
    {
        if (!ProgrammeValide(c["programme"])) throw new InvalidOperationException("Programme de pièce invalide.");
        await ExigerAccordAsync();
        var enregistrer = DossierPieces(c["dossier"] is JsonValue dv && dv.TryGetValue<string>(out var d) ? d : null);
        var tmp = Directory.CreateTempSubdirectory("six-cao-").FullName;
        var fichier = Path.Combine(tmp, "piece.json");
        var programme = c["programme"]!.DeepClone().AsObject();
        programme["id"] = $"piece-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        await File.WriteAllTextAsync(fichier, programme.ToJsonString(), new UTF8Encoding(false));
        try
        {
            var demarrage = new ProcessStartInfo("powershell.exe")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
            };
            foreach (var a in new[] { "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", Script, "-Entree", fichier, "-Enregistrer", enregistrer })
                demarrage.ArgumentList.Add(a);
            string? sortie = null;
            using (var p = Process.Start(demarrage))
            {
                if (p is not null)
                {
                    var lecture = p.StandardOutput.ReadToEndAsync();
                    _ = p.StandardError.ReadToEndAsync();
                    // Le premier lancement de SolidWorks peut prendre plus d'une minute.
                    using var limite = new CancellationTokenSource(TimeSpan.FromMinutes(3));
                    try
                    {
                        await p.WaitForExitAsync(limite.Token);
                        sortie = await lecture;
                    }
                    catch (OperationCanceledException)
                    {
                        try { p.Kill(true); } catch { /* déjà fini */ }
                    }
                }
            }
            var ligne = sortie?.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.StartsWith('{'));
            if (ligne is null)
                throw new InvalidOperationException("SolidWorks n’a pas répondu (est-il installé sur cet ordinateur ?).");
            var resultat = JsonNode.Parse(ligne)?.AsObject() ?? new JsonObject();
            resultat["dossier"] = enregistrer;
            return resultat;
        }
        finally
        {
            try { Directory.Delete(tmp, true); } catch { /* fichier encore ouvert : le dossier temporaire reste */ }
        }
    }

    /// <summary>Arrêt d'urgence ou « Oublier les autorisations » : l'accord sera redemandé.</summary>
    public void Oublier()
    {
        _toujours = false;
        _uneFois = false;
        try { File.Delete(_stockage); } catch { /* rien à oublier */ }
    }
}
