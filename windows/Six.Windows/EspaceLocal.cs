using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Web;

namespace Six.Windows;

/// <summary>
/// Espace de travail local servi par l'app (adresse https://espace.six.invalid/api/sixtouch/espace?…). Le site en ligne ne
/// voit pas le disque de l'ordinateur : c'est l'app qui lit et écrit. Portage de apps/bureau/fichiers.cjs : mêmes
/// questions, mêmes réponses, mêmes limites.
///
/// Sécurité :
/// - seuls les dossiers choisis par la personne (sélecteur de dossier) ou autorisés par elle (fenêtre de confirmation,
///   une fois par dossier) sont accessibles ; jamais en dehors (chemins relatifs vérifiés, liens symboliques ignorés,
///   fichiers et dossiers cachés exclus) ;
/// - seule la page de Six peut demander (origine vérifiée ici, et par WebView2 : AllowedOrigins du protocole).
/// </summary>
public sealed partial class EspaceLocal
{
    /// <summary>
    /// Adresse de l'espace. WebView2 ne laisse pas fetch() appeler un protocole maison (six-espace://, comme dans
    /// l'app Electron) : l'app intercepte donc cette adresse https. Le domaine .invalid est réservé et n'existe sur
    /// aucun réseau : si l'interception manquait, rien ne partirait de l'ordinateur.
    /// </summary>
    public const string Adresse = "https://espace.six.invalid/api/sixtouch/espace";
    public const string Filtre = "https://espace.six.invalid/*";

    private const int FichiersMax = 500;
    private const int ProfondeurMax = 4;
    private const int NiveauMax = 1000;
    private const long LectureMax = 25L * 1024 * 1024;
    private const int EcritureMax = 2 * 1024 * 1024;
    private const int CorpsMax = 36_000_000;
    private const string Resultats = "resultats";

