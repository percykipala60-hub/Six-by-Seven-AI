using Microsoft.Web.WebView2.Core;

namespace Six.Windows;

/// <summary>
/// Interface de Six servie par l'app (dossier choisi par InterfaceMaj : celle du .exe ou une plus récente téléchargée ;
/// export de apps/web par app/apps/web/scripts/interface-bureau.mjs) : les pages, scripts, styles et images de Six viennent de l'app, pas du
/// site. Elles s'ouvrent tout de suite, même sans connexion.
/// - L'adresse reste celle de Six (même origine) : même connexion au compte, mêmes réglages, pas de CORS.
/// - Seule l'API (/api/…) et ce qui n'est pas dans l'interface (pages à identifiant /partage/…, /remote/…) passent
///   par le réseau.
/// - Sans dossier (développement, ou interface pas encore téléchargée), tout vient du site, comme avant.
/// </summary>
public sealed class Interface
{
    private readonly string? _racine;
    private readonly Uri _app;

    /// <param name="dossier">Interface choisie par InterfaceMaj (null : tout vient du site).</param>
    public Interface(Uri app, string? dossier)
    {
        _app = app;
        _racine = dossier is not null && File.Exists(Path.Combine(dossier, "index.html"))
            ? Path.GetFullPath(dossier).TrimEnd(Path.DirectorySeparatorChar)
            : null;
    }

    public bool Disponible => _racine is not null;

    /// <summary>Filtre WebView2 : toute l'origine de Six (l'API est laissée au réseau dans Repondre).</summary>
    public string Filtre => $"{_app.GetLeftPart(UriPartial.Authority)}/*";

    private static readonly Dictionary<string, string> Types = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".txt"] = "text/x-component; charset=utf-8",
        [".js"] = "application/javascript; charset=utf-8",
        [".mjs"] = "application/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".gif"] = "image/gif",
        [".ico"] = "image/x-icon",
        [".woff2"] = "font/woff2",
        [".woff"] = "font/woff",
        [".ttf"] = "font/ttf",
        [".wasm"] = "application/wasm",
        [".mp4"] = "video/mp4",
        [".webm"] = "video/webm",
        [".mp3"] = "audio/mpeg",
        [".gz"] = "application/gzip",
        [".traineddata"] = "application/octet-stream",
    };

    /// <summary>
    /// Fichier de l'interface pour cette requête, ou null (réseau). Pages : « /chat » → chat.html ; données de page
    /// lues par Next pendant la navigation (en-tête RSC ou ?_rsc=) : « /chat » → chat.txt ; le reste tel quel.
    /// </summary>
    public string? Fichier(string methode, string adresse, bool rsc)
    {
        if (_racine is null || methode is not ("GET" or "HEAD")) return null;
        if (!Uri.TryCreate(adresse, UriKind.Absolute, out var u) || !Navigation.MemeOrigine(u, _app)) return null;
        var chemin = Uri.UnescapeDataString(u.AbsolutePath);
        if (chemin.StartsWith("/api/", StringComparison.Ordinal) || chemin == "/api") return null;
        rsc |= u.Query.Contains("_rsc=", StringComparison.Ordinal);
        var rel = chemin.Trim('/');
        string[] essais = Path.HasExtension(rel)
            ? [rel, Segment(rel)]
            : rsc
                ? [rel.Length == 0 ? "index.txt" : rel + ".txt"]
                : [rel.Length == 0 ? "index.html" : rel + ".html", Path.Combine(rel, "index.html")];
        foreach (var essai in essais)
        {
            var complet = Path.GetFullPath(Path.Combine(_racine, essai));
            // Jamais en dehors du dossier de l'interface (« .. » dans l'adresse).
            if (!complet.StartsWith(_racine + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return null;
            if (File.Exists(complet)) return complet;
        }
        return null;
    }

    /// <summary>
    /// Données d'un segment de page préchargées par Next : demandées « reglages/__next.reglages.__PAGE__.txt »,
    /// écrites par l'export en sous-dossiers « reglages/__next.reglages/__PAGE__.txt ».
    /// </summary>
    private static string Segment(string rel)
    {
        const string debut = "__next.";
        var dossier = Path.GetDirectoryName(rel) ?? "";
        var nom = Path.GetFileName(rel);
        if (!nom.StartsWith(debut, StringComparison.Ordinal) || !nom.EndsWith(".txt", StringComparison.Ordinal)) return rel;
        var milieu = nom[debut.Length..^".txt".Length].Replace('.', '/');
        return Path.Combine(dossier, debut + milieu + ".txt");
    }

    public CoreWebView2WebResourceResponse Reponse(CoreWebView2Environment env, string fichier)
    {
        var type = Types.TryGetValue(Path.GetExtension(fichier), out var t) ? t : "application/octet-stream";
        // Scripts et styles de Next ont un nom qui change à chaque version : gardés en mémoire ; les pages, non.
        var cache = fichier.Contains($"{Path.DirectorySeparatorChar}_next{Path.DirectorySeparatorChar}static", StringComparison.Ordinal)
            ? "public, max-age=31536000, immutable"
            : "no-cache";
        var entetes = $"Content-Type: {type}\r\nCache-Control: {cache}\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer";
        var flux = File.OpenRead(fichier);
        return env.CreateWebResourceResponse(flux.AsRandomAccessStream(), 200, "OK", entetes);
    }
}
