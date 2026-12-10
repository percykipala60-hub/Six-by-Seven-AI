using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Six.Windows;

/// <summary>
/// Le module bas niveau du contrôle de l'ordinateur : six-pilote.exe (SDK de pilotage de Six, windows/Six.Pilote), le
/// même que l'app Electron ; l'ancien ordinateur-windows.ps1 reste en secours (copié à côté de Six.exe). Une commande JSON par ligne sur son entrée, une réponse
/// JSON par ligne sur sa sortie. Il n'applique aucune protection : Ordinateur.cs vérifie tout AVANT d'envoyer.
/// </summary>
public sealed class AideOrdinateur : IDisposable
{
    public const int DelaiMs = 15_000;
    private readonly ConcurrentDictionary<int, TaskCompletionSource<JsonNode?>> _attentes = new();
    private readonly object _verrou = new();
    private Process? _processus;
    private int _suivant;

    public static string Script => Path.Combine(AppContext.BaseDirectory, "ordinateur-windows.ps1");

    /// <summary>
    /// Le SDK de pilotage de Six (windows/Six.Pilote), publié à côté de Six.exe. Lancé dans son propre processus : si
    /// une application pilotée se fige, seul lui reste bloqué, et il est relancé (le délai de 15 s s'applique).
    /// </summary>
    public static string Pilote => Path.Combine(AppContext.BaseDirectory, "six-pilote.exe");

    private Process Demarrer()
    {
        lock (_verrou)
        {
            if (_processus is { HasExited: false }) return _processus;
            // six-pilote.exe ; à défaut, l'ancien module PowerShell (même protocole : une commande JSON par ligne).
            var pilote = File.Exists(Pilote);
            if (!pilote && !File.Exists(Script))
                throw new InvalidOperationException("Module de contrôle de l'ordinateur introuvable : réinstallez Six.");
            var info = new ProcessStartInfo(pilote ? Pilote : "powershell.exe")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardInputEncoding = new UTF8Encoding(false),
                StandardOutputEncoding = Encoding.UTF8,
            };
            if (!pilote)
                foreach (var a in new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Script })
                    info.ArgumentList.Add(a);
            // Le module reconnaît ainsi les fenêtres de Six (la personne regarde Six : il peut passer l'application devant).
            info.Environment["SIX_CHEMIN"] = Environment.ProcessPath ?? "";
            var p = Process.Start(info) ?? throw new InvalidOperationException("Module de contrôle impossible à lancer.");
            p.EnableRaisingEvents = true;
            p.OutputDataReceived += (_, e) => Recevoir(e.Data);
            p.ErrorDataReceived += (_, _) => { };
            p.Exited += (_, _) =>
            {
                foreach (var (id, t) in _attentes)
                    if (_attentes.TryRemove(id, out _))
                        t.TrySetException(new InvalidOperationException("Le module de contrôle s'est arrêté."));
            };
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            _processus = p;
            return p;
        }
    }

    private void Recevoir(string? ligne)
    {
        if (string.IsNullOrWhiteSpace(ligne)) return;
        try
        {
            if (JsonNode.Parse(ligne) is not JsonObject r || r["id"]?.GetValue<int>() is not int id) return;
            if (!_attentes.TryRemove(id, out var t)) return;
            if (r["ok"]?.GetValue<bool>() == true) t.TrySetResult(r["resultat"]?.DeepClone());
            else t.TrySetException(new InvalidOperationException(r["erreur"]?.GetValue<string>() ?? "Action impossible."));
        }
        catch (Exception)
        {
            // ligne illisible : ignorée
        }
    }

    /// <summary>Envoie une commande ; lève une erreur lisible (renvoyée à l'agent) si elle échoue ou tarde.</summary>
    public async Task<JsonNode?> EnvoyerAsync(JsonObject commande, int delaiMs = DelaiMs)
    {
        var p = Demarrer();
        var id = Interlocked.Increment(ref _suivant);
        var attente = new TaskCompletionSource<JsonNode?>(TaskCreationOptions.RunContinuationsAsynchronously);
        _attentes[id] = attente;
        commande["id"] = id;
        lock (_verrou) p.StandardInput.WriteLine(commande.ToJsonString());
        var fini = await Task.WhenAny(attente.Task, Task.Delay(delaiMs));
        if (fini != attente.Task)
        {
            _attentes.TryRemove(id, out _);
            throw new InvalidOperationException(
                "Pas de réponse de la fenêtre à temps : l'action continue peut-être. Observe la fenêtre avant de recommencer.");
        }
        return await attente.Task;
    }

    public void Dispose()
    {
        lock (_verrou)
        {
            try
            {
                if (_processus is { HasExited: false }) _processus.Kill();
            }
            catch (Exception)
            {
                // déjà arrêté
            }
            _processus = null;
        }
    }
}
