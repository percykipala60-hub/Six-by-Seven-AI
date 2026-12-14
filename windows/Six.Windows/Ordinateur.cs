using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Six.Windows;

/// <summary>
/// Contrôle de l'ordinateur par Six, portage de apps/bureau/ordinateur.cjs (mêmes protections, mêmes messages pour
/// l'agent). Le travail bas niveau est fait par ordinateur-windows.ps1 (AideOrdinateur) ; ici, AVANT chaque commande :
/// - accord pour l'ordinateur (une fois par lancement, ou « toujours »), puis par application en mode Manuel ;
/// - applications toujours interdites : sécurité et connexion de Windows, terminaux, gestionnaires de mots de passe,
///   et Six lui-même ;
/// - jamais de mot de passe, jamais de clic engageant (acheter, payer, supprimer, envoyer, publier…) ;
/// - arrêt d'urgence (Ctrl+Alt+Échap, « Arrêter » sur la pastille ou la commande « arreter ») : tout est retiré, même
///   ce qui était autorisé pour toujours, jusqu'au prochain accord.
/// Différences voulues avec l'app Electron : les commandes du terminal demandent aussi l'accord pour l'ordinateur, et
/// après un arrêt d'urgence l'accord est redemandé même en mode « Sans restrictions ».
/// </summary>
public sealed partial class Ordinateur : IDisposable
{
    public static readonly HashSet<string> Interdites = new(StringComparer.OrdinalIgnoreCase)
    {
        "consent", "credentialuibroker", "logonui", "lockapp", "securityhealthsystray", "sechealthui",
        "windowsdefender", "msmpeng", "mmc", "regedit", "taskmgr", "cmd", "powershell", "pwsh",
        "windowsterminal", "wt", "1password", "bitwarden", "keepass", "keepassxc", "protonpass", "dashlane",
        "lastpass", "enpass", "nordpass", "roboform",
    };

    [GeneratedRegex(@"acheter|payer|paiement|commander|supprimer|effacer d[ée]finitivement|envoyer|publier|confirmer|valider le paiement|s['’]abonner|transf[ée]rer|virement|install(er|ation)|d[ée]sinstaller|formater", RegexOptions.IgnoreCase)]
    public static partial Regex Engageant();

    [GeneratedRegex(@"^(ctrl\+alt\+(suppr|del)|alt\+f4\+?|win)", RegexOptions.IgnoreCase)]
    private static partial Regex RaccourcisInterdits();

    private static readonly HashSet<string> Actions =
    [
        "fenetres", "observer", "capture", "cliquer", "remplir", "taper", "raccourci", "focaliser", "ouvrir",
        "applications", "fermer", "arreter", "etat", "attendre",
        // SDK six-pilote seulement (pas le module PowerShell de secours) :
        "lire", "chercher", "attendre_element", "defiler", "double_clic", "clic_droit", "glisser", "choisir",
    ];
    // Ce qui agit sur l'application (refusé en mode Plan). Défiler, lire, chercher et attendre ne font que regarder.
    private static readonly HashSet<string> Gestes =
        ["cliquer", "remplir", "taper", "raccourci", "ouvrir", "fermer", "double_clic", "clic_droit", "glisser", "choisir"];

    private readonly AideOrdinateur _aide = new();
    private readonly string _stockage;
    private readonly Func<Demande, Task<string>> _demander;
    /// <summary>Pièces SolidWorks construites par code (Cao.cs), accords gardés à part.</summary>
    private readonly Cao _cao;
    private bool _accordGlobal;
    private bool _arrete;
    private readonly HashSet<string> _autorisees = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _refusees = new(StringComparer.OrdinalIgnoreCase);
    private bool _globalPermanent;
    private readonly HashSet<string> _appsPermanentes = new(StringComparer.OrdinalIgnoreCase);
    private string _conduite = "auto";
    private string? _derniere; // application de la dernière observation (les repères lui appartiennent)
    private string? _fenetreActive; // fenêtre où Six travaille
    private (string Cle, DateTime Quand)? _derniereFrappe;
    private readonly HashSet<string> _ouvertesParSix = [];
    private (DateTime Quand, List<(string Nom, string Id)> Liste)? _applications;
    private int _actionsEnCours;
    private DateTime _derniereAction = DateTime.MinValue;
    private Timer? _focus;
    private int _verifieFocus;
    private string? _appDeTravail;
    private string? _fenetreDeLApp;

