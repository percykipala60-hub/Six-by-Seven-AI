using System.IO.Compression;
using System.Text.Json;

namespace Six.Windows;

/// <summary>
/// Quelle interface de Six la fenêtre affiche, sans décalage avec le serveur :
/// - l'interface livrée dans le .exe (dossier « interface ») ;
/// - celles téléchargées depuis GitHub (%LOCALAPPDATA%\Six\interface\&lt;commit&gt;), publiées à chaque mise en ligne
///   par .github/workflows/interface-bureau.yml (fichier interface-&lt;commit&gt;.zip de la version « interface-bureau »).
/// Au lancement, la version en ligne (/api/version) décide :
/// - une interface locale de la même version : elle est servie par l'app (ouverture immédiate) ;
/// - aucune : la page vient du site pour cette fois, et la bonne version se télécharge pour le prochain lancement ;
/// - Six injoignable (hors ligne) : la plus récente des interfaces locales, pour que Six s'ouvre quand même.
/// Avec SIX_URL (serveur de développement), rien n'est servi par l'app : tout vient du serveur visé.
/// </summary>
public static class InterfaceMaj
{
    private const string Depot = "percykipala60-hub/Six-by-Seven-AI";
    private const int Gardees = 3;
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(60) };

    private static string Telechargees =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Six", "interface");

    private static string Embarquee => Path.Combine(AppContext.BaseDirectory, "interface");

    public sealed record Selection(string? Dossier, string? Version, string Source)
    {
        public bool DisponibleAuRedemarrage => Dossier is null && Version is not null
            && File.Exists(Path.Combine(Telechargees, Version, "version-interface.json"));
    }

    public static async Task<Selection> ChoisirAsync(Uri app)
    {
        if (!string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("SIX_URL")))
            return new(null, null, "Serveur de développement");
        var locales = Locales();
        var enLigne = await VersionEnLigneAsync(app);
        if (enLigne is null)
        {
            var locale = locales.FirstOrDefault();
            return new(locale.Dossier, locale.Commit, locale.Dossier is null ? "Site web" : "Copie locale");
        }
        var meme = locales.FirstOrDefault(l => l.Commit == enLigne);
        if (meme.Dossier is not null)
        {
            Nettoyer(enLigne);
            return new(meme.Dossier, meme.Commit, "Copie locale");
        }
        _ = TelechargerAsync(enLigne); // pour le prochain lancement
        return new(null, enLigne, "Site web");
    }

    private static async Task<string?> VersionEnLigneAsync(Uri app)
    {
        try
        {
            using var court = new HttpClient { Timeout = TimeSpan.FromSeconds(2.5) };
            var json = await court.GetStringAsync(new Uri(app, "/api/version"));
            using var doc = JsonDocument.Parse(json);
            var c = doc.RootElement.TryGetProperty("commit", out var v) ? v.GetString() : null;
            return Commit(c);
        }
        catch
        {
            return null;
        }
    }

    /// <summary>Interfaces présentes sur l'ordinateur, la plus récente d'abord.</summary>
    private static List<(string? Dossier, string? Commit, DateTime Date)> Locales()
    {
        var l = new List<(string? Dossier, string? Commit, DateTime Date)>();
        void Ajouter(string dossier)
        {
            var fichier = Path.Combine(dossier, "version-interface.json");
            if (!File.Exists(Path.Combine(dossier, "index.html")) || !File.Exists(fichier)) return;
            try
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(fichier));
                var c = Commit(doc.RootElement.TryGetProperty("commit", out var v) ? v.GetString() : null);
                if (c is not null) l.Add((dossier, c, File.GetLastWriteTimeUtc(fichier)));
            }
            catch
            {
                /* interface abîmée : ignorée */
            }
        }
        Ajouter(Embarquee);
        if (Directory.Exists(Telechargees))
            foreach (var d in Directory.GetDirectories(Telechargees)) Ajouter(d);
        return l.OrderByDescending(x => x.Date).ToList();
    }

    private static async Task TelechargerAsync(string commit)
    {
        var final = Path.Combine(Telechargees, commit);
        if (Directory.Exists(final)) return;
        var temp = final + ".partiel";
        try
        {
            var url = $"https://github.com/{Depot}/releases/download/interface-bureau/interface-{commit}.zip";
            using var r = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            if (!r.IsSuccessStatusCode) return; // pas encore publiée : on réessaiera au prochain lancement
            if (Directory.Exists(temp)) Directory.Delete(temp, recursive: true);
            Directory.CreateDirectory(temp);
            await using (var flux = await r.Content.ReadAsStreamAsync())
            {
                // .NET refuse les entrées qui sortiraient du dossier (« ../ »).
                ZipFile.ExtractToDirectory(flux, temp, overwriteFiles: true);
            }
            // Seulement une interface complète et de la version attendue.
            var lue = Path.Combine(temp, "version-interface.json");
            if (!File.Exists(Path.Combine(temp, "index.html")) || !File.Exists(lue)) throw new InvalidDataException();
            using (var doc = JsonDocument.Parse(await File.ReadAllTextAsync(lue)))
                if (Commit(doc.RootElement.GetProperty("commit").GetString()) != commit) throw new InvalidDataException();
            Directory.Move(temp, final);
            Nettoyer(commit);
        }
        catch
        {
            try
            {
                if (Directory.Exists(temp)) Directory.Delete(temp, recursive: true);
            }
            catch
            {
                /* nettoyé au prochain essai */
            }
        }
    }

    /// <summary>Garde les dernières interfaces téléchargées (et celle utilisée), retire les autres.</summary>
    private static void Nettoyer(string garder)
    {
        try
        {
            if (!Directory.Exists(Telechargees)) return;
            var dossiers = new DirectoryInfo(Telechargees).GetDirectories()
                .OrderByDescending(d => d.LastWriteTimeUtc)
                .ToList();
            foreach (var d in dossiers.Skip(Gardees).Where(d => d.Name != garder)) d.Delete(recursive: true);
        }
        catch
        {
            /* dossier occupé : au prochain lancement */
        }
    }

    /// <summary>Identifiant de version : 40 caractères hexadécimaux (sert aussi de nom de dossier).</summary>
    private static string? Commit(string? c) =>
        c is { Length: 40 } && c.All(Uri.IsHexDigit) ? c.ToLowerInvariant() : null;
}
