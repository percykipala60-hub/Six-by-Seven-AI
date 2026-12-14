using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Six.Windows;

/// <summary>
/// Moteur d'agent sur l'ordinateur (comme agent.cjs dans l'app Electron : « le corps sur l'ordinateur, le cerveau en
/// ligne »). Le même agent.cjs tourne dans un petit processus Node (windows/agent/hote-agent.cjs), lié à Six (il
/// s'arrête avec lui). L'app lui fournit, à sa demande, le jeton du compte (lu dans la page, jamais gardé), les accords
/// de la personne et le contrôle de l'ordinateur (mêmes accords, interdits et arrêt d'urgence que l'agent en ligne).
/// Sans moteur installé (Node et SDK absents), « disponible » répond non et la page garde l'agent en ligne.
/// </summary>
public sealed partial class MainWindow
{
    private Process? _moteur;
    private readonly object _verrouMoteur = new();
    private readonly Dictionary<int, TaskCompletionSource<bool>> _attentesMoteur = new();
    private int _suivantMoteur;

    /// <summary>Commande « agent » de la page : disponible, lancer, arreter. Réponses au format d'Electron.</summary>
    private async Task<object?> AgentAsync(JsonElement args)
    {
        var action = Texte(args, "action");
        switch (action)
        {
            case "disponible":
                return new { ok = true, resultat = await MoteurDisponibleAsync() };
            case "arreter":
                Ecrire(new { t = "arreter", id = Texte(args, "id") ?? "" });
                return new { ok = true };
            case "lancer":
            {
                var id = Texte(args, "id");
                var tache = Texte(args, "tache");
                if (string.IsNullOrEmpty(id) || string.IsNullOrWhiteSpace(tache)) return new { ok = false, erreur = "Tâche invalide." };
                var dossier = await _espace.RacinePermiseAsync(Texte(args, "dossier"));
                if (dossier is null) return new { ok = false, erreur = "Dossier non autorisé." };
                if (Moteur() is null) return new { ok = false, erreur = "Moteur indisponible." };
                Ecrire(new
                {
                    t = "lancer",
                    demande = new
                    {
                        id,
                        tache,
                        dossier,
                        modele = Texte(args, "modele") == "pluton" ? "pluton" : "venus",
                        discussion = Texte(args, "discussion"),
                        contexte = Texte(args, "contexte"),
                        effort = Texte(args, "effort"),
                        conduite = Texte(args, "conduite"),
                    },
                });
                return new { ok = true };
            }
            default:
                return new { ok = false, erreur = "Action inconnue." };
        }
    }

