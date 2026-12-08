using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace Six.Windows;

/// <summary>
/// Terminal de Cosinus, portage de app/apps/bureau/terminal.cjs : un vrai PowerShell de l'ordinateur, ouvert dans le
/// dossier de la discussion.
/// - Pas de pseudo-terminal : les commandes passent ligne par ligne, la sortie revient au fil de l'eau. Les programmes
///   plein écran (éditeurs, menus interactifs) ne sont pas pris en charge.
/// - Après chaque commande, PowerShell écrit une marque invisible avec son dossier courant : la page sait que la commande
///   est finie et affiche la bonne invite.
/// - Seule la personne tape dans le terminal : l'agent de Six n'y a pas accès.
/// Événements vers la page (même forme que l'app Electron) : { id, type: 'sortie' | 'pret' | 'fin', texte?, cwd? }.
/// </summary>
public sealed class Terminaux : IDisposable
{
    private const string Marque = "\u0001SIXPWD:";
    private const int CommandeMax = 8000;
    private const int TerminauxMax = 6;
    private const string LigneMarque = "[Console]::Out.WriteLine([char]1 + 'SIXPWD:' + (Get-Location).Path)";
    private const string Depart =
        "$u = New-Object System.Text.UTF8Encoding $false; [Console]::InputEncoding = $u; [Console]::OutputEncoding = $u; "
        + "$OutputEncoding = $u; $ProgressPreference = 'SilentlyContinue'";

    private sealed class Shell
    {
        public required int Id;
        public required string Cwd;
        public Process? P;
        public string Reste = "";
        public readonly object Verrou = new();
    }

    private readonly Action<object> _envoyer;
    private readonly Dictionary<int, Shell> _terminaux = new();
    private int _suivant = 1;

    public Terminaux(Action<object> envoyer) => _envoyer = envoyer;

    public object Piloter(JsonElement c)
    {
        if (c.ValueKind != JsonValueKind.Object) throw new InvalidOperationException("Commande illisible.");
        var action = Texte(c, "action");
        switch (action)
        {
            case "ouvrir":
            {
                lock (_terminaux)
                {
                    if (_terminaux.Count >= TerminauxMax)
                        throw new InvalidOperationException(
                            $"{TerminauxMax} terminaux au plus. Fermez-en un pour en ouvrir un autre.");
                    var t = new Shell { Id = _suivant++, Cwd = DossierValide(Texte(c, "cwd")) };
                    _terminaux[t.Id] = t;
                    Demarrer(t);
                    return new { id = t.Id, cwd = t.Cwd, shell = "PowerShell" };
                }
            }
            case "ecrire":
            {
                var t = Trouver(c);
                var commande = (Texte(c, "commande") ?? "").Replace("\r", "");
                if (commande.Length > CommandeMax) throw new InvalidOperationException("Commande trop longue.");
                if (t.P is null || t.P.HasExited) Demarrer(t);
                t.P!.StandardInput.Write($"{LigneCommande(commande)}\n{LigneMarque}\n");
                t.P.StandardInput.Flush();
                return new { ok = true };
            }
            case "arreter":
            {
                // Sans pseudo-terminal, Ctrl+C ne peut pas atteindre la commande : le shell repart dans le même dossier.
                var t = Trouver(c);
                var ancien = t.P;
                t.P = null;
                Tuer(ancien);
                _envoyer(new { id = t.Id, type = "sortie", texte = "^C\n" });
                Demarrer(t);
                return new { ok = true };
            }
            case "fermer":
            {
                Shell? t;
                lock (_terminaux)
                {
                    var id = c.TryGetProperty("id", out var v) && v.TryGetInt32(out var n) ? n : -1;
                    if (_terminaux.Remove(id, out t))
                    {
                        var p = t.P;
                        t.P = null;
                        Tuer(p);
                    }
                }
                return new { ok = true };
            }
            default:
                throw new InvalidOperationException("Action inconnue.");
        }
    }

