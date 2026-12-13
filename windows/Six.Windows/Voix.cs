using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text.Json;

namespace Six.Windows;

/// <summary>
/// Dictée locale : le moteur de transcription de Six (app/scripts/transcription-locale.py) écoute sur
/// http://127.0.0.1:8765, comme pour l'app Electron (six:voix-disponible, six:transcrire). Le son ne quitte pas
/// l'ordinateur.
///
/// Le moteur est démarré par l'app quand l'outil local est présent (dossier .local-tools/voice du dépôt, trouvé en
/// remontant depuis l'app, ou SIX_RACINE) ; sinon l'app se sert d'un moteur déjà lancé, et la page passe par la
/// transcription en ligne quand il n'y en a pas.
/// </summary>
public static class Voix
{
    private static readonly Uri Moteur = new("http://127.0.0.1:8765/");
    private static readonly HashSet<string> Langues = ["fr", "en", "es", "de", "zh", "ln", "sw", "auto"];
    private const int TailleMax = 10 * 1024 * 1024;

    private static readonly HttpClient Client = new(new SocketsHttpHandler { AllowAutoRedirect = false })
    {
        BaseAddress = Moteur,
        Timeout = Timeout.InfiniteTimeSpan,
    };

    private static Process? _processus;

    /// <summary>Lance le moteur local s'il est installé et pas déjà en marche (sans fenêtre).</summary>
    public static async Task DemarrerAsync()
    {
        if (TrouverRacine() is not { } racine) return;
        var python = Path.Combine(racine, ".local-tools", "voice", "Scripts", "python.exe");
        var script = Path.Combine(racine, "app", "scripts", "transcription-locale.py");
        if (!File.Exists(python) || !File.Exists(script)) return;
        if (await DisponibleAsync(prete: false)) return;
        try
        {
            var info = new ProcessStartInfo(python, $"\"{script}\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = racine,
            };
            info.Environment["HF_HOME"] = Path.Combine(racine, ".local-tools", "models");
            _processus = Process.Start(info);
            TacheLiee.Lier(_processus); // s'arrête avec Six, même s'il plante
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            _processus = null;
        }
    }

    /// <summary>Arrête le moteur s'il a été lancé par l'app.</summary>
    public static void Arreter()
    {
        try
        {
            if (_processus is { HasExited: false } p) p.Kill(entireProcessTree: true);
        }
        catch (InvalidOperationException)
        {
            /* déjà arrêté */
        }
    }

    /// <summary>Le moteur répond et son modèle est chargé (ou seulement répond, si prete est faux).</summary>
    public static async Task<bool> DisponibleAsync(bool prete = true)
    {
        try
        {
            using var delai = new CancellationTokenSource(TimeSpan.FromMilliseconds(1500));
            using var r = await Client.GetAsync("health", delai.Token);
            if (!r.IsSuccessStatusCode) return false;
            if (!prete) return true;
            using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync(delai.Token));
            return doc.RootElement.TryGetProperty("ready", out var p) && p.ValueKind == JsonValueKind.True;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            return false;
        }
    }

    /// <summary>Transcrit un message vocal (base64 venu de la page) ; null si le moteur ne peut pas.</summary>
    public static async Task<object?> TranscrireAsync(JsonElement args)
    {
        if (args.ValueKind != JsonValueKind.Object
            || !args.TryGetProperty("audio", out var a) || a.GetString() is not { } texte
            || !args.TryGetProperty("langue", out var l) || l.GetString() is not { } langue
            || !Langues.Contains(langue))
            return null;
        byte[] audio;
        try
        {
            audio = Convert.FromBase64String(texte);
        }
        catch (FormatException)
        {
            return null;
        }
        if (audio.Length < 1 || audio.Length > TailleMax) return null;
        try
        {
            using var delai = new CancellationTokenSource(TimeSpan.FromMinutes(2));
            using var corps = new ByteArrayContent(audio);
            corps.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            var mode = args.TryGetProperty("rapide", out var rapide) && rapide.ValueKind == JsonValueKind.True
                ? "&rapide=1" : "";
            using var r = await Client.PostAsync($"transcribe?langue={langue}{mode}", corps, delai.Token);
            if (!r.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync(delai.Token));
            var racine = doc.RootElement;
            if (!racine.TryGetProperty("texte", out var t) || t.ValueKind != JsonValueKind.String) return null;
            var langueLue = racine.TryGetProperty("langue", out var ll) && ll.ValueKind == JsonValueKind.String
                ? ll.GetString()
                : null;
            return new { texte = t.GetString(), langue = langueLue };
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            return null;
        }
    }

    /// <summary>Racine du dépôt de Six (SIX_RACINE, sinon en remontant depuis l'app), si l'outil y est.</summary>
    private static string? TrouverRacine()
    {
        if (Environment.GetEnvironmentVariable("SIX_RACINE") is { Length: > 0 } r && Directory.Exists(r)) return r;
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; d is not null && i < 10; i++, d = d.Parent)
        {
            if (Directory.Exists(Path.Combine(d.FullName, ".local-tools", "voice"))) return d.FullName;
        }
        return null;
    }
}
