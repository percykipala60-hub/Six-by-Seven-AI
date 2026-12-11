using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using Windows.Foundation;

namespace Six.Windows;

/// <summary>
/// Barre de saisie de Six posée PAR-DESSUS le site (comme la couche flottant.html de navigateur.cjs) : une petite WebView2
/// transparente, à la place et à la taille exactes de la barre (ou du logo rond quand la discussion est réduite) ; le
/// reste du site reste cliquable. Elle charge les mêmes flottant.html / .js / .css que l'app Electron, servis depuis le
/// dossier de l'app (hôte virtuel), avec un petit pont window.sixFlottant ; ses actions repartent vers la page de Six
/// (événement « navigateur-flottant »), filtrées comme dans Electron.
/// </summary>
internal sealed partial class Navigateur
{
    private const string HoteCouche = "flottant.six.local";
    private static readonly string[] ActionsCouche =
        ["envoyer", "conversation", "reduire", "agrandir", "taille", "fichier", "retirer", "outil", "masquer-outils"];

    /// <summary>Pont de la couche : mêmes fonctions que flottant-preload.cjs, par les messages de WebView2.</summary>
    private const string ScriptCouche = """
        (() => {
          const w = window.chrome && window.chrome.webview;
          if (!w) return;
          let rappelEtat = null;
          w.addEventListener('message', (e) => {
            if (rappelEtat && e.data && e.data.canal === 'etat') rappelEtat(e.data.etat);
          });
          const base64 = (tampon) => {
            const o = new Uint8Array(tampon);
            let s = '';
            for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
            return btoa(s);
          };
          const envoyer = (m) => {
            try {
              if (m && m.type === 'fichier' && m.donnees) {
                const d = m.donnees instanceof ArrayBuffer ? m.donnees : m.donnees.buffer;
                m = { type: 'fichier', nom: m.nom, mime: m.mime, donnees64: base64(d) };
              }
              w.postMessage(m);
              return Promise.resolve(true);
            } catch {
              return Promise.resolve(false);
            }
          };
          // Sous Windows, une WebView2 posée sur une autre ne laisse pas voir le site par ses parties transparentes (on
          // verrait le fond de la fenêtre) : la barre devient un panneau opaque compact, et l'app ne garde à l'écran que
          // son rectangle (le site reste visible et cliquable tout autour).
          const STYLE = `
            .barre { gap: 6px; padding: 6px; background: var(--card); border: 1px solid var(--line); }
            .saisie, .pastille, .rond, .fil, .reperes {
              -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none;
            }
            .saisie { border-radius: 14px; background: color-mix(in srgb, var(--ink) 5%, var(--card)); }
            .pastille, .rond { background: color-mix(in srgb, var(--ink) 6%, var(--card)); }
            .fil { background: var(--card); }
            .logo { border-radius: 0; box-shadow: none; }`;
          let image = 0;
          const zone = () => {
            cancelAnimationFrame(image);
            image = requestAnimationFrame(() => {
              let r = null;
              for (const el of document.querySelectorAll('.barre, .logo')) {
                if (getComputedStyle(el).display === 'none') continue;
                const b = el.getBoundingClientRect();
                if (b.width < 1 || b.height < 1) continue;
                r = r
                  ? { g: Math.min(r.g, b.left), h: Math.min(r.h, b.top), d: Math.max(r.d, b.right), b: Math.max(r.b, b.bottom) }
                  : { g: b.left, h: b.top, d: b.right, b: b.bottom };
              }
              w.postMessage({ type: 'zone', zone: r ? [r.g, r.h, r.d - r.g, r.b - r.h] : [] });
            });
          };
          addEventListener('DOMContentLoaded', () => {
            // Feuille construite : la politique de la page (style-src 'self') refuserait une balise <style>.
            const feuille = new CSSStyleSheet();
            feuille.replaceSync(STYLE);
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, feuille];
            new MutationObserver(zone).observe(document.body, { subtree: true, childList: true, attributes: true });
            new ResizeObserver(zone).observe(document.body);
            document.addEventListener('transitionend', zone, true);
            addEventListener('resize', zone);
            zone();
          });
          Object.defineProperty(window, 'sixFlottant', {
            value: Object.freeze({
              action: envoyer,
              taille: (hauteur) => envoyer({ type: 'taille', hauteur }),
              surEtat: (rappel) => {
                rappelEtat = rappel;
                envoyer({ type: 'pret' });
              },
            }),
          });
        })();
        """;

    private WebView2? _couche;
    private Rect _coucheBornes;
    private bool _coucheVisible;
    private string _coucheEtat = "{}";

    private WebView2 Couche()
    {
        if (_couche is not null) return _couche;
        var v = new WebView2
        {
            HorizontalAlignment = HorizontalAlignment.Left,
            VerticalAlignment = VerticalAlignment.Top,
            Width = 1,
            Height = 1,
            Opacity = 0,
            IsHitTestVisible = false,
            DefaultBackgroundColor = global::Windows.UI.Color.FromArgb(0, 0, 0, 0),
        };
        Canvas.SetZIndex(v, 1000); // toujours au-dessus des onglets
        _hote.Children.Add(v);
        _couche = v;
        _ = PreparerCoucheAsync(v);
        return v;
    }

