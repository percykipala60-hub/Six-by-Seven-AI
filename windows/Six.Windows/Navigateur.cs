using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Storage.Pickers;
using Windows.Storage.Streams;
using Windows.System;

namespace Six.Windows;

/// <summary>
/// Navigateur de Cosinus et du Chat, portage de app/apps/bureau/navigateur.cjs : de vrais onglets WebView2 posés sur
/// la zone du volet que la page indique (commande « afficher »), un seul visible à la fois (l'onglet actif).
///
/// Comme dans l'app Electron :
/// - chaque discussion (« chat:… », « cosinus:… ») a ses onglets et son propre profil WebView2 (cookies, connexions
///   aux sites) ; rien ne passe d'une discussion à l'autre, ni vers Six (profil de l'app à part) ;
/// - les onglets de chaque discussion sont mémorisés (%LOCALAPPDATA%\Six\navigateur.json) et se rouvrent au retour ;
/// - aucune autorisation accordée d'office (caméra, micro, position, notifications…), téléchargements toujours
///   demandés (« Enregistrer sous ») ;
/// - l'agent de Six (Six en ligne) agit par de vrais gestes (souris, clavier, par le protocole de DevTools), sur des
///   repères posés par un script fixe ; l'adresse et les repères sont revérifiés ici ; les champs secrets ne sont
///   jamais repérés.
///
/// Différences : WebView2 n'a pas de « monde isolé » pour les scripts de Six (ils tournent dans la page, qui pourrait
/// voir les repères) et son zoom de page n'est pas accessible depuis WinUI : le zoom passe par le CSS de la page. La
/// barre de saisie posée par-dessus le site est dans NavigateurFlottant.cs ; l'afficheur de Word/Excel est celui de la page.
/// </summary>
internal sealed partial class Navigateur
{
    private const int OngletsMax = 12;
    private const int GroupesMax = 6;
    private const int MemoireMax = 300;
    private static readonly double[] Zooms = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
    private static readonly Regex Contexte = new(@"^(chat|cosinus):[A-Za-z0-9_-]{1,80}$");
    private static readonly Regex Repere = new("^[a-z0-9]{1,12}$");
    private static readonly Regex AAfficher = new(@"\.(pdf|png|jpe?g|gif|webp|svg|txt|mp4|webm|mp3)$", RegexOptions.IgnoreCase);
    private static readonly Regex Bureautique = new(@"\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$", RegexOptions.IgnoreCase);
    private readonly string _dossierCompte;
    private string FichierMemoire => Path.Combine(_dossierCompte, "navigateur.json");

    private sealed class Onglet
    {
        public required int Id;
        public required WebView2 Vue;
        public required Task Pret;
        public string Voulue = "";
        public double Zoom = 1;
        public CoreWebView2? Core => Vue.CoreWebView2;
        public string Adresse => Core?.Source is { Length: > 0 } s && s != "about:blank" ? s : Voulue;
    }

    private sealed record Groupe(Dictionary<int, Onglet> Onglets, int Actif, string Profil);

    private readonly Canvas _hote;
    private readonly FrameworkElement _page;
    private readonly nint _fenetre;
    private readonly Func<CoreWebView2Environment?> _environnement;
    private readonly Action<string, object> _versPage;
    private readonly Func<string, string, Task<bool>> _confirmer;

    private Dictionary<int, Onglet> _onglets = new();
    private int _actif;
    private string _contexte = "defaut";
    private string _profil = "cosinus";
    private readonly Dictionary<string, Groupe> _groupes = new(); // ordre d'insertion : les plus anciennes d'abord
    private readonly List<string> _ordreGroupes = new();
    private int _suivant = 1;
    private bool _visible;
    private Rect _bornes;
    private JsonObject? _memoire;
    private CancellationTokenSource? _sauvegarde;
    private string _recherche = "";
    /// <summary>Chargement en cours de chaque onglet (pour « charge » et l'attente de l'agent).</summary>
    private readonly Dictionary<int, bool> _chargement = new();

    /// <param name="hote">Calque posé sur la page de Six (même place que la WebView2 de l'app).</param>
    /// <param name="page">La WebView2 de Six (pour placer le menu ⋯).</param>
    /// <param name="versPage">Événement vers la page (pont : canal six-evenement).</param>
    /// <param name="confirmer">Question oui / non dans la fenêtre de Six (titre, texte).</param>
    public Navigateur(
        Canvas hote,
        FrameworkElement page,
        nint fenetre,
        Func<CoreWebView2Environment?> environnement,
        Action<string, object> versPage,
        string dossierCompte,
        Func<string, string, Task<bool>> confirmer)
    {
        _hote = hote;
        _page = page;
        _fenetre = fenetre;
        _environnement = environnement;
        _versPage = versPage;
        _dossierCompte = dossierCompte;
        _confirmer = confirmer;
    }

    // ---------- Mémoire (profil et onglets de chaque discussion) ----------

    private JsonObject Memoire()
    {
        if (_memoire is not null) return _memoire;
        try
        {
            _memoire = JsonNode.Parse(File.ReadAllText(FichierMemoire)) as JsonObject;
        }
        catch
        {
            _memoire = null;
        }
        _memoire ??= new JsonObject();
        if (_memoire["profils"] is not JsonObject) _memoire["profils"] = new JsonObject();
        if (_memoire["onglets"] is not JsonObject) _memoire["onglets"] = new JsonObject();
        return _memoire;
    }

    private JsonObject Profils => (JsonObject)Memoire()["profils"]!;
    private JsonObject OngletsMemorises => (JsonObject)Memoire()["onglets"]!;

    private void SauverMemoire()
    {
        _sauvegarde?.Cancel();
        var jeton = (_sauvegarde = new CancellationTokenSource()).Token;
        _ = Task.Delay(600, jeton).ContinueWith(_ =>
        {
            if (jeton.IsCancellationRequested) return;
            try
            {
                var o = OngletsMemorises;
                while (o.Count > MemoireMax) o.Remove(o.First().Key);
                Directory.CreateDirectory(_dossierCompte);
                File.WriteAllText(FichierMemoire, Memoire().ToJsonString());
            }
            catch
            {
                /* disque plein : la mémoire reste pour cette session */
            }
        }, TaskScheduler.FromCurrentSynchronizationContext());
    }

