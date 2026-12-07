using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Six.Windows;

/// <summary>
/// Pont entre la page de Six et l'app Windows : window.sixBureau, comme dans l'app Electron (apps/bureau/preload.cjs),
/// mais seulement avec ce que l'app Windows sait faire. La page reconnaît l'app Windows à <c>app: 'windows'</c>
/// (apps/web/lib/plateforme.ts) et ne propose pas ce qu'elle n'a pas (navigateur intégré, fichiers locaux…).
///
/// Sécurité :
/// - le script n'installe le pont que dans la page principale, sur l'origine de Six ;
/// - chaque message est refusé s'il ne vient pas de l'origine de Six (e.Source) ;
/// - une réponse n'est envoyée que si la page affichée est encore sur l'origine de Six (sinon elle partirait vers un
///   autre site, par exemple pendant la connexion).
/// </summary>
public sealed class Pont
{
    private readonly CoreWebView2 _vue;
    private readonly Uri _app;
    private readonly Func<string, JsonElement, Task<object?>> _executer;

    public Pont(CoreWebView2 vue, Uri app, Func<string, JsonElement, Task<object?>> executer)
    {
        _vue = vue;
        _app = app;
        _executer = executer;
    }

    public async Task InstallerAsync()
    {
        await _vue.AddScriptToExecuteOnDocumentCreatedAsync(Script(_app));
        _vue.WebMessageReceived += SurMessage;
    }

    /// <summary>Le script posé dans chaque page avant les siens. Exporté pour les tests.</summary>
    public static string Script(Uri app)
    {
        var origine = JsonSerializer.Serialize(app.GetLeftPart(UriPartial.Authority));
        return $$"""
            (() => {
              if (window !== window.top || location.origin !== {{origine}} || 'sixBureau' in window) return;
              const wv = window.chrome && window.chrome.webview;
              if (!wv) return;
              let suivant = 1;
              const attentes = new Map();
              wv.addEventListener('message', (e) => {
                const m = e.data;
                if (!m || m.canal !== 'six' || !attentes.has(m.id)) return;
                const { resoudre, rejeter } = attentes.get(m.id);
                attentes.delete(m.id);
                if (m.ok) resoudre(m.resultat);
                else rejeter(new Error(m.erreur || 'Échec.'));
              });
              const appeler = (commande, args) =>
                new Promise((resoudre, rejeter) => {
                  const id = suivant++;
                  attentes.set(id, { resoudre, rejeter });
                  wv.postMessage({ canal: 'six', id, commande, args: args === undefined ? null : args });
                });
              const pont = Object.freeze({
                app: 'windows',
                version: 0,
                connexion: Object.freeze({
                  ouvrir: (url) => appeler('connexion', { url: String(url) }),
                  premierPlan: () => appeler('premier-plan'),
                }),
                reglages: (commande) => appeler('reglages', commande),
                signaler: () => {},
              });
              Object.defineProperty(window, 'sixBureau', { value: pont, writable: false, configurable: false });
            })();
            """;
    }

    private async void SurMessage(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!DeSix(e.Source)) return;
        int id;
        string commande;
        JsonElement args;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var m = doc.RootElement;
            if (m.ValueKind != JsonValueKind.Object
                || !m.TryGetProperty("canal", out var canal) || canal.GetString() != "six"
                || !m.TryGetProperty("id", out var idJson) || !idJson.TryGetInt32(out id)
                || !m.TryGetProperty("commande", out var commandeJson) || commandeJson.GetString() is not { } c)
                return;
            commande = c;
            args = m.TryGetProperty("args", out var a) ? a.Clone() : default;
        }
        catch (JsonException)
        {
            return;
        }

        object reponse;
        try
        {
            reponse = new { canal = "six", id, ok = true, resultat = await _executer(commande, args) };
        }
        catch (Exception ex)
        {
            reponse = new { canal = "six", id, ok = false, erreur = ex.Message };
        }
        // La page a pu changer pendant l'attente (connexion dans le navigateur, autre site) : jamais de réponse ailleurs.
        if (DeSix(_vue.Source)) _vue.PostWebMessageAsJson(JsonSerializer.Serialize(reponse));
    }

    private bool DeSix(string? adresse) =>
        Uri.TryCreate(adresse, UriKind.Absolute, out var u) && Navigation.MemeOrigine(u, _app);
}