    /// <summary>Une action sur l'ordinateur commence (pour la pastille « Six utilise votre ordinateur »).</summary>
    public event Action<string>? Activite;

    public Ordinateur(string stockage, Func<Demande, Task<string>> demander)
    {
        _stockage = stockage;
        _demander = demander;
        _cao = new Cao(Path.ChangeExtension(stockage, null) + "-cao.json", demander);
        try
        {
            var d = JsonNode.Parse(File.ReadAllText(stockage));
            _globalPermanent = d?["global"]?.GetValue<bool>() == true;
            if (d?["apps"] is JsonArray apps)
                foreach (var a in apps)
                    if (a is JsonValue v && v.TryGetValue<string>(out var s)) _appsPermanentes.Add(s);
        }
        catch (Exception e) when (e is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException)
        {
            // pas encore d'autorisation permanente
        }
    }

    public bool Actif => _accordGlobal && !_arrete;

    private void GarderPermanentes()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_stockage)!);
            File.WriteAllText(_stockage, new JsonObject
            {
                ["global"] = _globalPermanent,
                ["apps"] = new JsonArray(_appsPermanentes.Select(a => (JsonNode)a).ToArray()),
            }.ToJsonString());
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // stockage impossible : valables jusqu'à la fermeture
        }
    }

    /// <summary>Rappel à l'ordre : tout est retiré, même ce qui était autorisé pour toujours.</summary>
    public void RappelALOrdre()
    {
        AnnulerPilotage();
        _globalPermanent = false;
        _appsPermanentes.Clear();
        GarderPermanentes();
    }

    public void AnnulerPilotage()
    {
        _arrete = true;
        _accordGlobal = false;
        _autorisees.Clear();
        _aide.Dispose();
        _cao.Oublier();
        ModeFocus(false);
    }

    public JsonObject Autorisations() => new()
    {
        ["global"] = _globalPermanent,
        ["apps"] = new JsonArray(_appsPermanentes.Select(a => (JsonNode)a).ToArray()),
    };

    public JsonObject RetirerAutorisations()
    {
        _globalPermanent = false;
        _appsPermanentes.Clear();
        GarderPermanentes();
        return Autorisations();
    }

    // ---------- Accords ----------

    private async Task ExigerAccordGlobalAsync()
    {
        if (_accordGlobal && !_arrete) return;
        // « Sans restrictions » choisi par la personne : c'est son accord (interdits inchangés). Après un arrêt
        // d'urgence, la question revient quand même : l'arrêt n'est jamais levé sans la personne.
        if (!_arrete && (_globalPermanent || _conduite == "sans-restrictions"))
        {
            _accordGlobal = true;
            return;
        }
        var r = await _demander(new Demande(
            "Autoriser Six à contrôler cet ordinateur ?",
            "Six pourra lire les fenêtres que vous autorisez, cliquer et taper pour vous. "
            + "Il ne tape jamais de mot de passe, ne fait ni achat, ni paiement, ni envoi à votre place. "
            + "Ctrl+Alt+Échap l'arrête à tout moment.",
            "Cet ordinateur", "Souris, clavier, fenêtres autorisées", "Contrôle complet"));
        if (r == "non") throw new InvalidOperationException("Contrôle de l'ordinateur refusé par la personne.");
        _accordGlobal = true;
        _arrete = false;
        if (r == "toujours")
        {
            _globalPermanent = true;
            GarderPermanentes();
        }
    }

    private static bool EstSixLuiMeme(string? chemin) =>
        !string.IsNullOrEmpty(chemin) && Environment.ProcessPath is { } moi
        && string.Equals(Path.GetFullPath(chemin), Path.GetFullPath(moi), StringComparison.OrdinalIgnoreCase);

    private async Task ExigerApplicationAsync(string? appNom, string? chemin)
    {
        var nom = (appNom ?? "").ToLowerInvariant();
        if (nom.Length == 0) throw new InvalidOperationException("Application inconnue : observe une fenêtre d'abord.");
        if (EstSixLuiMeme(chemin))
            throw new InvalidOperationException(
                "La fenêtre au premier plan est Six lui-même. Ouvre d'abord l'application voulue avec l'action « ouvrir » "
                + "(par exemple app « Word » ou « Bloc-notes »), ou « fenetres » puis « focaliser », puis observe-la.");
        if (Interdites.Contains(nom))
            throw new InvalidOperationException($"« {appNom} » ne peut pas être contrôlée par Six (sécurité de Windows).");
        if (_autorisees.Contains(nom) || _appsPermanentes.Contains(nom)) return;
        // Application par application : seulement en « Manuel ». Ailleurs, l'accord donné pour l'ordinateur suffit.
        if (_conduite != "manuel" && !_refusees.Contains(nom))
        {
            _autorisees.Add(nom);
            return;
        }
        if (_refusees.Contains(nom)) throw new InvalidOperationException($"La personne a refusé que Six utilise « {appNom} ».");
        var r = await _demander(new Demande(
            $"Autoriser Six à utiliser « {appNom} » ?",
            "Six pourra lire cette fenêtre, cliquer et taper dedans. Vous pouvez l'arrêter à tout moment avec Ctrl+Alt+Échap.",
            appNom!, string.IsNullOrEmpty(chemin) ? null : chemin, "Contrôle complet"));
        if (r == "non")
        {
            _refusees.Add(nom);
            throw new InvalidOperationException($"La personne a refusé que Six utilise « {appNom} ».");
        }
        _autorisees.Add(nom);
        if (r == "toujours")
        {
            _appsPermanentes.Add(nom);
            GarderPermanentes();
        }
    }

    // ---------- Fenêtres ----------

    private Task<JsonNode?> Envoyer(string action, int delai = AideOrdinateur.DelaiMs, params (string, JsonNode?)[] champs)
    {
        if (_arrete) throw new InvalidOperationException("Pilotage interrompu.");
        var c = new JsonObject { ["action"] = action };
        foreach (var (k, v) in champs) c[k] = v;
        return _aide.EnvoyerAsync(c, delai);
    }

    private static JsonNode? Fenetre(string? f) => f is null ? null : long.TryParse(f, out var n) ? n : f;
    private static string S(JsonNode? n) => n switch
    {
        null => "",
        JsonValue v when v.TryGetValue<string>(out var s) => s,
        _ => n.ToJsonString().Trim('"'),
    };

    /// <summary>Fenêtre visée (ou celle au premier plan) : { fenetre, app, chemin, titre }.</summary>
    private async Task<JsonObject> AppDeAsync(string? fenetre)
    {
        if (fenetre != null)
        {
            var liste = (await Envoyer("fenetres"))?["fenetres"] as JsonArray ?? [];
            return liste.OfType<JsonObject>().FirstOrDefault(x => S(x["fenetre"]) == fenetre)?.DeepClone() as JsonObject
                ?? throw new InvalidOperationException("Fenêtre introuvable : liste de nouveau les fenêtres.");
        }
        return await Envoyer("premier_plan") as JsonObject
            ?? throw new InvalidOperationException("Aucune fenêtre au premier plan.");
    }

    private async Task<List<(string Nom, string Id)>> ApplicationsAsync()
    {
        if (_applications is not { } cache || DateTime.Now - cache.Quand > TimeSpan.FromMinutes(5))
        {
            var liste = ((await Envoyer("applications"))?["applications"] as JsonArray ?? [])
                .OfType<JsonObject>()
                .Select(a => (S(a["nom"]), S(a["id"])))
                .Where(a => a.Item1.Length > 0)
                .ToList();
            _applications = cache = (DateTime.Now, liste);
        }
        return cache.Liste;
    }

    private async Task<JsonObject> FenetreDeTravailAsync()
    {
        if (_fenetreActive is null)
            throw new InvalidOperationException("Aucune fenêtre de travail : ouvre ou observe d'abord l'application.");
        JsonObject f;
        try
        {
            f = await AppDeAsync(_fenetreActive);
        }
        catch (InvalidOperationException)
        {
            _fenetreActive = null;
            throw new InvalidOperationException("La fenêtre de travail a été fermée : rouvre l'application.");
        }
        await ExigerApplicationAsync(S(f["app"]), S(f["chemin"]));
        return f;
    }

    /// <summary>Le repère vient de la dernière observation de la fenêtre de travail, et n'est pas un mot de passe.</summary>
    private async Task<JsonObject> ExigerObservationAsync(JsonObject f, string element)
    {
        if (_derniere is null || _derniere != S(f["app"]).ToLowerInvariant())
            throw new InvalidOperationException("Observe d'abord la fenêtre de travail (les repères viennent de la dernière observation).");
        var cible = await Envoyer("cible", AideOrdinateur.DelaiMs, ("element", element)) as JsonObject ?? new JsonObject();
        if (cible["motDePasse"] is JsonValue mv && mv.TryGetValue<bool>(out var mdp) && mdp)
            throw new InvalidOperationException("Champ de mot de passe : laisse la personne le remplir.");
        return cible;
    }

    private async Task DevantAsync()
    {
        if (_fenetreActive is null) return;
        try { await Envoyer("focaliser", AideOrdinateur.DelaiMs, ("fenetre", Fenetre(_fenetreActive))); }
        catch (InvalidOperationException) { /* fenêtre fermée */ }
    }

    /// <summary>
    /// Mode focus « élastique » (comme l'app Electron) : tant que Six pilote, si une autre application passe devant la
    /// fenêtre où il travaille, celle-ci revient au premier plan. Six lui-même et l'application de travail (ses boîtes
    /// de dialogue) peuvent passer devant. Jamais pendant une action de Six ni juste après, ni après « Arrêter ».
    /// </summary>
    public void ModeFocus(bool actif)
    {
        _focus?.Dispose();
        _focus = null;
        if (!actif) return;
        _focus = new Timer(_ => _ = VerifierFocusAsync(), null, 900, 900);
    }

    private async Task VerifierFocusAsync()
    {
        if (_fenetreActive is not { } active || _arrete || !_accordGlobal) return;
        if (_actionsEnCours > 0 || DateTime.Now - _derniereAction < TimeSpan.FromMilliseconds(2500)) return;
        if (Interlocked.Exchange(ref _verifieFocus, 1) == 1) return;
        try
        {
            var devant = await Envoyer("premier_plan", 3000) as JsonObject;
            if (devant is null || S(devant["fenetre"]) == active || EstSixLuiMeme(S(devant["chemin"]))) return;
            if (_fenetreDeLApp != active)
            {
                var f = await AppDeAsync(active);
                _appDeTravail = S(f["app"]).ToLowerInvariant();
                _fenetreDeLApp = active;
            }
            if (_appDeTravail is not null && S(devant["app"]).Equals(_appDeTravail, StringComparison.OrdinalIgnoreCase)) return;
            if (_actionsEnCours > 0 || _arrete) return;
            await Envoyer("focaliser", 3000, ("fenetre", Fenetre(active)));
        }
        catch (InvalidOperationException)
        {
            // fenêtre fermée ou module occupé : on réessaie au prochain tour
        }
        finally
        {
            Interlocked.Exchange(ref _verifieFocus, 0);
        }
    }

    // ---------- Commandes de l'agent ----------

    /// <summary>Commande venue de l'agent de Six (par la page). Renvoie le résultat, ou lève une erreur lisible.</summary>
    public async Task<JsonNode?> PiloterAsync(JsonElement args)
    {
        if (args.ValueKind != JsonValueKind.Object || JsonNode.Parse(args.GetRawText()) is not JsonObject c)
            throw new InvalidOperationException("Action inconnue.");
        Interlocked.Increment(ref _actionsEnCours);
        try
        {
            return await PiloterSansCompterAsync(c);
        }
        finally
        {
            Interlocked.Decrement(ref _actionsEnCours);
            _derniereAction = DateTime.Now;
        }
    }

    private async Task<JsonNode?> PiloterSansCompterAsync(JsonObject c)
    {
        var action = S(c["action"]);
        _conduite = c["conduite"] is JsonValue cv && cv.TryGetValue<string>(out var conduite) ? conduite : "auto";
        if (action == "commande")
        {
            if (_conduite != "plan")
            {
                await ExigerAccordGlobalAsync();
                Activite?.Invoke("Commande dans le terminal");
            }
            return await Commandes.ExecuterAsync(c, _conduite, _demander);
        }
        if (action == "cao")
        {
            if (_arrete)
                throw new InvalidOperationException("Six a été arrêté : la personne doit d’abord lui redonner son accord.");
            Activite?.Invoke("Pièce dans SolidWorks");
            return await _cao.ConstruireAsync(c);
        }
        if (!Actions.Contains(action)) throw new InvalidOperationException("Action inconnue.");
        if (action == "etat")
            return new JsonObject
            {
                ["actif"] = Actif,
                ["applications"] = new JsonArray(_autorisees.Select(a => (JsonNode)a).ToArray()),
            };
        if (action == "arreter")
        {
            RappelALOrdre();
            return new JsonObject { ["fait"] = "arrêté" };
        }
        // Mode Plan : Six regarde, mais ne clique ni ne tape (il présente son plan d'abord).
        if (_conduite == "plan" && Gestes.Contains(action))
            throw new InvalidOperationException(
                "Mode Plan : Six regarde mais n'agit pas. Présente ton plan ; la personne changera de mode pour l'exécuter.");
        await ExigerAccordGlobalAsync();
        Activite?.Invoke(action);
        switch (action)
        {
            case "applications":
                return new JsonObject
                {
                    ["applications"] = new JsonArray((await ApplicationsAsync())
                        .Select(a => a.Nom).Order(StringComparer.Ordinal).Take(400).Select(n => (JsonNode)n).ToArray()),
                };
            case "fermer":
            {
                var cible = c["fenetre"] is { } fe ? S(fe) : _fenetreActive ?? "";
                if (!_ouvertesParSix.Contains(cible))
                    throw new InvalidOperationException(
                        "Six ne ferme que les fenêtres qu'il a lui-même ouvertes : demande à la personne.");
                await Envoyer("fermer", AideOrdinateur.DelaiMs, ("fenetre", Fenetre(cible)));
                _ouvertesParSix.Remove(cible);
                if (_fenetreActive == cible) _fenetreActive = null;
                return new JsonObject { ["fait"] = "fermeture demandée (l'application peut proposer d'enregistrer)" };
            }
            case "attendre":
            {
                var secondes = Math.Clamp(c["secondes"] is JsonValue sv && sv.TryGetValue<double>(out var s) ? (int)s : 5, 1, 30);
                await Task.Delay(secondes * 1000);
                var r = await PiloterSansCompterAsync(new JsonObject { ["action"] = "fenetres", ["conduite"] = _conduite });
                if (r is JsonObject o) o["attendu"] = secondes;
                return r;
            }
            case "fenetres":
            {
                var liste = (await Envoyer("fenetres"))?["fenetres"] as JsonArray ?? [];
                // Titres seulement pour les applications déjà autorisées : les autres ne montrent que leur nom.
                return new JsonObject
                {
                    ["fenetres"] = new JsonArray(liste.OfType<JsonObject>()
                        .Where(f => !EstSixLuiMeme(S(f["chemin"])))
                        .Select(f => (JsonNode)new JsonObject
                        {
                            ["fenetre"] = f["fenetre"]?.DeepClone(),
                            ["app"] = S(f["app"]),
                            ["titre"] = _autorisees.Contains(S(f["app"])) ? S(f["titre"]) : "",
                        }).ToArray()),
                };
            }
            case "focaliser":
            {
                var f = await AppDeAsync(c["fenetre"] is { } fe ? S(fe) : null);
                await ExigerApplicationAsync(S(f["app"]), S(f["chemin"]));
                await Envoyer("focaliser", AideOrdinateur.DelaiMs, ("fenetre", f["fenetre"]?.DeepClone()));
                _fenetreActive = S(f["fenetre"]);
                return new JsonObject { ["fait"] = "fenêtre au premier plan", ["app"] = S(f["app"]), ["titre"] = S(f["titre"]) };
            }
            case "observer":
            {
                if (c["fenetre"] is null) await DevantAsync();
                var f = await AppDeAsync(c["fenetre"] is { } fe ? S(fe) : _fenetreActive);
                await ExigerApplicationAsync(S(f["app"]), S(f["chemin"]));
                _fenetreActive = S(f["fenetre"]);
                await DevantAsync();
                // Observer une zone (repère de la dernière observation) : seulement dans la fenêtre déjà observée.
                if (c["element"] is not null && (_derniere is null || _derniere != S(f["app"]).ToLowerInvariant()))
                    throw new InvalidOperationException("Observe d'abord toute la fenêtre avant d'en observer une zone.");
                var r = await Envoyer("observer", AideOrdinateur.DelaiMs, ("fenetre", f["fenetre"]?.DeepClone()),
                    ("element", c["element"] is { } z ? S(z) : null)) as JsonObject ?? new JsonObject();
                _derniere = S(r["app"]).ToLowerInvariant();
                // Les valeurs des champs de mot de passe ne sont jamais lues ; on les signale seulement.
                if (r["elements"] is JsonArray elements)
                    foreach (var e in elements.OfType<JsonObject>())
                        if (e["motDePasse"] is JsonValue mv && mv.TryGetValue<bool>(out var mdp) && mdp) e["valeur"] = "";
                return r;
            }
            case "capture":
            {
                var f = await AppDeAsync(null);
                await ExigerApplicationAsync(S(f["app"]), S(f["chemin"]));
                var r = await Envoyer("capture", 20_000) as JsonObject ?? new JsonObject();
                r["app"] = S(f["app"]);
                return r;
            }
            // Les actions visent la FENÊTRE DE TRAVAIL (ouverte ou observée par Six), pas la fenêtre active ; le module
            // ne tape jamais au clavier si la fenêtre active n'est pas exactement la fenêtre de travail.
            case "cliquer":
            case "remplir":
            {
                var f = await FenetreDeTravailAsync();
                if (_derniere is null || _derniere != S(f["app"]).ToLowerInvariant())
                    throw new InvalidOperationException(
                        "Observe d'abord la fenêtre de travail (les repères viennent de la dernière observation).");
                var element = S(c["element"]);
                var cible = await Envoyer("cible", AideOrdinateur.DelaiMs, ("element", element)) as JsonObject ?? new JsonObject();
                if (cible["motDePasse"] is JsonValue mv && mv.TryGetValue<bool>(out var mdp) && mdp)
                    throw new InvalidOperationException("Champ de mot de passe : laisse la personne le remplir.");
                if (action == "cliquer" && Engageant().IsMatch(S(cible["nom"])))
                    throw new InvalidOperationException(
                        $"Action engageante (« {S(cible["nom"])} ») : laisse la personne cliquer elle-même.");
                if (action == "cliquer")
                    return await Envoyer("cliquer", AideOrdinateur.DelaiMs,
                        ("element", element), ("fenetre", f["fenetre"]?.DeepClone()));
                var texte = S(c["texte"]);
                return await Envoyer("remplir", AideOrdinateur.DelaiMs,
                    ("element", element), ("texte", texte.Length > 2000 ? texte[..2000] : texte),
                    ("fenetre", f["fenetre"]?.DeepClone()));
            }
            case "lire":
            case "chercher":
            case "attendre_element":
            case "defiler":
            {
                var f = await FenetreDeTravailAsync();
                var element = c["element"] is { } el ? S(el) : null;
                if (element is not null) await ExigerObservationAsync(f, element);
                var secondes = Math.Clamp(c["secondes"] is JsonValue sv && sv.TryGetValue<double>(out var sec) ? sec : 10, 1, 30);
                var r = await Envoyer(action, AideOrdinateur.DelaiMs + (action == "attendre_element" ? (int)(secondes * 1000) : 0),
                    ("fenetre", f["fenetre"]?.DeepClone()), ("element", element), ("texte", c["texte"]?.DeepClone()),
                    ("type", c["type"]?.DeepClone()), ("secondes", secondes), ("disparition", c["disparition"]?.DeepClone()),
                    ("sens", c["sens"]?.DeepClone()), ("quantite", c["quantite"]?.DeepClone())) as JsonObject ?? new JsonObject();
                // Les repères trouvés par « chercher » ou « attendre_element » servent ensuite à cliquer ou remplir.
                if (action is "chercher" or "attendre_element") _derniere = S(f["app"]).ToLowerInvariant();
                if (r["elements"] is JsonArray trouves)
                    foreach (var e in trouves.OfType<JsonObject>())
                        if (e["motDePasse"] is JsonValue mv && mv.TryGetValue<bool>(out var mdp) && mdp) e["valeur"] = "";
                return r;
            }
            case "double_clic":
            case "clic_droit":
            case "glisser":
            case "choisir":
            {
                var f = await FenetreDeTravailAsync();
                var element = S(c["element"]);
                var cible = await ExigerObservationAsync(f, element);
                if (action != "clic_droit" && Engageant().IsMatch(S(cible["nom"])))
                    throw new InvalidOperationException($"Action engageante (« {S(cible["nom"])} ») : laisse la personne le faire elle-même.");
                if (action == "glisser")
                {
                    var vers = await ExigerObservationAsync(f, S(c["vers"]));
                    if (Engageant().IsMatch(S(vers["nom"])))
                        throw new InvalidOperationException($"Action engageante (« {S(vers["nom"])} ») : laisse la personne le faire elle-même.");
                }
                if (action == "choisir" && Engageant().IsMatch(S(c["option"])))
                    throw new InvalidOperationException($"Choix engageant (« {S(c["option"])} ») : laisse la personne le faire elle-même.");
                return await Envoyer(action, AideOrdinateur.DelaiMs, ("element", element), ("fenetre", f["fenetre"]?.DeepClone()),
                    ("vers", c["vers"]?.DeepClone()), ("option", c["option"]?.DeepClone()));
            }
            case "taper":
            {
                var f = await FenetreDeTravailAsync();
                var texte = S(c["texte"]);
                if (texte.Length > 8000) texte = texte[..8000];
                // Le même texte retapé juste après dans la même fenêtre : presque toujours une répétition.
                var cle = $"{S(f["fenetre"])}:{texte}";
                if (texte.Length > 20 && _derniereFrappe is { } d && d.Cle == cle && DateTime.Now - d.Quand < TimeSpan.FromMinutes(5))
                    throw new InvalidOperationException(
                        "Ce texte vient déjà d'être tapé dans cette fenêtre. Observe la fenêtre pour vérifier au lieu de le retaper.");
                var r = await Envoyer("taper", Math.Min(180_000, AideOrdinateur.DelaiMs + texte.Length * 60),
                    ("texte", texte), ("fenetre", f["fenetre"]?.DeepClone())) as JsonObject ?? new JsonObject();
                _derniereFrappe = (cle, DateTime.Now);
                r["caracteres"] = texte.Length;
                return r;
            }
            case "raccourci":
            {
                var touches = S(c["touches"]).Trim();
                if (touches.Length == 0 || RaccourcisInterdits().IsMatch(touches))
                    throw new InvalidOperationException("Raccourci refusé.");
                var f = await FenetreDeTravailAsync();
                return await Envoyer("raccourci", AideOrdinateur.DelaiMs, ("touches", touches), ("fenetre", f["fenetre"]?.DeepClone()));
            }
            case "ouvrir":
            {
                var choix = TrouverApplication(await ApplicationsAsync(), S(c["app"]));
                await ExigerApplicationAsync(choix.Nom, "");
                Activite?.Invoke($"Ouvre {choix.Nom}");
                var r = await Envoyer("ouvrir", 30_000, ("appid", choix.Id)) as JsonObject ?? new JsonObject();
                // Une fenêtre de Six lui-même (pastille, demande d'accord) n'est jamais la fenêtre de travail.
                if (r["fenetre"] is { } fen && !EstSixLuiMeme(S(r["chemin"])))
                {
                    _fenetreActive = S(fen);
                    _ouvertesParSix.Add(_fenetreActive);
                    var app = S(r["app"]);
                    if (app.Length > 0 && !Interdites.Contains(app) && !EstSixLuiMeme(S(r["chemin"]))) _autorisees.Add(app.ToLowerInvariant());
                }
                // L'agent vérifie que c'est bien l'application demandée.
                return new JsonObject
                {
                    ["fait"] = r["fait"]?.DeepClone(),
                    ["demande"] = S(c["app"]),
                    ["ouverte"] = choix.Nom,
                    ["fenetre"] = r["fenetre"]?.DeepClone(),
                    ["titre"] = r["titre"]?.DeepClone(),
                };
            }
            default:
                throw new InvalidOperationException("Action inconnue.");
        }
    }

    // ---------- Trouver une application dans le menu Démarrer (comme trouverApplication de ordinateur.cjs) ----------

    private static readonly Dictionary<string, string> Alias = new()
    {
        ["bloc note"] = "bloc notes", ["blocnote"] = "bloc notes", ["blocnotes"] = "bloc notes", ["notepad"] = "bloc notes",
        ["calculator"] = "calculatrice", ["calc"] = "calculatrice", ["explorer"] = "explorateur de fichiers",
        ["explorateur"] = "explorateur de fichiers", ["file explorer"] = "explorateur de fichiers",
        ["settings"] = "parametres", ["reglages"] = "parametres",
        ["parametres windows"] = "parametres", ["parametres de windows"] = "parametres",
        ["microsoft word"] = "word", ["ms word"] = "word",
        ["winword"] = "word", ["word 365"] = "word", ["microsoft excel"] = "excel",
        ["microsoft powerpoint"] = "powerpoint", ["power point"] = "powerpoint", ["ppt"] = "powerpoint",
        ["chrome"] = "google chrome", ["edge"] = "microsoft edge", ["paint 3d"] = "paint",
        ["solide"] = "solidworks", ["solides"] = "solidworks", ["solid"] = "solidworks",
        ["solide works"] = "solidworks", ["solid works"] = "solidworks", ["solidwork"] = "solidworks",
        ["sw"] = "solidworks", ["exel"] = "excel", ["excell"] = "excel", ["calculette"] = "calculatrice",
        ["calculatrice windows"] = "calculatrice", ["bloc"] = "bloc notes", ["mes fichiers"] = "explorateur de fichiers",
        ["fichiers"] = "explorateur de fichiers", ["explo"] = "explorateur de fichiers", ["power pointe"] = "powerpoint",
    };

    public static string SansAccents(string t)
    {
        var d = t.Normalize(NormalizationForm.FormD);
        var b = new StringBuilder(d.Length);
        foreach (var ch in d)
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark) b.Append(ch);
        var s = b.ToString().ToLowerInvariant();
        s = Regex.Replace(s, "[-_]+", " ");
        return Regex.Replace(s, @"\s+", " ").Trim();
    }

    private static string SansArticle(string t) =>
        Regex.Replace(t, @"^(?:(?:va |vas )?(?:sur|dans) )?(?:le |la |les |l'|l’|un |une |mon |ma )?", "").Trim();

    private static int Distance(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];
        for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (var j = 0; j <= b.Length; j++) d[0, j] = j;
        for (var i = 1; i <= a.Length; i++)
            for (var j = 1; j <= b.Length; j++)
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
        return d[a.Length, b.Length];
    }

    /// <summary>
    /// Choisit l'application demandée : nom exact, puis début du nom, puis mot entier. Plusieurs candidates au même
    /// rang, ou aucune : erreur avec les noms possibles (Six ne devine jamais).
    /// </summary>
    public static (string Nom, string Id) TrouverApplication(IReadOnlyList<(string Nom, string Id)> liste, string demandeBrute)
    {
        var d1 = SansAccents(demandeBrute ?? "");
        var d0 = Alias.ContainsKey(d1) ? d1 : SansArticle(d1);
        var d = Alias.TryGetValue(d0, out var alias) ? alias : d0;
        if (d.Length == 0) throw new InvalidOperationException("Nom d'application manquant.");
        var e = Regex.Escape(d);
        var motEntier = new Regex($"(^| ){e}( |$)");
        var debutDeMot = new Regex($"(^| ){e}");
        double Rang(string nom)
        {
            var n = SansAccents(nom);
            if (n == d || (d == "parametres" && n == "settings")) return 4;
            if (n.StartsWith(d + " ", StringComparison.Ordinal)) return 3;
            if (n.StartsWith(d, StringComparison.Ordinal) && d.Length >= 4) return 2;
            if (motEntier.IsMatch(n)) return 1;
            return debutDeMot.IsMatch(n) && d.Length >= 4 ? 0.5 : 0;
        }
        var notes = liste.Select(a => (a, r: Rang(a.Nom))).Where(x => x.r > 0).ToList();
        var meilleur = notes.Count > 0 ? notes.Max(x => x.r) : 0;
        var choix = notes.Where(x => x.r == meilleur).ToList();
        if (choix.Count == 1) return choix[0].a;
        if (meilleur >= 2)
        {
            var principales = choix.Where(x => Regex.IsMatch(SansAccents(x.a.Nom)[d.Length..], @"^s?( (19|20)\d\d)?$")).ToList();
            if (principales.Count == 1) return principales[0].a;
        }
        if (choix.Count == 0 && d.Length >= 4 && !d.Contains(' '))
        {
            var seuil = d.Length >= 7 ? 2 : 1;
            var proches = liste.Where(a => SansAccents(a.Nom).Split(' ').Any(m => m.Length >= 4 && Distance(m, d) <= seuil)).ToList();
            if (proches.Count == 1) return proches[0];
        }
        if (choix.Count == 0)
        {
            var debut = d.Split(' ')[0];
            var proches = liste.Where(a => SansAccents(a.Nom).Contains(debut, StringComparison.Ordinal)).Take(8).ToList();
            throw new InvalidOperationException(
                $"Application « {demandeBrute} » introuvable."
                + (proches.Count > 0
                    ? $" Noms proches : {string.Join(", ", proches.Select(a => a.Nom))}."
                    : " Utilise « applications » pour voir la liste."));
        }
        throw new InvalidOperationException(
            $"Plusieurs applications correspondent à « {demandeBrute} » : {string.Join(", ", choix.Select(x => x.a.Nom))}. Précise laquelle.");
    }

    public void Dispose()
    {
        ModeFocus(false);
        _aide.Dispose();
    }
}