    /// <summary>Nom de profil WebView2 de la discussion (lettres, chiffres, « - » et « _ » : permis par WebView2).</summary>
    private string ProfilDe(string contexte)
    {
        if (contexte == "defaut") return "cosinus";
        if (Profils[contexte]?.GetValue<string>() is { } p) return p;
        return "six-" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(contexte)))[..24].ToLowerInvariant();
    }

    private void NoterOnglets()
    {
        if (_contexte == "defaut") return;
        var ids = _onglets.Keys.ToList();
        var urls = ids.Select(id => _onglets[id].Adresse).ToList();
        var gardes = urls.Where(Ouvrable).Take(OngletsMax).ToList();
        var o = OngletsMemorises;
        o.Remove(_contexte); // retirée puis remise : la discussion passe en dernier (la plus récente)
        if (gardes.Count > 0)
        {
            var actif = _onglets.TryGetValue(_actif, out var a) ? Math.Max(0, gardes.IndexOf(a.Adresse)) : 0;
            o[_contexte] = new JsonObject
            {
                ["urls"] = new JsonArray(gardes.Select(u => (JsonNode)u).ToArray()),
                ["actif"] = actif,
            };
        }
        SauverMemoire();
    }

    // ---------- Adresses ----------

    private static bool Web(string? u) =>
        Uri.TryCreate(u, UriKind.Absolute, out var x) && (x.Scheme == Uri.UriSchemeHttps || x.Scheme == Uri.UriSchemeHttp);

    private static bool EstFichier(string? u) => Uri.TryCreate(u, UriKind.Absolute, out var x) && x.IsFile;

    private static bool Ouvrable(string? u) => Web(u) || EstFichier(u);

    /// <summary>
    /// Adresse que l'agent peut ouvrir : page web publique (déjà vérifiée par le serveur ; refait ici pour ne jamais
    /// laisser l'agent atteindre cet ordinateur ou son réseau local).
    /// </summary>
    internal static bool WebPublique(string? u)
    {
        if (!Web(u) || !Uri.TryCreate(u, UriKind.Absolute, out var x)) return false;
        if (!string.IsNullOrEmpty(x.UserInfo)) return false;
        var h = x.Host.Trim('[', ']').ToLowerInvariant();
        if (h.Length == 0 || h == "localhost" || Regex.IsMatch(h, @"\.(localhost|local|internal|lan|home)$")) return false;
        if (IPAddress.TryParse(h, out var ip))
        {
            if (ip.AddressFamily != AddressFamily.InterNetwork) return false; // IPv6 écrite en clair : jamais
            var b = ip.GetAddressBytes();
            return !(b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224
                || (b[0] == 100 && b[1] >= 64 && b[1] <= 127)
                || (b[0] == 169 && b[1] == 254)
                || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                || (b[0] == 192 && b[1] == 168));
        }
        return !h.Contains(':');
    }

    /// <summary>Adresse reçue : un chemin Windows (guillemets de « Copier en tant que chemin » compris) devient file://.</summary>
    internal static string VersAdresse(string? texte)
    {
        if (string.IsNullOrWhiteSpace(texte) || texte.Length > 4000) return "";
        var t = texte.Trim();
        if (t.Length > 1 && t[0] == '"' && t[^1] == '"') t = t[1..^1];
        if (Regex.IsMatch(t, @"^[a-zA-Z]:[\\/]") || Regex.IsMatch(t, @"^\\\\[^\\]"))
            return new Uri(t).AbsoluteUri;
        return Ouvrable(t) ? t : "";
    }

    // ---------- Onglets ----------

    private Onglet? Actif => _onglets.GetValueOrDefault(_actif);

    private Onglet NouvelOnglet(string? url = null)
    {
        if (_onglets.Count >= OngletsMax) FermerOnglet(_onglets.Keys.First());
        var vue = new WebView2
        {
            HorizontalAlignment = HorizontalAlignment.Left,
            VerticalAlignment = VerticalAlignment.Top,
            Width = 1,
            Height = 1,
            Opacity = 0,
            IsHitTestVisible = false,
            DefaultBackgroundColor = global::Windows.UI.Color.FromArgb(255, 0x15, 0x17, 0x1c),
        };
        _hote.Children.Add(vue);
        var id = _suivant++;
        var onglet = new Onglet { Id = id, Vue = vue, Pret = Task.CompletedTask };
        if (url is not null && Ouvrable(url)) onglet.Voulue = url;
        onglet.Pret = PreparerAsync(onglet, _profil);
        _onglets[id] = onglet;
        EnvoyerOnglets();
        return onglet;
    }

    private async Task PreparerAsync(Onglet o, string profil)
    {
        var env = _environnement() ?? throw new InvalidOperationException("Navigateur indisponible.");
        var options = env.CreateCoreWebView2ControllerOptions();
        options.ProfileName = profil;
        await o.Vue.EnsureCoreWebView2Async(env, options);
        var c = o.Vue.CoreWebView2;
        var r = c.Settings;
        r.IsStatusBarEnabled = true;
        r.IsPasswordAutosaveEnabled = false;
        r.IsGeneralAutofillEnabled = false;
        r.IsSwipeNavigationEnabled = false;
        r.AreHostObjectsAllowed = false;
        r.IsWebMessageEnabled = false;
        r.AreDefaultScriptDialogsEnabled = true;
#if !DEBUG
        r.AreDevToolsEnabled = false;
#endif
        // Barres de défilement fines (6 px), comme dans le reste de Six, sur tous les sites ouverts ici.
        await c.AddScriptToExecuteOnDocumentCreatedAsync(BarresFines);
        c.NavigationStarting += (_, e) =>
        {
            // Pages web, et fichiers de l'ordinateur (ouverts par la personne) ; rien d'autre (six:, ms-settings:…).
            if (!Ouvrable(e.Uri)) e.Cancel = true;
        };
        c.NewWindowRequested += (_, e) =>
        {
            // Un lien qui ouvre une fenêtre ouvre un nouvel onglet, comme dans un navigateur.
            e.Handled = true;
            if (Web(e.Uri)) ChoisirOnglet(NouvelOnglet(e.Uri).Id);
        };
        c.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        c.DownloadStarting += SurTelechargement;
        void Maj()
        {
            if (o.Id == _actif) EnvoyerEtat();
            EnvoyerOnglets();
        }
        c.SourceChanged += (_, _) => Maj();
        c.HistoryChanged += (_, _) => Maj();
        c.DocumentTitleChanged += (_, _) => Maj();
        c.NavigationStarting += (_, _) =>
        {
            _chargement[o.Id] = true;
            Maj();
        };
        c.NavigationCompleted += (_, _) =>
        {
            _chargement[o.Id] = false;
            if (Math.Abs(o.Zoom - 1) > 0.001) _ = AppliquerZoomAsync(o);
            Maj();
        };
        c.Find.MatchCountChanged += (_, _) => EnvoyerRecherche(o);
        c.Find.ActiveMatchIndexChanged += (_, _) => EnvoyerRecherche(o);
        if (o.Voulue.Length > 0) c.Navigate(o.Voulue);
        Placer();
    }

    private void EnvoyerRecherche(Onglet o)
    {
        if (o.Id != _actif || o.Core is not { } c) return;
        var n = Math.Max(0, c.Find.MatchCount);
        var i = c.Find.ActiveMatchIndex;
        _versPage("navigateur-recherche", new { trouves = n, position = n == 0 ? 0 : Math.Clamp(i + 1, 1, n) });
    }

    private const string BarresFines = """
        (() => {
          const poser = () => {
            const s = document.createElement('style');
            s.textContent = '::-webkit-scrollbar{width:6px!important;height:6px!important}' +
              '::-webkit-scrollbar-button{display:none!important;width:0!important;height:0!important}' +
              '::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent!important}' +
              '::-webkit-scrollbar-thumb{border-radius:6px!important;background:rgba(128,128,128,.45)!important}' +
              '::-webkit-scrollbar-thumb:hover{background:rgba(128,128,128,.7)!important}';
            (document.head || document.documentElement).appendChild(s);
          };
          if (document.documentElement) poser(); else addEventListener('DOMContentLoaded', poser, { once: true });
        })();
        """;

    private void FermerVues(IEnumerable<Onglet> liste)
    {
        foreach (var o in liste.ToList())
        {
            _hote.Children.Remove(o.Vue);
            _chargement.Remove(o.Id);
            o.Vue.Close();
        }
    }

    private void ChoisirOnglet(int id)
    {
        if (!_onglets.ContainsKey(id)) return;
        ArreterRecherche();
        _actif = id;
        Placer();
        EnvoyerEtat();
        EnvoyerOnglets();
    }

    private void FermerOnglet(int id)
    {
        if (!_onglets.TryGetValue(id, out var o)) return;
        var ids = _onglets.Keys.ToList();
        var i = ids.IndexOf(id);
        _onglets.Remove(id);
        FermerVues(new[] { o });
        if (id == _actif)
        {
            var reste = _onglets.Keys.ToList();
            _actif = reste.Count > 0 ? reste[Math.Min(i, reste.Count - 1)] : NouvelOnglet().Id;
            Placer();
            EnvoyerEtat();
        }
        EnvoyerOnglets();
    }

    /// <summary>Discussion affichée : ses onglets et son profil remplacent ceux de la précédente (mise de côté).</summary>
    private void ChangerContexte(string nouveau)
    {
        if (nouveau == _contexte) return;
        ArreterRecherche();
        _groupes[_contexte] = new Groupe(_onglets, _actif, _profil);
        _ordreGroupes.Remove(_contexte);
        _ordreGroupes.Add(_contexte);
        foreach (var o in _onglets.Values) o.Vue.Visibility = Visibility.Collapsed;
        if (_groupes.Remove(nouveau, out var g))
        {
            _ordreGroupes.Remove(nouveau);
            (_onglets, _actif, _profil) = (g.Onglets, g.Actif, g.Profil);
        }
        else
        {
            (_onglets, _actif, _profil) = (new Dictionary<int, Onglet>(), 0, ProfilDe(nouveau));
        }
        _contexte = nouveau;
        // Au-delà, les onglets de la plus ancienne se ferment ; leurs adresses restent mémorisées.
        while (_ordreGroupes.Count > GroupesMax)
        {
            var vieux = _ordreGroupes[0];
            _ordreGroupes.RemoveAt(0);
            if (_groupes.Remove(vieux, out var v)) FermerVues(v.Onglets.Values);
        }
        if (_onglets.Count == 0)
        {
            // Retour sur une discussion : ses onglets mémorisés se rouvrent (fichiers seulement s'ils existent encore).
            var m = OngletsMemorises[nouveau] as JsonObject;
            var urls = (m?["urls"] as JsonArray)?.Select(n => n?.GetValue<string>() ?? "")
                .Where(u => Web(u) || (EstFichier(u) && File.Exists(new Uri(u).LocalPath)))
                .Take(OngletsMax).ToList() ?? [];
            var ids = urls.Select(u => NouvelOnglet(u).Id).ToList();
            var i = m?["actif"]?.GetValue<int>() ?? 0;
            _actif = ids.Count > 0 ? ids[Math.Clamp(i, 0, ids.Count - 1)] : NouvelOnglet().Id;
        }
        Placer();
        EnvoyerEtat();
        EnvoyerOnglets();
    }

    /// <summary>Premier message d'une discussion : son brouillon (onglets, profil) devient le sien ; un brouillon neuf repart.</summary>
    private void Adopter(string de, string vers)
    {
        Profils[vers] = ProfilDe(de);
        Profils[de] = "six-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant();
        var o = OngletsMemorises;
        if (o[de] is JsonNode n)
        {
            o.Remove(de);
            o[vers] = n;
        }
        if (_contexte == de) _contexte = vers;
        else if (_groupes.Remove(de, out var g))
        {
            _groupes[vers] = g;
            var i = _ordreGroupes.IndexOf(de);
            if (i >= 0) _ordreGroupes[i] = vers;
        }
        SauverMemoire();
    }

    // ---------- Place et état ----------

    private void Placer()
    {
        PlacerCouche();
        foreach (var (id, o) in _onglets)
        {
            var montrer = _visible && id == _actif && _bornes.Width > 0 && _bornes.Height > 0;
            if (montrer)
            {
                Canvas.SetLeft(o.Vue, _bornes.X);
                Canvas.SetTop(o.Vue, _bornes.Y);
                o.Vue.Width = _bornes.Width;
                o.Vue.Height = _bornes.Height;
                o.Vue.Opacity = 1;
                o.Vue.IsHitTestVisible = true;
            }
            // Un onglet en préparation reste dans l'arbre (WebView2 en a besoin), invisible et sans clic.
            var pret = o.Core is not null;
            o.Vue.Visibility = montrer || !pret ? Visibility.Visible : Visibility.Collapsed;
            if (!montrer)
            {
                o.Vue.Opacity = 0;
                o.Vue.IsHitTestVisible = false;
            }
        }
    }

    private void EnvoyerEtat()
    {
        if (Actif is not { } o) return;
        var c = o.Core;
        _versPage("navigateur-etat", new
        {
            url = c?.Source is { Length: > 0 } s && s != "about:blank" ? s : o.Voulue,
            titre = c?.DocumentTitle ?? "",
            charge = c is null || (_chargement.TryGetValue(o.Id, out var ch) && ch),
            retour = c?.CanGoBack == true,
            avant = c?.CanGoForward == true,
            zoom = (int)Math.Round(o.Zoom * 100),
        });
    }

    internal sealed record OngletBarre(int Id, string Titre, bool Actif);
    internal event Action<IReadOnlyList<OngletBarre>>? OngletsBarreChanges;

    private void EnvoyerOnglets()
    {
        NoterOnglets();
        var onglets = _onglets.Select(p => new
        {
            id = p.Key,
            titre = p.Value.Core?.DocumentTitle is { Length: > 0 } t ? t
                : p.Value.Adresse is { Length: > 0 } a ? a : "Nouvel onglet",
            url = p.Value.Adresse,
            charge = p.Value.Core is null,
        }).ToList();
        _versPage("navigateur-onglets", new { actif = _actif, onglets });
        OngletsBarreChanges?.Invoke(onglets.Select(o => new OngletBarre(o.id, o.titre, o.id == _actif)).ToList());
    }

    /// <summary>La page de Six change (autre adresse) : le navigateur se cache jusqu'à ce que le volet le replace.</summary>
    public void Cacher()
    {
        _visible = false;
        Placer();
    }

    // ---------- Zoom, recherche ----------

    private async Task AppliquerZoomAsync(Onglet o)
    {
        if (o.Core is not { } c) return;
        var z = o.Zoom.ToString(System.Globalization.CultureInfo.InvariantCulture);
        try
        {
            await c.ExecuteScriptAsync($"document.documentElement.style.zoom = '{z}'");
        }
        catch
        {
            /* page en cours de chargement : le zoom est remis à la fin du chargement */
        }
    }

    private void Zoomer(int sens)
    {
        if (Actif is not { } o) return;
        if (sens == 0) o.Zoom = 1;
        else
        {
            var i = Array.FindIndex(Zooms, z => z >= o.Zoom - 0.001);
            var j = Math.Clamp((i < 0 ? Array.IndexOf(Zooms, 1.0) : i) + Math.Sign(sens), 0, Zooms.Length - 1);
            o.Zoom = Zooms[j];
        }
        _ = AppliquerZoomAsync(o);
        EnvoyerEtat();
    }

    private async Task RechercherAsync(string texte, bool suite, bool precedent)
    {
        if (Actif?.Core is not { } c) return;
        if (texte.Length == 0)
        {
            ArreterRecherche();
            _versPage("navigateur-recherche", new { trouves = 0, position = 0 });
            return;
        }
        texte = texte.Length > 200 ? texte[..200] : texte;
        if (suite && texte == _recherche)
        {
            if (precedent) c.Find.FindPrevious();
            else c.Find.FindNext();
            return;
        }
        _recherche = texte;
        var env = _environnement();
        if (env is null) return;
        var options = env.CreateFindOptions();
        options.FindTerm = texte;
        options.SuppressDefaultFindDialog = true;
        options.ShouldHighlightAllMatches = true;
        await c.Find.StartAsync(options);
        if (Actif is { } o) EnvoyerRecherche(o);
    }

    private void ArreterRecherche()
    {
        _recherche = "";
        try
        {
            Actif?.Core?.Find.Stop();
        }
        catch
        {
            /* pas de recherche en cours */
        }
    }

    // ---------- Fichiers et téléchargements ----------

    private async Task ChoisirFichierAsync()
    {
        var selecteur = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        foreach (var t in new[] { ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".txt", ".html", ".htm", ".mp4", ".webm", ".mp3", "*" })
            selecteur.FileTypeFilter.Add(t);
        WinRT.Interop.InitializeWithWindow.Initialize(selecteur, _fenetre);
        var f = await selecteur.PickSingleFileAsync();
        if (f is null) return;
        // Word, Excel, PowerPoint : dans leur application (pas encore d'afficheur dans l'app Windows).
        if (Bureautique.IsMatch(f.Path))
        {
            await MontrerDocumentAsync(f.Path);
            return;
        }
        ChoisirOnglet(NouvelOnglet(new Uri(f.Path).AbsoluteUri).Id);
    }

    /// <summary>
    /// Word, Excel, PowerPoint : le fichier (choisi par la personne) est confié à l'afficheur de Six, que la page pose
    /// à la place du site (comme montrerDocument de navigateur.cjs). Trop gros (plus de 60 Mo) : dans son application.
    /// Les octets voyagent en base64 ; le pont les rend à la page en Uint8Array.
    /// </summary>
    private async Task MontrerDocumentAsync(string chemin)
    {
        try
        {
            if (new FileInfo(chemin).Length > 60L * 1024 * 1024) throw new IOException("trop gros");
            var octets = await File.ReadAllBytesAsync(chemin);
            _versPage("navigateur-commande", new { type = "document", nom = Path.GetFileName(chemin), donnees64 = Convert.ToBase64String(octets) });
        }
        catch
        {
            try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(chemin) { UseShellExecute = true }); } catch { /* pas d application pour ce fichier */ }
        }
    }

    /// <summary>Pas de téléchargement silencieux : « Enregistrer sous » demande toujours où enregistrer.</summary>
    private async void SurTelechargement(CoreWebView2 sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var report = e.GetDeferral();
        try
        {
            e.Handled = true; // pas de panneau de téléchargements d'Edge
            var nom = Path.GetFileName(e.ResultFilePath);
            var ext = Path.GetExtension(nom);
            var selecteur = new FileSavePicker
            {
                SuggestedStartLocation = PickerLocationId.Downloads,
                SuggestedFileName = Path.GetFileNameWithoutExtension(nom),
            };
            selecteur.FileTypeChoices.Add(ext.Length > 1 ? ext.TrimStart('.').ToUpperInvariant() : "Fichier",
                [ext.Length > 1 ? ext : ".bin"]);
            WinRT.Interop.InitializeWithWindow.Initialize(selecteur, _fenetre);
            var f = await selecteur.PickSaveFileAsync();
            if (f is null)
            {
                e.Cancel = true;
                return;
            }
            e.ResultFilePath = f.Path;
            var operation = e.DownloadOperation;
            var profil = _profil;
            operation.StateChanged += (_, _) =>
            {
                // PDF, image, texte : affiché dans un nouvel onglet, comme dans Edge.
                if (operation.State == CoreWebView2DownloadState.Completed && AAfficher.IsMatch(f.Path) && profil == _profil)
                    _hote.DispatcherQueue.TryEnqueue(() => ChoisirOnglet(NouvelOnglet(new Uri(f.Path).AbsoluteUri).Id));
            };
        }
        catch
        {
            e.Cancel = true;
        }
        finally
        {
            report.Complete();
        }
    }

    private async Task EffacerDonneesAsync()
    {
        if (Actif?.Core is not { } c) return;
        var oui = await _confirmer(
            "Effacer les données de navigation de cette discussion ?",
            "Les cookies, connexions aux sites, fichiers en cache et données des sites de cette discussion seront effacés. Les autres discussions ne changent pas.");
        if (!oui) return;
        await c.Profile.ClearBrowsingDataAsync();
        foreach (var o in _onglets.Values) o.Core?.Reload();
    }

    // ---------- Menu ⋯ ----------

    private void OuvrirMenu(double x, double y)
    {
        if (Actif is not { } o || o.Core is not { } c) return;
        var url = o.Adresse;
        var zoom = (int)Math.Round(o.Zoom * 100);
        var menu = new MenuFlyout();
        void Element(string texte, Action action, bool actif = true)
        {
            var e = new MenuFlyoutItem { Text = texte, IsEnabled = actif };
            e.Click += (_, _) => action();
            menu.Items.Add(e);
        }
        void Separateur() => menu.Items.Add(new MenuFlyoutSeparator());
        Element("Nouvel onglet", () => ChoisirOnglet(NouvelOnglet().Id));
        Element("Ouvrir un fichier…", () => _ = ChoisirFichierAsync());
        Separateur();
        Element("Rechercher dans la page…", () => _versPage("navigateur-commande", new { type = "rechercher" }));
        Element("Imprimer…", () => c.ShowPrintUI(CoreWebView2PrintDialogKind.Browser));
        Separateur();
        Element($"Zoom : {zoom} %", () => { }, false);
        Element("Zoom avant", () => Zoomer(1));
        Element("Zoom arrière", () => Zoomer(-1));
        Element("Taille normale", () => Zoomer(0), zoom != 100);
        Separateur();
        Element("Copier le lien", () =>
        {
            var p = new global::Windows.ApplicationModel.DataTransfer.DataPackage();
            p.SetText(url);
            global::Windows.ApplicationModel.DataTransfer.Clipboard.SetContent(p);
        }, Web(url));
        Element("Ouvrir dans le navigateur de l'ordinateur", () => _ = Launcher.LaunchUriAsync(new Uri(url)), Web(url));
        if (EstFichier(url))
            Element("Afficher dans le dossier", () => Fichiers.Montrer(new Uri(url).LocalPath));
        Element("Téléchargements", () => _ = Launcher.LaunchFolderPathAsync(
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")));
        Element("Historique", () => _versPage("navigateur-commande", new { type = "historique" }));
        Separateur();
        Element("Effacer les données de navigation…", () => _ = EffacerDonneesAsync());
        menu.ShowAt(_page, new Microsoft.UI.Xaml.Controls.Primitives.FlyoutShowOptions
        {
            Position = new Point(Math.Clamp(x, 0, 8000), Math.Clamp(y, 0, 8000)),
        });
    }

    // ---------- Capture et sélection ----------

    private static async Task<byte[]?> CaptureAsync(CoreWebView2 c)
    {
        using var flux = new InMemoryRandomAccessStream();
        await c.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, flux);
        if (flux.Size == 0) return null;
        flux.Seek(0);
        var octets = new byte[flux.Size];
        using var lecteur = new DataReader(flux);
        await lecteur.LoadAsync((uint)flux.Size);
        lecteur.ReadBytes(octets);
        return octets;
    }

    private static string DataUrl(byte[] png) => "data:image/png;base64," + Convert.ToBase64String(png);

    /// <summary>Petite image d'une zone de la capture (pixels physiques), au plus 900 px de large.</summary>
    private static async Task<string?> DecouperAsync(byte[] png, Rect zone)
    {
        using var entree = new InMemoryRandomAccessStream();
        await entree.WriteAsync(png.AsBuffer());
        entree.Seek(0);
        var decodeur = await BitmapDecoder.CreateAsync(entree);
        var x = (uint)Math.Clamp(zone.X, 0, decodeur.PixelWidth - 1);
        var y = (uint)Math.Clamp(zone.Y, 0, decodeur.PixelHeight - 1);
        var l = (uint)Math.Clamp(zone.Width, 1, decodeur.PixelWidth - x);
        var h = (uint)Math.Clamp(zone.Height, 1, decodeur.PixelHeight - y);
        var echelle = l > 900 ? 900.0 / l : 1.0;
        var transformation = new BitmapTransform
        {
            Bounds = new BitmapBounds { X = (uint)(x * echelle), Y = (uint)(y * echelle), Width = (uint)(l * echelle), Height = (uint)(h * echelle) },
            ScaledWidth = (uint)(decodeur.PixelWidth * echelle),
            ScaledHeight = (uint)(decodeur.PixelHeight * echelle),
            InterpolationMode = BitmapInterpolationMode.Fant,
        };
        var pixels = await decodeur.GetPixelDataAsync(
            BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied, transformation,
            ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage);
        using var sortie = new InMemoryRandomAccessStream();
        var encodeur = await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, sortie);
        encodeur.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied,
            transformation.Bounds.Width, transformation.Bounds.Height, 96, 96, pixels.DetachPixelData());
        await encodeur.FlushAsync();
        sortie.Seek(0);
        var octets = new byte[sortie.Size];
        using var lecteur = new DataReader(sortie);
        await lecteur.LoadAsync((uint)sortie.Size);
        lecteur.ReadBytes(octets);
        return DataUrl(octets);
    }

    /// <summary>Script de la page évalué par DevTools, promesse attendue ; valeur JSON (ou null).</summary>
    internal static async Task<JsonElement?> EvaluerAsync(CoreWebView2 c, string script)
    {
        var parametres = JsonSerializer.Serialize(new { expression = script, awaitPromise = true, returnByValue = true });
        var json = await c.CallDevToolsProtocolMethodAsync("Runtime.evaluate", parametres);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.TryGetProperty("exceptionDetails", out _)) return null;
        return doc.RootElement.TryGetProperty("result", out var r) && r.TryGetProperty("value", out var v)
            ? v.Clone()
            : null;
    }

    /// <summary>
    /// Sélection en direct dans la vraie page (bouton « modificateur » du volet) : l'élément sous la souris est
    /// entouré, un clic le choisit (sans déclencher le site) et reçoit un numéro ; null si Échap ou autre page.
    /// </summary>
    private async Task<object?> SelectionnerAsync(Onglet o)
    {
        if (o.Core is not { } c) return null;
        var fin = new TaskCompletionSource<JsonElement?>();
        void Partie(CoreWebView2 s, CoreWebView2NavigationStartingEventArgs a) => fin.TrySetResult(null);
        c.NavigationStarting += Partie;
        try
        {
            var r = await Task.WhenAny(EvaluerAsync(c, ScriptSelection), fin.Task);
            if (await r is not { ValueKind: JsonValueKind.Object } choix) return null;
            string? image = null;
            try
            {
                var echelle = o.Vue.XamlRoot?.RasterizationScale ?? 1.0;
                var z = o.Zoom * echelle;
                if (await CaptureAsync(c) is { } png)
                    image = await DecouperAsync(png, new Rect(
                        choix.GetProperty("x").GetDouble() * z,
                        choix.GetProperty("y").GetDouble() * z,
                        Math.Max(1, choix.GetProperty("largeur").GetDouble() * z),
                        Math.Max(1, choix.GetProperty("hauteur").GetDouble() * z)));
            }
            catch
            {
                image = null;
            }
            var resultat = JsonNode.Parse(choix.GetRawText())!.AsObject();
            resultat["image"] = image;
            return resultat;
        }
        finally
        {
            c.NavigationStarting -= Partie;
        }
    }

    private const string ScriptSelection = """
        (() => new Promise((fini) => {
          const S = window.__sixSel || (window.__sixSel = { n: 0, badges: [] });
          if (S.stop) S.stop();
          const cadre = document.createElement('div');
          cadre.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #4f7cff;' +
            'background:rgba(79,124,255,.12);border-radius:4px;transition:all .06s;display:none';
          document.documentElement.appendChild(cadre);
          const curseur = document.createElement('style');
          curseur.textContent = '*{cursor:crosshair!important}';
          document.documentElement.appendChild(curseur);
          const viser = (e) => {
            const el = e.target;
            if (!el || !el.getBoundingClientRect) return;
            const r = el.getBoundingClientRect();
            Object.assign(cadre.style, { display: 'block', left: r.left + 'px', top: r.top + 'px',
              width: r.width + 'px', height: r.height + 'px' });
          };
          const bloquer = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
          const chemin = (el) => {
            const parts = [];
            for (let n = el; n && n.nodeType === 1 && parts.length < 5; n = n.parentElement) {
              if (n.id) { parts.unshift('#' + CSS.escape(n.id)); break; }
              let i = 1; for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
              parts.unshift(n.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
            }
            return parts.join(' > ');
          };
          const choisir = (e) => {
            bloquer(e);
            const el = e.target;
            const r = el.getBoundingClientRect();
            S.n += 1;
            const b = document.createElement('div');
            b.textContent = String(S.n);
            b.style.cssText = 'position:absolute;z-index:2147483647;pointer-events:none;min-width:20px;height:20px;padding:0 5px;' +
              'border-radius:10px;background:#4f7cff;color:#fff;font:700 12px/20px system-ui,sans-serif;text-align:center;' +
              'box-shadow:0 2px 6px rgba(0,0,0,.35);left:' + (r.left + scrollX - 8) + 'px;top:' + (r.top + scrollY - 8) + 'px';
            document.documentElement.appendChild(b);
            S.badges.push(b);
            const lien = el.closest && el.closest('a');
            const texte = (el.innerText || el.value || el.alt || el.title || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
            arreter({ n: S.n, balise: el.tagName.toLowerCase(), texte: texte.slice(0, 300), lien: lien ? lien.href : '',
              selecteur: chemin(el), x: r.left, y: r.top, largeur: r.width, hauteur: r.height,
              page: { largeur: innerWidth, hauteur: innerHeight } });
          };
          const touche = (e) => { if (e.key === 'Escape') { bloquer(e); arreter(null); } };
          const evts = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick', 'dblclick', 'contextmenu'];
          function arreter(res) {
            removeEventListener('mousemove', viser, true);
            removeEventListener('click', choisir, true);
            removeEventListener('keydown', touche, true);
            evts.forEach((t) => removeEventListener(t, bloquer, true));
            cadre.remove(); curseur.remove(); S.stop = null;
            fini(res);
          }
          S.stop = () => arreter(null);
          addEventListener('mousemove', viser, true);
          addEventListener('click', choisir, true);
          addEventListener('keydown', touche, true);
          evts.forEach((t) => addEventListener(t, bloquer, true));
        }))()
        """;

    private const string ScriptFinSelection = """
        (() => { const S = window.__sixSel; if (S) { if (S.stop) S.stop();
          S.badges.forEach((b) => b.remove()); } window.__sixSel = null; return true; })()
        """;

    // ---------- Agent de Six ----------

    private static readonly string[] GestesAgent = ["ouvrir", "observer", "cliquer", "remplir", "touche", "retour", "avant", "defiler"];

    /// <summary>Touches que Six peut presser (nom reçu → touche, code, code Windows) ; jamais de raccourci.</summary>
    private static readonly Dictionary<string, (string Cle, string Code, int Vk)> TouchesAgent = new()
    {
        ["Entree"] = ("Enter", "Enter", 13),
        ["Echap"] = ("Escape", "Escape", 27),
        ["Tab"] = ("Tab", "Tab", 9),
        ["Haut"] = ("ArrowUp", "ArrowUp", 38),
        ["Bas"] = ("ArrowDown", "ArrowDown", 40),
        ["Gauche"] = ("ArrowLeft", "ArrowLeft", 37),
        ["Droite"] = ("ArrowRight", "ArrowRight", 39),
        ["PageSuivante"] = ("PageDown", "PageDown", 34),
        ["PagePrecedente"] = ("PageUp", "PageUp", 33),
    };

    private const string ScriptObserver = """
        (() => {
          document.querySelectorAll('[data-six-agent]').forEach((e) => e.removeAttribute('data-six-agent'));
          const visible = (el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.disabled;
          };
          const elements = [];
          const sel = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]';
          for (const el of document.querySelectorAll(sel)) {
            if (elements.length >= 70) break;
            const type = (el.getAttribute('type') || el.tagName).toLowerCase();
            const secret = /password|hidden|file/.test(el.type || '') ||
              /password|one-time-code|cc-/.test(el.getAttribute('autocomplete') || '');
            if (secret || !visible(el)) continue;
            const nom = (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) ||
              el.getAttribute('placeholder') || el.innerText || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 120);
            const id = Math.random().toString(36).slice(2, 10);
            el.setAttribute('data-six-agent', id);
            elements.push({ id, nom, type: el.isContentEditable && type === 'div' ? 'textarea' : type });
          }
          return { url: location.href, titre: document.title, elements,
            texte: ((document.body && document.body.innerText) || '').slice(0, 6500) };
        })()
        """;

    private static string ScriptViser(string id, bool champ) => $$"""
        (() => {
          const el = document.querySelector('[data-six-agent="{{id}}"]');
          if (!el) return null;
          el.scrollIntoView({ block: 'center', inline: 'center' });
          if ({{(champ ? "true" : "false")}}) {
            el.focus();
            if (typeof el.select === 'function') el.select();
            else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
          }
          const b = el.getBoundingClientRect();
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        })()
        """;

    private static Task Cdp(CoreWebView2 c, string methode, object parametres) =>
        c.CallDevToolsProtocolMethodAsync(methode, JsonSerializer.Serialize(parametres)).AsTask();

    /// <summary>Une vraie touche du clavier dans la page (comme la personne l'appuierait).</summary>
    private static async Task PresserAsync(CoreWebView2 c, (string Cle, string Code, int Vk) t)
    {
        await Cdp(c, "Input.dispatchKeyEvent", t.Cle == "Enter"
            ? new { type = "keyDown", key = t.Cle, code = t.Code, windowsVirtualKeyCode = t.Vk, text = "\r" }
            : (object)new { type = "rawKeyDown", key = t.Cle, code = t.Code, windowsVirtualKeyCode = t.Vk });
        await Cdp(c, "Input.dispatchKeyEvent", new { type = "keyUp", key = t.Cle, code = t.Code, windowsVirtualKeyCode = t.Vk });
    }

    /// <summary>Laisse la page réagir (chargement, animation) avant d'observer, sans attendre indéfiniment.</summary>
    private async Task AttendrePageAsync(Onglet o, int ms)
    {
        await Task.Delay(450);
        var limite = DateTime.UtcNow.AddMilliseconds(ms);
        while (DateTime.UtcNow < limite && _chargement.TryGetValue(o.Id, out var ch) && ch) await Task.Delay(150);
        await Task.Delay(300);
    }

    /// <summary>
    /// Six en ligne pilote l'onglet affiché (outil « naviguer ») : le serveur a déjà vérifié l'adresse, le clic et le
    /// champ ; l'app refait la vérification de l'adresse et des repères. Gestes réels (souris, clavier).
    /// </summary>
    private async Task<JsonElement?> AgirAsync(JsonElement c)
    {
        var geste = Texte(c, "geste") ?? "observer";
        if (!GestesAgent.Contains(geste)) throw new InvalidOperationException("Action navigateur inconnue.");
        if (_onglets.Count == 0) _actif = NouvelOnglet().Id;
        var o = Actif ?? throw new InvalidOperationException("Navigateur indisponible.");
        await o.Pret;
        var w = o.Core ?? throw new InvalidOperationException("Navigateur indisponible.");
        async Task<(double X, double Y)> Viser(bool champ)
        {
            var id = Texte(c, "element") ?? "";
            if (!Repere.IsMatch(id)) throw new InvalidOperationException("Repère périmé ou inconnu : observe de nouveau la page.");
            var p = await EvaluerAsync(w, ScriptViser(id, champ));
            if (p is not { ValueKind: JsonValueKind.Object } pt)
                throw new InvalidOperationException("Repère périmé ou inconnu : observe de nouveau la page.");
            return (pt.GetProperty("x").GetDouble() * o.Zoom, pt.GetProperty("y").GetDouble() * o.Zoom);
        }
        switch (geste)
        {
            case "ouvrir":
                var url = Texte(c, "url");
                if (!WebPublique(url)) throw new InvalidOperationException("Adresse refusée : page web publique requise.");
                OuvrirDans(o, url!);
                break;
            case "cliquer":
            {
                var (x, y) = await Viser(false);
                await Cdp(w, "Input.dispatchMouseEvent", new { type = "mouseMoved", x, y });
                await Cdp(w, "Input.dispatchMouseEvent", new { type = "mousePressed", x, y, button = "left", clickCount = 1 });
                await Cdp(w, "Input.dispatchMouseEvent", new { type = "mouseReleased", x, y, button = "left", clickCount = 1 });
                break;
            }
            case "remplir":
                await Viser(true);
                var texte = Texte(c, "texte") ?? "";
                await Cdp(w, "Input.insertText", new { text = texte.Length > 500 ? texte[..500] : texte });
                if (c.TryGetProperty("valider", out var v) && v.ValueKind == JsonValueKind.True)
                    await PresserAsync(w, TouchesAgent["Entree"]);
                break;
            case "touche":
                if (!TouchesAgent.TryGetValue(Texte(c, "touche") ?? "", out var t))
                    throw new InvalidOperationException("Touche non autorisée.");
                await PresserAsync(w, t);
                break;
            case "retour":
                if (w.CanGoBack) w.GoBack();
                break;
            case "avant":
                if (w.CanGoForward) w.GoForward();
                break;
            case "defiler":
                await w.ExecuteScriptAsync($"window.scrollBy({{ top: {(Texte(c, "direction") == "haut" ? -650 : 650)} }})");
                break;
        }
        if (geste != "observer") await AttendrePageAsync(o, geste == "ouvrir" ? 20_000 : 8000);
        var obs = await EvaluerAsync(w, ScriptObserver);
        EnvoyerEtat();
        EnvoyerOnglets();
        return obs;
    }

    private void OuvrirDans(Onglet o, string url)
    {
        o.Voulue = url;
        if (o.Core is { } c) c.Navigate(url);
        else _ = o.Pret.ContinueWith(_ => o.Core?.Navigate(url), TaskScheduler.FromCurrentSynchronizationContext());
    }

    private static string? Texte(JsonElement e, string nom) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nom, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString()
            : null;

    private static double Nombre(JsonElement e, string nom) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nom, out var v) && v.ValueKind == JsonValueKind.Number
            ? v.GetDouble()
            : 0;

    // ---------- Commandes de la page ----------

    /// <summary>Commande venue de la page de Six (pont : navigateur). Toujours sur le fil de l'interface.</summary>
    public async Task<object?> PiloterAsync(JsonElement c)
    {
        if (c.ValueKind != JsonValueKind.Object) return false;
        var action = Texte(c, "action");
        if (action == "contexte")
        {
            var x = Texte(c, "contexte");
            if (x is null || !Contexte.IsMatch(x)) return false;
            ChangerContexte(x);
            return true;
        }
        if (action == "contexte-adopter")
        {
            var de = Texte(c, "de");
            var vers = Texte(c, "vers");
            if (de is null || vers is null || de == vers || !Contexte.IsMatch(de) || !Contexte.IsMatch(vers)) return false;
            Adopter(de, vers);
            return true;
        }
        if (action is "flottant" or "flottant-cacher") return PiloterCouche(action, c);
        if (action == "onglet-nouveau")
        {
            ChoisirOnglet(NouvelOnglet(VersAdresse(Texte(c, "url")) is { Length: > 0 } u ? u : null).Id);
            return true;
        }
        if (_onglets.Count == 0) _actif = NouvelOnglet().Id;
        var o = Actif;
        if (o is null) return false;
        switch (action)
        {
            case "afficher":
            {
                var b = c.TryGetProperty("bornes", out var bb) ? bb : default;
                var lw = _hote.ActualWidth;
                var lh = _hote.ActualHeight;
                var x = Math.Clamp(Nombre(b, "x"), 0, lw);
                var y = Math.Clamp(Nombre(b, "y"), 0, lh);
                _bornes = new Rect(x, y, Math.Clamp(Nombre(b, "largeur"), 0, lw - x), Math.Clamp(Nombre(b, "hauteur"), 0, lh - y));
                _visible = true;
                Placer();
                return true;
            }
            case "cacher":
                Cacher();
                return true;
            case "capture":
            {
                await o.Pret;
                return o.Core is { } core && await CaptureAsync(core) is { } png ? DataUrl(png) : null;
            }
            case "ouvrir":
            {
                var url = VersAdresse(Texte(c, "url"));
                if (url.Length == 0) return false;
                // Fichier Word, Excel, PowerPoint de l'ordinateur : l'afficheur de Six, pas un téléchargement.
                if (EstFichier(url) && Bureautique.IsMatch(new Uri(url).LocalPath) && File.Exists(new Uri(url).LocalPath))
                {
                    await MontrerDocumentAsync(new Uri(url).LocalPath);
                    return true;
                }
                OuvrirDans(o, url);
                return true;
            }
            case "ouvrir-fichier":
                _ = ChoisirFichierAsync();
                return true;
            case "retour":
                if (o.Core?.CanGoBack == true) o.Core.GoBack();
                return true;
            case "avant":
                if (o.Core?.CanGoForward == true) o.Core.GoForward();
                return true;
            case "recharger":
                o.Core?.Reload();
                return true;
            case "onglet-choisir":
                ChoisirOnglet((int)Nombre(c, "id"));
                return true;
            case "onglet-fermer":
                FermerOnglet((int)Nombre(c, "id"));
                return true;
            case "rechercher":
                await o.Pret;
                await RechercherAsync(
                    Texte(c, "texte") ?? "",
                    c.TryGetProperty("suite", out var s) && s.ValueKind == JsonValueKind.True,
                    c.TryGetProperty("precedent", out var p) && p.ValueKind == JsonValueKind.True);
                return true;
            case "arreter-recherche":
                ArreterRecherche();
                return true;
            case "selectionner":
                await o.Pret;
                return await SelectionnerAsync(o);
            case "selection-fin":
                if (o.Core is null) return false;
                try
                {
                    await o.Core.ExecuteScriptAsync(ScriptFinSelection);
                    return true;
                }
                catch
                {
                    return false;
                }
            case "zoom":
                var sens = Nombre(c, "sens");
                Zoomer(sens == 0 ? 0 : Math.Sign(sens));
                return true;
            case "menu":
                OuvrirMenu(Nombre(c, "x"), Nombre(c, "y"));
                return true;
            case "etat":
                EnvoyerEtat();
                EnvoyerOnglets();
                return true;
            case "agent":
                try
                {
                    return new { ok = true, resultat = await AgirAsync(c) };
                }
                catch (Exception e)
                {
                    return new { ok = false, erreur = e.Message };
                }
            default:
                return false;
        }
    }
}