    private static readonly Dictionary<string, string> Types = new(StringComparer.OrdinalIgnoreCase)
    {
        [".txt"] = "text/plain; charset=utf-8",
        [".md"] = "text/markdown; charset=utf-8",
        [".csv"] = "text/csv; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".html"] = "text/plain; charset=utf-8",
        [".pdf"] = "application/pdf",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif",
        [".webp"] = "image/webp",
        [".svg"] = "image/svg+xml",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".mp4"] = "video/mp4",
    };

    private readonly string _fichierAutorises;
    private readonly string _origine;
    private readonly Func<string, Task<bool>> _demander;
    private readonly HashSet<string> _autorises;
    private readonly object _verrou = new();

    /// <param name="fichierAutorises">Liste des dossiers autorisés, gardée d'un lancement à l'autre.</param>
    /// <param name="defaut">Dossier proposé par défaut (Documents\Six).</param>
    /// <param name="origine">Origine de Six (https://app.sixbysevenai.com).</param>
    /// <param name="demander">Demande à la personne si elle fait confiance à un dossier.</param>
    public EspaceLocal(string fichierAutorises, string defaut, string origine, Func<string, Task<bool>> demander)
    {
        _fichierAutorises = fichierAutorises;
        Defaut = defaut;
        _origine = origine;
        _demander = demander;
        _autorises = new HashSet<string>(StringComparer.Ordinal);
        try
        {
            foreach (var d in JsonSerializer.Deserialize<string[]>(File.ReadAllText(fichierAutorises)) ?? [])
                _autorises.Add(d);
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            /* premier lancement */
        }
    }

    public string Defaut { get; }

    private static string Cle(string dossier) => Path.GetFullPath(dossier).TrimEnd('\\').ToLowerInvariant();

    /// <summary>Dossier choisi par la personne dans le sélecteur : autorisé d'office.</summary>
    public void Autoriser(string dossier)
    {
        if (!Path.IsPathFullyQualified(dossier)) return;
        lock (_verrou)
        {
            if (!_autorises.Add(Cle(dossier))) return;
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_fichierAutorises)!);
                File.WriteAllText(_fichierAutorises, JsonSerializer.Serialize(_autorises.ToArray()));
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                /* sans effet durable */
            }
        }
    }

    internal bool EstAutorise(string dossier)
    {
        lock (_verrou) return _autorises.Contains(Cle(dossier));
    }

    /// <summary>Dossier de travail permis (déjà autorisé, ou accordé maintenant par la personne), comme espaceLocal.racine.</summary>
    public Task<string?> RacinePermiseAsync(string? d) => RacineAsync(d);

    private async Task<string?> RacineAsync(string? d)
    {
        if (string.IsNullOrEmpty(d))
        {
            try
            {
                Directory.CreateDirectory(Defaut);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                /* lu plus loin comme introuvable */
            }
            return Defaut;
        }
        if (!Path.IsPathFullyQualified(d) || d.IndexOf('\0') >= 0 || !Directory.Exists(d)) return null;
        if (!EstAutorise(d))
        {
            if (!await _demander(Path.GetFullPath(d))) return null;
            Autoriser(d);
        }
        return Path.GetFullPath(d);
    }

    /// <summary>Chemin relatif sûr sous la racine (ni « .. », ni absolu, ni élément caché), sinon null.</summary>
    public static string? CheminSur(string racine, string? relatif)
    {
        if (relatif is null || relatif.Length > 1000 || relatif.IndexOf('\0') >= 0) return null;
        if (Path.IsPathRooted(relatif)) return null;
        string abs;
        try
        {
            abs = Path.GetFullPath(Path.Combine(racine, relatif));
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return null;
        }
        var rel = Path.GetRelativePath(racine, abs);
        if (rel == ".") return abs;
        if (rel.StartsWith("..", StringComparison.Ordinal) || Path.IsPathRooted(rel)) return null;
        if (rel.Split(Path.DirectorySeparatorChar).Any(p => p.StartsWith('.'))) return null;
        return abs;
    }

    private static bool Ignore(FileSystemInfo e) =>
        e.Name.StartsWith('.') || e.LinkTarget is not null || e.Attributes.HasFlag(FileAttributes.ReparsePoint);

    private static double Maj(FileSystemInfo e) =>
        (e.LastWriteTimeUtc - DateTime.UnixEpoch).TotalMilliseconds;

    private static string Relatif(string racine, string abs) =>
        Path.GetRelativePath(racine, abs).Replace('\\', '/');

    private static List<object> Lister(string racine)
    {
        var sortie = new List<object>();
        void Parcourir(DirectoryInfo dossier, int profondeur)
        {
            if (sortie.Count >= FichiersMax || profondeur > ProfondeurMax) return;
            IEnumerable<FileSystemInfo> entrees;
            try
            {
                entrees = dossier.EnumerateFileSystemInfos().OrderBy(e => e.Name, StringComparer.Ordinal).ToList();
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                return;
            }
            foreach (var e in entrees)
            {
                if (sortie.Count >= FichiersMax) return;
                if (Ignore(e) || e.Name == "node_modules") continue;
                if (e is DirectoryInfo d) Parcourir(d, profondeur + 1);
                else if (e is FileInfo f)
                    sortie.Add(new { chemin = Relatif(racine, f.FullName), taille = f.Length, maj = Maj(f) });
            }
        }
        Parcourir(new DirectoryInfo(racine), 0);
        return sortie;
    }

    private static List<Entree>? Niveau(string racine, string? relatif)
    {
        var abs = string.IsNullOrEmpty(relatif) ? racine : CheminSur(racine, relatif);
        if (abs is null || !Directory.Exists(abs)) return null;
        var sortie = new List<Entree>();
        try
        {
            foreach (var e in new DirectoryInfo(abs).EnumerateFileSystemInfos())
            {
                if (sortie.Count >= NiveauMax) break;
                if (Ignore(e)) continue;
                var dossier = e is DirectoryInfo;
                sortie.Add(new Entree(
                    e.Name, Relatif(racine, e.FullName), dossier ? "dossier" : "fichier",
                    dossier ? 0 : ((FileInfo)e).Length, Maj(e)));
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
        var fr = StringComparer.Create(new System.Globalization.CultureInfo("fr-FR"), ignoreCase: false);
        return sortie
            .OrderBy(e => e.type == "dossier" ? 0 : 1)
            .ThenBy(e => e.nom, fr)
            .ToList();
    }

    private sealed record Entree(string nom, string chemin, string type, long taille, double maj);

    /// <summary>Une réponse de l'espace : statut, entêtes, corps.</summary>
    public sealed record Reponse(int Statut, Dictionary<string, string> Entetes, byte[] Corps);

    private Dictionary<string, string> Entetes() => new()
    {
        ["Access-Control-Allow-Origin"] = _origine,
        ["Access-Control-Allow-Credentials"] = "true",
        ["Access-Control-Allow-Headers"] = "content-type",
        ["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS",
        ["Cache-Control"] = "no-store",
    };

    private Reponse Json(object corps, int statut = 200)
    {
        var h = Entetes();
        h["Content-Type"] = "application/json; charset=utf-8";
        return new Reponse(statut, h, JsonSerializer.SerializeToUtf8Bytes(corps));
    }

    private Reponse Erreur(int statut, string message) => Json(new { error = message }, statut);

    [GeneratedRegex(@"[\\/:*?""<>|\0]")]
    private static partial Regex CaracteresInterdits();

    /// <summary>
    /// Répond à une requête de l'espace (GET : lire ; POST : enregistrer).
    /// <paramref name="origine"/> : entête Origin de la requête (null s'il n'y en a pas).
    /// </summary>
    public async Task<Reponse> RepondreAsync(string methode, string adresse, string? origine, Func<Task<string>> lireCorps)
    {
        if (origine is not null && origine != _origine) return Erreur(403, "Refusé");
        if (methode == "OPTIONS") return new Reponse(204, Entetes(), []);
        if (!Uri.TryCreate(adresse, UriKind.Absolute, out var url)
            || url.GetLeftPart(UriPartial.Path) != Adresse)
            return Erreur(404, "Introuvable.");
        var p = HttpUtility.ParseQueryString(url.Query);
        try
        {
            if (methode == "GET")
            {
                if (p["etat"] is not null) return Json(new { local = true, defaut = Defaut });
                var racine = await RacineAsync(p["d"]);
                if (racine is null) return Erreur(404, "Dossier non autorisé ou introuvable sur cet ordinateur.");
                if (p["f"] is { Length: > 0 } f)
                {
                    var abs = CheminSur(racine, f);
                    var info = abs is null ? null : new FileInfo(abs);
                    if (info is null || !info.Exists || Ignore(info) || info.Length > LectureMax)
                        return Erreur(404, "Fichier introuvable.");
                    var h = Entetes();
                    h["Content-Type"] = Types.GetValueOrDefault(Path.GetExtension(f), "application/octet-stream");
                    h["X-Content-Type-Options"] = "nosniff";
                    h["Content-Disposition"] = $"inline; filename*=UTF-8''{Uri.EscapeDataString(Path.GetFileName(f))}";
                    return new Reponse(200, h, await File.ReadAllBytesAsync(info.FullName));
                }
                if (p.AllKeys.Contains("niveau"))
                {
                    var niveau = p["niveau"];
                    var entrees = await Task.Run(() => Niveau(racine, niveau));
                    return entrees is null
                        ? Erreur(404, "Dossier introuvable.")
                        : Json(new { dossier = racine, entrees });
                }
                if (p.AllKeys.Contains("versions")) return Json(new { versions = Array.Empty<object>() });
                return Json(new { dossier = racine, fichiers = await Task.Run(() => Lister(racine)), versions = new { } });
            }
            if (methode == "POST")
            {
                var texte = await lireCorps();
                if (texte.Length > CorpsMax) return Erreur(413, "Fichier trop gros.");
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(texte) ? "{}" : texte);
                var b = doc.RootElement;
                string? Texte(string nom) =>
                    b.ValueKind == JsonValueKind.Object && b.TryGetProperty(nom, out var v)
                    && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

                var racine = await RacineAsync(Texte("dossier"));
                if (racine is null) return Erreur(404, "Dossier non autorisé ou introuvable sur cet ordinateur.");
                // Fichier produit par Six en ligne (Word, PDF, texte…) : enregistré à son chemin dans le dossier.
                if (Texte("action") == "ecrire-fichier")
                {
                    var b64 = Texte("base64");
                    var abs = b64 is null ? null : CheminSur(racine, Texte("chemin"));
                    if (abs is null || abs == racine) return Erreur(400, "Chemin refusé.");
                    byte[] octets;
                    try
                    {
                        octets = Convert.FromBase64String(b64!);
                    }
                    catch (FormatException)
                    {
                        return Erreur(400, "Contenu illisible.");
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(abs)!);
                    await File.WriteAllBytesAsync(abs, octets);
                    return Json(new { chemin = Texte("chemin") });
                }
                if (texte.Length > EcritureMax + 2000) return Erreur(413, "Fichier trop gros.");
                var contenu = Texte("contenu");
                if (string.IsNullOrWhiteSpace(contenu)) return Erreur(400, "Rien à enregistrer.");
                var nom = CaracteresInterdits().Replace(Texte("nom") ?? "resultat.md", "_").TrimStart('.');
                if (nom.Length > 120) nom = nom[..120];
                if (nom.Length == 0) nom = "resultat.md";
                var dossier = Path.Combine(racine, Resultats);
                Directory.CreateDirectory(dossier);
                await File.WriteAllTextAsync(Path.Combine(dossier, nom), contenu, new UTF8Encoding(false));
                return Json(new { chemin = $"{Resultats}/{nom}" });
            }
            return Erreur(405, "Méthode non prise en charge.");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException
            or ArgumentException or NotSupportedException)
        {
            return Erreur(500, "Lecture de l’espace de travail impossible.");
        }
    }
}