    private async Task PreparerCoucheAsync(WebView2 v)
    {
        try
        {
            var env = _environnement() ?? throw new InvalidOperationException("Navigateur indisponible.");
            await v.EnsureCoreWebView2Async(env);
            v.DefaultBackgroundColor = global::Windows.UI.Color.FromArgb(0, 0, 0, 0); // redit après la création
            var c = v.CoreWebView2;
            var r = c.Settings;
            r.AreHostObjectsAllowed = false;
            r.IsWebMessageEnabled = true;
            r.IsStatusBarEnabled = false;
            r.IsZoomControlEnabled = false;
            r.IsSwipeNavigationEnabled = false;
            r.IsPasswordAutosaveEnabled = false;
            r.IsGeneralAutofillEnabled = false;
#if !DEBUG
            r.AreDevToolsEnabled = false;
#endif
            c.SetVirtualHostNameToFolderMapping(
                HoteCouche, Path.Combine(AppContext.BaseDirectory, "flottant"), CoreWebView2HostResourceAccessKind.DenyCors);
            await c.AddScriptToExecuteOnDocumentCreatedAsync(ScriptCouche);
            var origine = $"https://{HoteCouche}/";
            c.NavigationStarting += (_, e) =>
            {
                if (!e.Uri.StartsWith(origine, StringComparison.Ordinal)) e.Cancel = true;
            };
            c.NewWindowRequested += (_, e) => e.Handled = true;
            c.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            c.WebMessageReceived += (_, e) =>
            {
                if (e.Source.StartsWith(origine, StringComparison.Ordinal)) DepuisCouche(e.WebMessageAsJson);
            };
            c.Navigate(origine + "flottant.html");
        }
        catch
        {
            /* sans couche : la barre reste dans le volet, sous le site */
        }
    }

    private void EnvoyerEtatCouche() =>
        _couche?.CoreWebView2?.PostWebMessageAsJson($$"""{"canal":"etat","etat":{{_coucheEtat}}}""");

    /// <summary>Message de la couche : état demandé, ou action transmise à la page de Six (même filtre qu'Electron).</summary>
    private void DepuisCouche(string json)
    {
        JsonObject? m;
        try
        {
            m = JsonNode.Parse(json) as JsonObject;
        }
        catch (JsonException)
        {
            return;
        }
        var type = (m?["type"] as JsonValue)?.TryGetValue<string>(out var t) == true ? t : null;
        if (m is null || type is null) return;
        if (type == "pret")
        {
            EnvoyerEtatCouche();
            return;
        }
        if (type == "zone")
        {
            // Seul le rectangle de la barre se voit (et reçoit les clics) ; vide : rien.
            if (_couche is not { } vue) return;
            var z = (m["zone"] as JsonArray)?.Select(x => (x as JsonValue)?.TryGetValue<double>(out var d) == true ? d : 0).ToArray() ?? [];
            vue.Clip = new Microsoft.UI.Xaml.Media.RectangleGeometry
            {
                Rect = z.Length == 4 && z[2] > 0 && z[3] > 0 ? new Rect(z[0], z[1], z[2], z[3]) : new Rect(0, 0, 0, 0),
            };
            return;
        }
        if (!ActionsCouche.Contains(type)) return;
        static string Chaine(JsonNode? n, int max) =>
            ((n as JsonValue)?.TryGetValue<string>(out var s) == true ? s : "") is var x && x.Length > max ? x[..max] : x;
        static double Num(JsonNode? n) => (n as JsonValue)?.TryGetValue<double>(out var d) == true ? d : 0;
        object message;
        switch (type)
        {
            case "fichier":
            {
                var b64 = Chaine(m["donnees64"], 60 * 1024 * 1024);
                var taille = b64.Length / 4 * 3;
                if (taille == 0 || taille > 40 * 1024 * 1024) return;
                message = new { type, nom = Chaine(m["nom"], 200) is { Length: > 0 } n ? n : "fichier", mime = Chaine(m["mime"], 100), donnees64 = b64 };
                break;
            }
            case "retirer":
                message = new { type, index = (int)Math.Clamp(Num(m["index"]), 0, 50) };
                break;
            case "outil":
            {
                var outil = Chaine(m["outil"], 20);
                if (outil is not ("pointeur" or "crayon" or "cadre" or "texte")) return;
                message = new { type, outil };
                break;
            }
            case "envoyer":
                message = new { type, texte = Chaine(m["texte"], 20000) };
                break;
            case "taille":
                message = new { type, hauteur = Math.Clamp(Num(m["hauteur"]), 40, 620) };
                break;
            default:
                message = new { type };
                break;
        }
        _versPage("navigateur-flottant", message);
    }

    /// <summary>Commandes « flottant » (place et état de la barre) et « flottant-cacher » de la page de Six.</summary>
    private bool PiloterCouche(string action, JsonElement c)
    {
        if (action == "flottant-cacher")
        {
            _coucheVisible = false;
            PlacerCouche();
            return true;
        }
        var b = c.TryGetProperty("bornes", out var bb) ? bb : default;
        var lw = _hote.ActualWidth;
        var lh = _hote.ActualHeight;
        var x = Math.Clamp(Nombre(b, "x"), 0, lw);
        var y = Math.Clamp(Nombre(b, "y"), 0, lh);
        _coucheBornes = new Rect(x, y, Math.Clamp(Nombre(b, "largeur"), 0, lw - x), Math.Clamp(Nombre(b, "hauteur"), 0, lh - y));
        _coucheEtat = c.TryGetProperty("etat", out var e) && e.ValueKind == JsonValueKind.Object ? e.GetRawText() : "{}";
        _coucheVisible = true;
        Couche();
        EnvoyerEtatCouche();
        PlacerCouche();
        return true;
    }

    private void PlacerCouche()
    {
        if (_couche is not { } v) return;
        var montrer = _visible && _coucheVisible && _coucheBornes.Width > 0 && _coucheBornes.Height > 0;
        if (montrer)
        {
            Canvas.SetLeft(v, _coucheBornes.X);
            Canvas.SetTop(v, _coucheBornes.Y);
            v.Width = _coucheBornes.Width;
            v.Height = _coucheBornes.Height;
        }
        v.Opacity = montrer ? 1 : 0;
        v.IsHitTestVisible = montrer;
    }
}