    private void Demarrer(Shell t)
    {
        var info = new ProcessStartInfo("powershell.exe", "-NoLogo -NoProfile -ExecutionPolicy Bypass -Command -")
        {
            WorkingDirectory = t.Cwd,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = new UTF8Encoding(false),
            StandardErrorEncoding = new UTF8Encoding(false),
        };
        Process p;
        try
        {
            p = Process.Start(info) ?? throw new InvalidOperationException("PowerShell n'a pas démarré.");
        }
        catch (Exception e)
        {
            _envoyer(new { id = t.Id, type = "sortie", texte = $"Impossible de lancer le shell : {e.Message}\n" });
            return;
        }
        t.P = p;
        t.Reste = "";
        _ = Lire(t, p, p.StandardOutput);
        _ = Lire(t, p, p.StandardError);
        p.EnableRaisingEvents = true;
        p.Exited += (_, _) =>
        {
            if (t.P != p) return; // remplacé (commande arrêtée) : rien à signaler
            t.P = null;
            _envoyer(new { id = t.Id, type = "fin" });
        };
        p.StandardInput.Write($"{Depart}\n{LigneMarque}\n");
        p.StandardInput.Flush();
    }

    private async Task Lire(Shell t, Process p, StreamReader flux)
    {
        var tampon = new char[4096];
        try
        {
            int n;
            while ((n = await flux.ReadAsync(tampon, 0, tampon.Length)) > 0)
                Recevoir(t, p, new string(tampon, 0, n));
        }
        catch
        {
            /* shell arrêté */
        }
    }

    /// <summary>La sortie est relayée telle quelle, sauf la marque de fin qui devient un événement « pret ».</summary>
    private void Recevoir(Shell t, Process p, string texte)
    {
        lock (t.Verrou)
        {
            if (t.P != p || texte.Length == 0) return;
            var s = t.Reste + texte;
            t.Reste = "";
            int i;
            while ((i = s.IndexOf(Marque, StringComparison.Ordinal)) != -1)
            {
                var finLigne = s.IndexOf('\n', i);
                if (finLigne == -1)
                {
                    // marque coupée entre deux morceaux : on attend la suite
                    if (i > 0) _envoyer(new { id = t.Id, type = "sortie", texte = s[..i] });
                    t.Reste = s[i..];
                    return;
                }
                if (i > 0) _envoyer(new { id = t.Id, type = "sortie", texte = s[..i] });
                var cwd = s[(i + Marque.Length)..finLigne].TrimEnd('\r');
                if (cwd.Length > 0) t.Cwd = cwd;
                _envoyer(new { id = t.Id, type = "pret", cwd = t.Cwd });
                s = s[(finLigne + 1)..];
            }
            // Un début possible de marque en fin de morceau reste en attente.
            var debut = s.LastIndexOf('\u0001');
            if (debut != -1 && Marque.StartsWith(s[debut..], StringComparison.Ordinal))
            {
                t.Reste = s[debut..];
                s = s[..debut];
            }
            if (s.Length > 0) _envoyer(new { id = t.Id, type = "sortie", texte = s });
        }
    }

    /// <summary>
    /// PowerShell lit son entrée dans la page de code de la console : une commande avec des accents part en base64
    /// (ASCII pur) et PowerShell la décode en UTF-8 avant de l'exécuter.
    /// </summary>
    internal static string LigneCommande(string commande)
    {
        if (commande.All(ch => ch == '\t' || (ch >= ' ' && ch <= '~'))) return commande;
        var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(commande));
        return $"Invoke-Expression ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{b64}')))";
    }

    private static string DossierValide(string? d)
    {
        try
        {
            if (!string.IsNullOrEmpty(d) && Path.IsPathFullyQualified(d) && Directory.Exists(d))
                return Path.GetFullPath(d);
        }
        catch
        {
            /* dossier absent : dossier personnel */
        }
        return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    }

    private Shell Trouver(JsonElement c)
    {
        lock (_terminaux)
        {
            if (c.TryGetProperty("id", out var v) && v.TryGetInt32(out var id) && _terminaux.TryGetValue(id, out var t))
                return t;
        }
        throw new InvalidOperationException("Terminal introuvable.");
    }

    /// <summary>Arrête le shell et tout ce qu'il a lancé.</summary>
    private static void Tuer(Process? p)
    {
        try
        {
            if (p is { HasExited: false }) p.Kill(entireProcessTree: true);
        }
        catch
        {
            /* déjà arrêté */
        }
    }

    private static string? Texte(JsonElement c, string nom) =>
        c.TryGetProperty(nom, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>Fermeture de l'app : aucun shell ne reste derrière.</summary>
    public void Dispose()
    {
        lock (_terminaux)
        {
            foreach (var t in _terminaux.Values)
            {
                var p = t.P;
                t.P = null;
                Tuer(p);
            }
            _terminaux.Clear();
        }
    }
}