    private async Task<bool> MoteurDisponibleAsync()
    {
        if (Moteur() is null) return false;
        var n = Interlocked.Increment(ref _suivantMoteur);
        var t = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_verrouMoteur) _attentesMoteur[n] = t;
        Ecrire(new { t = "disponible", n });
        var fini = await Task.WhenAny(t.Task, Task.Delay(15_000));
        lock (_verrouMoteur) _attentesMoteur.Remove(n);
        return fini == t.Task && t.Task.Result;
    }

    /// <summary>Node et l'hôte du moteur : livrés à côté de Six, sinon (développement) ceux du dépôt.</summary>
    private static (string Node, string Hote, string? AgentCjs)? TrouverMoteur()
    {
        var dossier = Path.Combine(AppContext.BaseDirectory, "agent");
        var hote = Path.Combine(dossier, "hote-agent.cjs");
        if (!File.Exists(hote)) return null;
        var node = Path.Combine(dossier, "node.exe");
        if (File.Exists(node) && Directory.Exists(Path.Combine(dossier, "node_modules", "@anthropic-ai", "claude-agent-sdk")))
            return (node, hote, null);
        // Développement : Node de l'ordinateur et agent.cjs du dépôt (avec ses dépendances).
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            var bureau = Path.Combine(d.FullName, "app", "apps", "bureau");
            if (!File.Exists(Path.Combine(bureau, "agent.cjs"))) continue;
            if (!Directory.Exists(Path.Combine(bureau, "node_modules", "@anthropic-ai", "claude-agent-sdk"))) return null;
            var surChemin = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')
                .Select(p => Path.Combine(p.Trim(), "node.exe")).FirstOrDefault(File.Exists);
            return surChemin is null ? null : (surChemin, hote, Path.Combine(bureau, "agent.cjs"));
        }
        return null;
    }

    private Process? Moteur()
    {
        lock (_verrouMoteur)
        {
            if (_moteur is { HasExited: false }) return _moteur;
            if (TrouverMoteur() is not { } m) return null;
            var info = new ProcessStartInfo(m.Node)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardInputEncoding = new UTF8Encoding(false),
                WorkingDirectory = Path.GetDirectoryName(m.Hote)!,
            };
            info.ArgumentList.Add(m.Hote);
            // Aucune clé ni réglage d'IA de l'ordinateur pour le moteur (agent.cjs filtre aussi).
            foreach (var cle in info.Environment.Keys.ToList())
                if (cle.StartsWith("ANTHROPIC_", StringComparison.OrdinalIgnoreCase) || cle.StartsWith("CLAUDE_", StringComparison.OrdinalIgnoreCase))
                    info.Environment.Remove(cle);
            info.Environment["SIX_ORIGINE"] = _app.GetLeftPart(UriPartial.Authority);
            info.Environment["SIX_CONFIG_AGENT"] = Path.Combine(_profils.Dossier, "moteur-agent");
            info.Environment["SIX_DOCUMENTS"] = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            if (m.AgentCjs is not null) info.Environment["SIX_AGENT_CJS"] = m.AgentCjs;
            try
            {
                var p = Process.Start(info);
                if (p is null) return null;
                TacheLiee.Lier(p);
                p.OutputDataReceived += (_, e) => { if (e.Data is { Length: > 0 } l) DepuisMoteur(l); };
                p.ErrorDataReceived += (_, e) => Debug.WriteLine(e.Data);
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                _moteur = p;
                return p;
            }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                return null;
            }
        }
    }

    private void Ecrire(object message)
    {
        var p = _moteur;
        if (p is null || p.HasExited) return;
        try
        {
            lock (_verrouMoteur) p.StandardInput.WriteLine(JsonSerializer.Serialize(message));
        }
        catch (IOException)
        {
            /* moteur arrêté */
        }
    }

    /// <summary>Ligne du moteur : réponse, événement de tâche, commande pour le terminal, ou appel à l'app.</summary>
    private void DepuisMoteur(string ligne)
    {
        JsonObject? m;
        try
        {
            m = JsonNode.Parse(ligne) as JsonObject;
        }
        catch (JsonException)
        {
            return;
        }
        if (m is null) return;
        switch ((string?)m["t"])
        {
            case "reponse":
            {
                var n = (int?)m["n"] ?? -1;
                TaskCompletionSource<bool>? t;
                lock (_verrouMoteur) _attentesMoteur.TryGetValue(n, out t);
                t?.TrySetResult(m["valeur"] is JsonValue v && v.TryGetValue<bool>(out var b) && b);
                break;
            }
            case "evenement":
            {
                var donnees = new JsonObject { ["id"] = (string?)m["id"] ?? "", ["evenement"] = m["evenement"]?.DeepClone() };
                DispatcherQueue.TryEnqueue(() =>
                {
                    if (_agentPilote != null && _agentPilote == (string?)m["id"]
                        && (string?)m["evenement"]?["type"] is "fin" or "erreur")
                    {
                        _agentPilote = null;
                        if (!_pilotageWeb) _pastille.Fermer();
                    }
                    _pont?.Envoyer("agent", donnees);
                });
                break;
            }
            case "terminal":
            {
                var e = m["e"]?.DeepClone();
                if (e is not null) DispatcherQueue.TryEnqueue(() => _pont?.Envoyer("terminal-six", e));
                break;
            }
            case "appel":
                DispatcherQueue.TryEnqueue(() => _ = RepondreMoteurAsync((int?)m["n"] ?? -1, (string?)m["quoi"], m["donnees"]));
                break;
        }
    }

    private async Task RepondreMoteurAsync(int n, string? quoi, JsonNode? donnees)
    {
        object? valeur = null;
        try
        {
            switch (quoi)
            {
                case "jeton":
                    // Lu dans la page de Six à chaque appel (toujours à jour), seulement si la page est bien celle de Six.
                    if (Vue.CoreWebView2 is { } c && Uri.TryCreate(c.Source, UriKind.Absolute, out var u)
                        && u.GetLeftPart(UriPartial.Authority) == _app.GetLeftPart(UriPartial.Authority))
                    {
                        var j = await Navigateur.EvaluerAsync(c,
                            "typeof window.sixJetonCompte === 'function' ? window.sixJetonCompte() : ''");
                        valeur = j is { ValueKind: JsonValueKind.String } s ? s.GetString() : "";
                    }
                    else valeur = "";
                    break;
                case "accord":
                {
                    var titre = (string?)donnees?["titre"] ?? "Six demande votre accord";
                    var texte = (string?)donnees?["texte"] ?? "";
                    valeur = await DemanderAccordAsync(new Demande(
                        titre, "Six le demande pour la tâche en cours.", "Six", texte.Length > 1500 ? texte[..1500] : texte, "Sur cet ordinateur"));
                    break;
                }
                case "ordinateur":
                {
                    using var doc = JsonDocument.Parse(donnees?["args"]?.ToJsonString() ?? "{}");
                    if (Texte(doc.RootElement, "action") is not ("etat" or "arreter"))
                        _agentPilote = (string?)donnees?["id"];
                    valeur = await _ordinateur.PiloterAsync(doc.RootElement.Clone());
                    break;
                }
            }
        }
        catch (Exception e)
        {
            valeur = quoi == "ordinateur" ? new { __erreur = e.Message } : null;
        }
        Ecrire(new { t = "reponse", n, valeur });
    }

    /// <summary>Six se ferme : l'entrée du moteur se ferme, il arrête ses tâches (et le job Windows l'arrête de toute façon).</summary>
    private void FermerMoteur()
    {
        try
        {
            _moteur?.StandardInput.Close();
        }
        catch (IOException)
        {
            /* déjà arrêté */
        }
    }
}
