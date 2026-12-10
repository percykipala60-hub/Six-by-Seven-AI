using System.Text.Json;

namespace Six.Windows;

/// <summary>
/// Demande d'accord posée DANS la conversation (AccordBureau.tsx), comme dans l'app Electron : la page affiche la
/// question avec « Refuser », « Toujours autoriser » et « Autoriser pour cette session ». Si la page ne l'a pas
/// affichée dans la seconde (autre écran que le Chat ou Cosinus, page pas prête), la fenêtre d'accord de l'app prend
/// le relais. Seule la page de Six peut répondre (le pont refuse les autres origines).
/// </summary>
public sealed partial class MainWindow
{
    private sealed class AccordEnCours
    {
        public readonly TaskCompletionSource<string> Reponse = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly TaskCompletionSource Recu = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public required bool Permanent;
    }

    private readonly Dictionary<int, AccordEnCours> _accords = new();
    private int _accordSuivant = 1;

    /// <summary>Réponse lue dans la conversation, ou null : la fenêtre d'accord de l'app doit poser la question.</summary>
    private async Task<string?> AccordDansConversationAsync(Demande d)
    {
        if (_pont is null || CheminPage() == "") return null;
        var id = _accordSuivant++;
        var e = new AccordEnCours { Permanent = d.Permanent };
        _accords[id] = e;
        _pont.Envoyer("accord-conversation", new
        {
            id,
            titre = d.Titre,
            texte = d.Texte,
            element = new { nom = d.Nom, detail = d.Detail, badge = d.Badge },
        });
        if (await Task.WhenAny(e.Recu.Task, Task.Delay(1200)) != e.Recu.Task)
        {
            _accords.Remove(id);
            return null;
        }
        return await e.Reponse.Task;
    }

    private object? RecevoirAccord(string commande, JsonElement args)
    {
        var id = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("id", out var i) && i.TryGetInt32(out var n) ? n : 0;
        if (!_accords.TryGetValue(id, out var e)) return false;
        if (commande == "accord-recu")
        {
            e.Recu.TrySetResult();
            return true;
        }
        _accords.Remove(id);
        // « Toujours » seulement si la demande le permet ; tout le reste (réponse inconnue) vaut « non ».
        e.Reponse.TrySetResult(Texte(args, "choix") switch
        {
            "toujours" when e.Permanent => "toujours",
            "toujours" or "une-fois" => "une-fois",
            _ => "non",
        });
        return true;
    }
}
