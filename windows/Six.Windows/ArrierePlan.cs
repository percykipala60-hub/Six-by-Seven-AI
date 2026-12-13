using System.Globalization;
using System.Text.Json;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Windows.Graphics;

namespace Six.Windows;

/// <summary>
/// Six reste ouvert près de l'horloge, comme l'app Electron : fermer la fenêtre la cache (les terminaux, la dictée,
/// les mises à jour continuent) ; l'icône de la zone de notification la ramène, et « Quitter Six » arrête tout.
/// La première fois, une bulle dit où Six est resté.
/// </summary>
public sealed partial class MainWindow
{
    private IconeNotification? _icone;
    private bool _quitter;
    private bool _relancer;

    private void PreparerArrierePlan()
    {
        _icone = new IconeNotification(
            Path.Combine(AppContext.BaseDirectory, "Assets", "six.ico"),
            RamenerDevant,
            LignesMenuIconeAsync);
        AppWindow.Closing += (_, e) =>
        {
            RetenirFenetre();
            if (_quitter) return;
            e.Cancel = true;
            AppWindow.Hide();
            PrevenirArrierePlan();
        };
        Closed += (_, _) =>
        {
            _icone?.Dispose();
            _icone = null;
        };
    }

    /// <summary>« Quitter Six » (ou « Redémarrer Six ») : la fenêtre se ferme pour de bon, tout s'arrête proprement.</summary>
    private void Quitter(bool relancer = false)
    {
        _quitter = true;
        _relancer = relancer;
        Close();
    }

    /// <summary>Dernier geste de la fermeture (après les autres) : Six repart si on a demandé « Redémarrer ».</summary>
    private void RelancerSiDemande()
    {
        if (!_relancer || Environment.ProcessPath is not { } exe) return;
        // L'instance actuelle libère sa clé en sortant : la nouvelle attend un instant pour ne pas lui être renvoyée.
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
        {
            FileName = "cmd.exe",
            Arguments = $"/c ping -n 3 127.0.0.1 >nul & start \"\" \"{exe}\"",
            CreateNoWindow = true,
            UseShellExecute = false,
        });
    }

    private void PrevenirArrierePlan()
    {
        var fichier = Path.Combine(EtatFenetre.Dossier, "six-arriere-plan.json");
        if (File.Exists(fichier)) return;
        try
        {
            Directory.CreateDirectory(EtatFenetre.Dossier);
            File.WriteAllText(fichier, "{\"prevenu\":true}");
        }
        catch
        {
            /* sans fichier : la bulle reviendra */
        }
        _icone?.Bulle("Six reste ouvert",
            "Six continue en arrière-plan. Retrouvez-le près de l’horloge ; « Quitter Six » l’arrête complètement.");
    }

    /// <summary>Fenêtre recentrée sur l'écran principal, à sa taille de départ (perdue hors de l'écran, trop petite…).</summary>
    private void ReinitialiserPosition()
    {
        RamenerDevant();
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Maximized } p) p.Restore();
        var zone = DisplayArea.Primary.WorkArea;
        var largeur = Math.Min(1280, zone.Width - 40);
        var hauteur = Math.Min(820, zone.Height - 40);
        AppWindow.MoveAndResize(new RectInt32(zone.X + (zone.Width - largeur) / 2, zone.Y + (zone.Height - hauteur) / 2, largeur, hauteur));
    }

    /// <summary>Nouvelle discussion dans l'espace ouvert (Chat ou Cosinus), sinon dans le Chat.</summary>
    private void NouvelleDiscussion()
    {
        RamenerDevant();
        var chemin = CheminPage();
        if (chemin.StartsWith("/chat", StringComparison.Ordinal) || chemin.StartsWith("/cosinus", StringComparison.Ordinal))
            VersPage(new { type = "nouvelle" });
        else VersPage(new { type = "aller", chemin = "/chat" });
    }

    private JsonElement? _forfait;
    private DateTime _forfaitLu;

    /// <summary>Forfait et limites lus dans la page (window.sixEtatForfait, PontBureau.tsx), 3 s au plus.</summary>
    private async Task LireForfaitAsync()
    {
        if (Vue.CoreWebView2 is not { } c || CheminPage() == "") return;
        var lecture = Navigateur.EvaluerAsync(c, "window.sixEtatForfait ? window.sixEtatForfait() : null");
        if (await Task.WhenAny(lecture, Task.Delay(3000)) != lecture) return;
        try
        {
            if (await lecture is { ValueKind: JsonValueKind.Object } e)
            {
                _forfait = e;
                _forfaitLu = DateTime.Now;
            }
        }
        catch
        {
            /* page occupée : l'ancienne lecture reste */
        }
    }

    private static string DateCourte(double ms)
    {
        var d = DateTimeOffset.FromUnixTimeMilliseconds((long)ms).LocalDateTime;
        var fr = CultureInfo.GetCultureInfo("fr-FR");
        return $"{d.ToString("d MMM", fr)}, {d.ToString("HH:mm", fr)}";
    }

    private IEnumerable<IconeNotification.Ligne> LignesForfait()
    {
        IconeNotification.Ligne Info(string t) => new(t, null);
        if (_forfait is not { } e) { yield return Info("Forfait : ouvrez Six pour le lire"); yield break; }
        if (!(e.TryGetProperty("connecte", out var c) && c.ValueKind == JsonValueKind.True)) { yield return Info("Non connecté"); yield break; }
        var forfait = e.TryGetProperty("forfait", out var f) ? f.ToString() : "";
        yield return Info($"Forfait {forfait}");
        if (e.TryGetProperty("sansLimite", out var s) && s.ValueKind == JsonValueKind.True) yield return Info("Sans limite pour le moment");
        else
        {
            if (e.TryGetProperty("session", out var se) && se.ValueKind == JsonValueKind.Object)
            {
                var fin = se.TryGetProperty("fin", out var sf) && sf.ValueKind == JsonValueKind.Number ? $" · remise à zéro le {DateCourte(sf.GetDouble())}" : "";
                yield return Info($"Limite des 5 heures : {se.GetProperty("part")} %{fin}");
            }
            if (e.TryGetProperty("semaine", out var sm) && sm.ValueKind == JsonValueKind.Object && sm.TryGetProperty("fin", out var smf) && smf.ValueKind == JsonValueKind.Number)
                yield return Info($"Chaque semaine · tous les modèles : {sm.GetProperty("part")} % · remise à zéro le {DateCourte(smf.GetDouble())}");
        }
        var min = (int)(DateTime.Now - _forfaitLu).TotalMinutes;
        yield return Info(min < 1 ? "Mis à jour à l’instant" : min < 60 ? $"Mis à jour il y a {min} min" : $"Mis à jour il y a {min / 60} h");
    }

    private IEnumerable<IconeNotification.Ligne?> LignesMiseAJour()
    {
        var etat = JsonSerializer.SerializeToElement(MisesAJour.EtatPage());
        var e = etat.GetProperty("etat").GetString();
        var v = MisesAJour.NouvelleVersion;
        switch (e)
        {
            case "prete":
                yield return new($"Redémarrer pour mettre à jour ({v})", () => MisesAJour.InstallerMaintenant());
                break;
            case "telechargement":
                yield return new($"Téléchargement de la mise à jour : {etat.GetProperty("progres").GetInt32()} %", null);
                break;
            case "disponible":
            case "erreur":
                yield return new($"{(e == "erreur" ? "Réessayer de télécharger" : "Télécharger la mise à jour")} ({v})", () => _ = MisesAJour.TelechargerAsync());
                break;
            default:
                if (MisesAJour.Etat == "non-installee") yield break;
                if (MisesAJour.Etat == "recherche")
                    yield return new("Recherche de mises à jour…", null);
                else
                    yield return new(
                        MisesAJour.Etat == "erreur" ? "Relancer la recherche de mises à jour" : "Rechercher des mises à jour",
                        () => _ = MisesAJour.VerifierAsync());
                break;
        }
        yield return null;
    }

    private async Task<IReadOnlyList<IconeNotification.Ligne?>> LignesMenuIconeAsync()
    {
        await LireForfaitAsync();
        var l = new List<IconeNotification.Ligne?>
        {
            new("Ouvrir Six", RamenerDevant),
            new("Nouvelle discussion", NouvelleDiscussion),
            new("Envoyer un avis", () => { RamenerDevant(); VersPage(new { type = "aller", chemin = "/avis" }); }),
            new("Réinitialiser la position de la fenêtre", ReinitialiserPosition),
            null,
        };
        l.AddRange(LignesForfait());
        l.Add(null);
        l.AddRange(LignesMiseAJour());
        l.Add(new("Redémarrer Six", () => Quitter(relancer: true)));
        l.Add(new("Quitter Six", () => Quitter()));
        return l;
    }
}
