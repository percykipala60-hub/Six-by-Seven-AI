using System.Runtime.InteropServices;
using System.Runtime.InteropServices.Marshalling;
using System.Text.Json.Nodes;
using Windows.Win32;
using Windows.Win32.Foundation;
using Windows.Win32.System.Com;
using Windows.Win32.UI.Accessibility;
using Windows.Win32.UI.Input.KeyboardAndMouse;

namespace Six.Pilote;

/// <summary>Erreur expliquée à l'agent (en français, sans détail technique).</summary>
public sealed class PiloteException(string message) : Exception(message);

/// <summary>
/// Pilotage de l'ordinateur par Six (Windows) : mêmes commandes, mêmes réponses et mêmes messages que
/// app/apps/bureau/ordinateur-windows.ps1, qu'il remplace.
///
/// Commandes : fenetres | observer {fenetre?, element?} | cible {element} | cliquer {element} | remplir {element, texte}
///             | taper {texte} | raccourci {touches} | focaliser {fenetre} | premier_plan | capture
///             | ouvrir {appid} | applications | fermer {fenetre}
/// Ajoutées par Six.Pilote (pas dans le module PowerShell) :
///             lire {element?} | chercher {texte, type?} | attendre_element {texte, secondes?, disparition?}
///             | defiler {element?, sens, quantite?} | double_clic {element} | clic_droit {element}
///             | glisser {element, vers} | choisir {element, option}
///
/// N'applique AUCUNE protection (accords, applications interdites, clics engageants) : l'appelant vérifie tout AVANT
/// d'envoyer une commande. Une seule règle est gardée ici, parce qu'elle tient au clavier lui-même : jamais de
/// frappe ni de clic de souris si la fenêtre de travail n'est pas exactement au premier plan.
///
/// À utiliser depuis un seul fil d'exécution, en appartement COM multithread (MTA) : fil de fond, Task.Run…
/// </summary>
public sealed unsafe class Pilote
{
    public const int ElementsMax = 200;
    public const int ProfondeurMax = 14;

    private static readonly Guid ClsidUIAutomation = new("ff48dba4-60ef-4201-aa87-54103eef594e");
    private static readonly Guid IidUIAutomation = new("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee");

    private static readonly HashSet<string> TypesUtiles =
    [
        "Edit", "Button", "CheckBox", "ComboBox", "MenuItem", "ListItem", "TabItem", "Hyperlink", "Document",
        "RadioButton", "TreeItem",
    ];

    private readonly IUIAutomation _uia;
    private readonly string _cheminSix;
    private Dictionary<string, IUIAutomationElement> _reperes = [];
    private int _prochain;
    private IUIAutomationElement? _fenetre;

    /// <param name="cheminSix">Chemin de l'exécutable de Six : quand la personne regarde Six, le pilote peut passer
    /// l'application de travail devant (sinon il ne la dérange pas).</param>
    public Pilote(string? cheminSix = null)
    {
        _cheminSix = cheminSix ?? "";
        PInvoke.CoInitializeEx(COINIT.COINIT_MULTITHREADED); // déjà fait par l'appelant : sans effet
        var clsid = ClsidUIAutomation;
        var iid = IidUIAutomation;
        PInvoke.CoCreateInstance(&clsid, null, CLSCTX.CLSCTX_INPROC_SERVER, &iid, out var o).ThrowOnFailure();
        _uia = (IUIAutomation)o;
    }

    /// <summary>Exécute une commande (objet JSON avec « action ») et renvoie son résultat ; PiloteException sinon.</summary>
    public JsonObject Executer(JsonObject c)
    {
        var action = (string?)c["action"] ?? "";
        return action switch
        {
            "fenetres" => Fenetres(),
            "observer" => Observer(Long(c["fenetre"]), Chaine(c["element"])),
            "cible" => Cible(Chaine(c["element"])),
            "cliquer" => Cliquer(Chaine(c["element"]), Long(c["fenetre"])),
            "remplir" => Remplir(Chaine(c["element"]), Chaine(c["texte"]), Long(c["fenetre"])),
            "taper" => Taper(Chaine(c["texte"]), Long(c["fenetre"])),
            "raccourci" => Raccourci(Chaine(c["touches"]), Long(c["fenetre"])),
            "focaliser" => Focaliser(Long(c["fenetre"])),
            "premier_plan" => Decrire(_uia.ElementFromHandle(Natif.Hwnd(Natif.Devant()))),
            "capture" => new JsonObject { ["image"] = "data:image/jpeg;base64," + Convert.ToBase64String(Capture.EcranJpeg()) },
            "ouvrir" => Ouvrir(Chaine(c["appid"])),
            "applications" => ListerApplications(),
            "fermer" => Fermer(Long(c["fenetre"])),
            "lire" => Lire(Chaine(c["element"]), Long(c["fenetre"])),
            "chercher" => Chercher(Chaine(c["texte"]), Chaine(c["type"]), Long(c["fenetre"])),
            "attendre_element" => AttendreElement(Chaine(c["texte"]), Nombre(c["secondes"], 10), Booleen(c["disparition"]), Long(c["fenetre"])),
            "defiler" => Defiler(Chaine(c["element"]), Chaine(c["sens"]), (int)Nombre(c["quantite"], 1), Long(c["fenetre"])),
            "double_clic" => ClicSouris(Chaine(c["element"]), 2, false, Long(c["fenetre"])),
            "clic_droit" => ClicSouris(Chaine(c["element"]), 1, true, Long(c["fenetre"])),
            "glisser" => Glisser(Chaine(c["element"]), Chaine(c["vers"]), Long(c["fenetre"])),
            "choisir" => Choisir(Chaine(c["element"]), Chaine(c["option"]), Long(c["fenetre"])),
            _ => throw new PiloteException($"Action inconnue : {action}"),
        };
    }

    // ---------- Fenêtres ----------

    public JsonObject Fenetres()
    {
        var liste = new JsonArray();
        foreach (var f in ListeFenetres()) liste.Add((JsonNode)f);
        return new JsonObject { ["fenetres"] = liste };
    }

    private List<JsonObject> ListeFenetres()
    {
        var processus = new Dictionary<int, (string nom, string chemin)>();
        var liste = new List<JsonObject>();
        foreach (var (h, titreWindows, pid, reduite) in Natif.FenetresVisibles())
        {
            var titre = titreWindows;
            if (titre.Length == 0)
            {
                // Pas de titre pour Windows : le nom donné par l'accessibilité, comme le module PowerShell.
                try { titre = Texte(_uia.ElementFromHandle(Natif.Hwnd(h)).get_CurrentName()); }
                catch (COMException) { }
                if (titre.Length == 0) continue;
            }
            if (!processus.TryGetValue(pid, out var p)) processus[pid] = p = Natif.Processus(pid);
            var f = new JsonObject { ["fenetre"] = h, ["titre"] = titre, ["app"] = p.nom, ["chemin"] = p.chemin };
            // Réduite dans la barre des tâches : « focaliser » la rouvre.
            if (reduite) f["reduite"] = true;
            liste.Add(f);
        }
        return liste;
    }

    /// <summary>
    /// La même liste lue par UI Automation (enfants du bureau), comme le faisait le module PowerShell : environ
    /// 400 ms au lieu de quelques millisecondes. Gardée pour vérifier que les deux listes concordent (tests).
    /// </summary>
    internal List<JsonObject> ListeFenetresUia()
    {
        // Propriétés lues en un seul passage (cache) : sinon, un aller-retour vers chaque application par propriété.
        var cache = _uia.CreateCacheRequest();
        cache.AddProperty(UIA_PROPERTY_ID.UIA_NamePropertyId);
        cache.AddProperty(UIA_PROPERTY_ID.UIA_IsOffscreenPropertyId);
        cache.AddProperty(UIA_PROPERTY_ID.UIA_NativeWindowHandlePropertyId);
        cache.AddProperty(UIA_PROPERTY_ID.UIA_ProcessIdPropertyId);
        var liste = new List<JsonObject>();
        var toutes = _uia.GetRootElement().FindAllBuildCache(TreeScope.TreeScope_Children, _uia.CreateTrueCondition(), cache);
        var n = toutes.get_Length();
        var processus = new Dictionary<int, (string nom, string chemin)>();
        for (var i = 0; i < n; i++)
        {
            try
            {
                var f = toutes.GetElement(i);
                var titre = Texte(f.get_CachedName());
                var h = (long)(nint)f.get_CachedNativeWindowHandle().Value;
                if (titre.Length == 0 || f.get_CachedIsOffscreen() || h == 0) continue;
                var pid = f.get_CachedProcessId();
                if (!processus.TryGetValue(pid, out var p)) processus[pid] = p = Natif.Processus(pid);
                liste.Add(new JsonObject { ["fenetre"] = h, ["titre"] = titre, ["app"] = p.nom, ["chemin"] = p.chemin });
            }
            catch (COMException) { /* fenêtre fermée entre-temps */ }
        }
        return liste;
    }

    private static long Handle(IUIAutomationElement e) => (long)(nint)e.get_CurrentNativeWindowHandle().Value;

    private static JsonObject Decrire(IUIAutomationElement f)
    {
        var (nom, chemin) = Natif.Processus(f.get_CurrentProcessId());
        return new JsonObject
        {
            ["fenetre"] = Handle(f),
            ["titre"] = Texte(f.get_CurrentName()),
            ["app"] = nom,
            ["chemin"] = chemin,
        };
    }

    private IUIAutomationElement Cible(long h) =>
        _uia.ElementFromHandle(Natif.Hwnd(h != 0 ? h : Natif.Devant()));

    // ---------- Observer : les éléments utiles de la fenêtre, avec un repère court (e1, e2…) ----------

    // Chrome, Edge, les apps Electron (Teams, Spotify, VS Code…) et Firefox n'ouvrent leur accessibilité qu'au premier
    // lecteur qui la demande : la première lecture ne voit presque rien. On relit alors, le temps qu'elle s'ouvre.
    private static readonly HashSet<string> ClassesWeb = ["Chrome_WidgetWin_1", "Chrome_WidgetWin_0", "MozillaWindowClass"];

    /// <param name="element">Repère de la dernière observation : n'observe que cette zone (liste, panneau, menu…).</param>
    public JsonObject Observer(long handle, string element = "")
    {
        var f = Cible(handle);
        var zone = element.Length > 0 ? Repere(element) : null;
        var web = zone is null && ClassesWeb.Contains(Natif.Classe(Handle(f)));
        var elements = LireZone(f, zone);
        // Peu d'éléments : on relit (au plus 3 fois) tant que le nombre augmente ; sinon la page est simplement petite.
        for (var essai = 0; web && elements.Count < 25 && essai < 3; essai++)
        {
            var avant = elements.Count;
            Thread.Sleep(350);
            elements = LireZone(f, zone);
            if (essai > 0 && elements.Count <= avant) break;
        }
        var d = Decrire(f);
        d["elements"] = elements;
        d["tronque"] = elements.Count >= ElementsMax;
        if (zone is not null) d["zone"] = element;
        return d;
    }

    private JsonArray LireZone(IUIAutomationElement f, IUIAutomationElement? zone)
    {
        _fenetre = f;
        _reperes = [];
        _prochain = 0;
        var elements = new JsonArray();
        if (zone is not null) { Parcourir(zone, elements); return elements; }
        // Menus ouverts (menu contextuel, liste déroulante) : des fenêtres à part, que la personne a sous les yeux. Lus en
        // premier, pour que Six voie ce qu'il vient d'ouvrir.
        try
        {
            var pid = f.get_CurrentProcessId();
            var menus = _uia.GetRootElement().FindAll(TreeScope.TreeScope_Children, _uia.CreatePropertyCondition(
                UIA_PROPERTY_ID.UIA_ControlTypePropertyId, ComVariant.Create((int)UIA_CONTROLTYPE_ID.UIA_MenuControlTypeId)));
            for (var i = 0; i < menus.get_Length(); i++)
            {
                var m = menus.GetElement(i);
                if (m.get_CurrentProcessId() == pid) Parcourir(m, elements);
            }
        }
        catch (COMException) { }
        Parcourir(f, elements);
        return elements;
    }

    private void Parcourir(IUIAutomationElement racine, JsonArray elements)
    {
        var marcheur = _uia.get_ControlViewWalker();
        var file = new Queue<(IUIAutomationElement e, int prof)>();
        file.Enqueue((racine, 0));
        while (file.Count > 0 && elements.Count < ElementsMax)
        {
            var (e, prof) = file.Dequeue();
            IUIAutomationElement? enfant = null;
            try { enfant = marcheur.GetFirstChildElement(e); } catch (COMException) { }
            while (enfant is not null && elements.Count < ElementsMax)
            {
                try
                {
                    if (!enfant.get_CurrentIsOffscreen())
                    {
                        var type = TypeDe(enfant);
                        var nom = Texte(enfant.get_CurrentName());
                        if (nom.Length > 0 || TypesUtiles.Contains(type)) elements.Add((JsonNode)Noter(enfant, type, nom));
                        if (prof < ProfondeurMax) file.Enqueue((enfant, prof + 1));
                    }
                }
                catch (COMException) { /* élément disparu pendant la lecture */ }
                try { enfant = marcheur.GetNextSiblingElement(enfant); }
                catch (COMException) { enfant = null; }
            }
        }
    }

    /// <summary>Donne un repère (e1, e2…) à l'élément et le décrit.</summary>
    private JsonObject Noter(IUIAutomationElement e, string type, string nom)
    {
        var id = $"e{++_prochain}";
        _reperes[id] = e;
        var motDePasse = (bool)e.get_CurrentIsPassword();
        var valeur = "";
        if (!motDePasse && Motif<IUIAutomationValuePattern>(e, UIA_PATTERN_ID.UIA_ValuePatternId) is { } vp)
        {
            valeur = Texte(vp.get_CurrentValue());
            if (valeur.Length > 200) valeur = valeur[..200] + "…";
        }
        var r = e.get_CurrentBoundingRectangle();
        return new JsonObject
        {
            ["id"] = id,
            ["type"] = type,
            ["nom"] = nom,
            ["valeur"] = valeur,
            ["actif"] = (bool)e.get_CurrentIsEnabled(),
            ["motDePasse"] = motDePasse,
            ["focus"] = (bool)e.get_CurrentHasKeyboardFocus(),
            ["x"] = (r.left + r.right) / 2,
            ["y"] = (r.top + r.bottom) / 2,
        };
    }

    private IUIAutomationElement Repere(string id) =>
        _reperes.TryGetValue(id, out var e) ? e : throw new PiloteException("Repère périmé ou inconnu : observe de nouveau la fenêtre.");

    public JsonObject Cible(string id)
    {
        var e = Repere(id);
        return new JsonObject
        {
            ["nom"] = Texte(e.get_CurrentName()),
            ["type"] = TypeDe(e),
            ["motDePasse"] = (bool)e.get_CurrentIsPassword(),
        };
    }

    // ---------- Premier plan : jamais de frappe dans une autre fenêtre ----------
    // Le clavier simulé de Windows va à la fenêtre active : avant chaque frappe, on vérifie que c'est EXACTEMENT la
    // fenêtre de travail. Sinon, Six agit en arrière-plan par l'accessibilité (remplir, ajouter, cliquer), ou s'abstient.

    private long FenetreDeTravail(long handle)
    {
        if (handle != 0) return handle;
        if (_fenetre is not null)
        {
            try { return Handle(_fenetre); } catch (COMException) { }
        }
        return 0;
    }

    private static bool EstDevant(long h) => h != 0 && Natif.Devant() == h;

    /// <summary>
    /// SendInput dépose les touches dans la file de la fenêtre et rend la main tout de suite : on attend que
    /// l'application les ait traitées (comme SendKeys.SendWait), pour qu'une lecture juste après voie tout le texte.
    /// </summary>
    private static void AttendreTraitement(long h)
    {
        try
        {
            using var p = System.Diagnostics.Process.GetProcessById(Natif.ProcessusDeFenetre(h));
            p.WaitForInputIdle(500);
        }
        catch (Exception e) when (e is InvalidOperationException or ArgumentException or System.ComponentModel.Win32Exception) { }
        Thread.Sleep(40);
    }

    // Six ne prend le premier plan que « poliment » : si la personne regarde Six lui-même, le bureau ou rien. Si elle
    // travaille dans une autre application, on ne la dérange pas (travail en arrière-plan).
    private bool PeutPrendreDevant()
    {
        var h = Natif.Devant();
        if (h == 0) return true;
        var pid = Natif.ProcessusDeFenetre(h);
        if (pid == 0) return true;
        var (nom, chemin) = Natif.Processus(pid);
        if (nom.Length == 0) return true;
        if (_cheminSix.Length > 0 && chemin.Length > 0 && string.Equals(chemin, _cheminSix, StringComparison.OrdinalIgnoreCase))
            return true;
        return string.Equals(nom, "explorer", StringComparison.OrdinalIgnoreCase);
    }

    private bool TenterDevant(long h)
    {
        if (h == 0) return false;
        if (EstDevant(h)) return true;
        if (!PeutPrendreDevant()) return false;
        Natif.MettreDevant(h);
        Thread.Sleep(180);
        return EstDevant(h);
    }

    // Texte long : collé d'un coup (presse-papiers rendu tel qu'il était ensuite). Instantané, et Word ne renumérote
    // pas un texte collé (« 2. 2. »). Renvoie false si le collage n'a pas pu se faire.
    private static bool CollerVisible(string texte, long h)
    {
        if (!EstDevant(h)) return false;
        var ancien = PressePapiers.Lire();
        try
        {
            if (!PressePapiers.Ecrire(texte.ReplaceLineEndings("\r\n"))) return false;
            Thread.Sleep(80);
            if (!EstDevant(h)) return false;
            Natif.Combinaison([VIRTUAL_KEY.VK_CONTROL], VIRTUAL_KEY.VK_V);
            AttendreTraitement(h);
            Thread.Sleep(360);
            return true;
        }
        catch (PiloteException) { return false; }
        finally
        {
            if (ancien is not null) PressePapiers.Ecrire(ancien);
        }
    }

    // Écrit devant la personne, par petits morceaux ; vérifie AVANT CHAQUE morceau que la fenêtre active est toujours
    // la fenêtre de travail (sinon arrêt immédiat : rien n'est tapé ailleurs). Renvoie le nombre de caractères écrits.
    private static int TaperVisible(string texte, long h)
    {
        if (texte.Length > 40 && CollerVisible(texte, h)) return texte.Length;
        var morceau = texte.Length > 600 ? 12 : texte.Length > 200 ? 6 : 3;
        texte = texte.Replace("\r\n", "\n");
        for (var i = 0; i < texte.Length;)
        {
            if (!EstDevant(h)) return i;
            var fin = Math.Min(morceau, texte.Length - i);
            // Ne jamais couper une paire de substitution (emoji) entre deux morceaux.
            if (fin < texte.Length - i && char.IsHighSurrogate(texte[i + fin - 1])) fin++;
            Natif.Texte(texte.Substring(i, fin));
            i += fin;
            Thread.Sleep(18);
        }
        AttendreTraitement(h);
        return texte.Length;
    }

    // Zone de texte principale de la fenêtre (pour écrire en arrière-plan) : premier Document ou Edit modifiable.
    private IUIAutomationElement? ZoneDeTexte(long h, bool lectureSeule = false)
    {
        var f = _uia.ElementFromHandle(Natif.Hwnd(h));
        var condition = _uia.CreateOrCondition(
            _uia.CreatePropertyCondition(UIA_PROPERTY_ID.UIA_ControlTypePropertyId, ComVariant.Create((int)UIA_CONTROLTYPE_ID.UIA_DocumentControlTypeId)),
            _uia.CreatePropertyCondition(UIA_PROPERTY_ID.UIA_ControlTypePropertyId, ComVariant.Create((int)UIA_CONTROLTYPE_ID.UIA_EditControlTypeId)));
        var tous = f.FindAll(TreeScope.TreeScope_Descendants, condition);
        var n = tous.get_Length();
        for (var i = 0; i < n; i++)
        {
            try
            {
                var e = tous.GetElement(i);
                if (e.get_CurrentIsPassword()) continue;
                if (lectureSeule && Motif<IUIAutomationTextPattern>(e, UIA_PATTERN_ID.UIA_TextPatternId) is not null) return e;
                if (Motif<IUIAutomationValuePattern>(e, UIA_PATTERN_ID.UIA_ValuePatternId) is { } p && (lectureSeule || !p.get_CurrentIsReadOnly())) return e;
            }
            catch (COMException) { }
        }
        return null;
    }

    private static bool ValeurArrierePlan(IUIAutomationElement e, string texte, bool ajouter)
    {
        if (Motif<IUIAutomationValuePattern>(e, UIA_PATTERN_ID.UIA_ValuePatternId) is not { } p || p.get_CurrentIsReadOnly()) return false;
        var avant = ajouter ? Texte(p.get_CurrentValue()) : "";
        var b = Marshal.StringToBSTR(avant + texte.ReplaceLineEndings("\r\n"));
        try { p.SetValue(new BSTR((char*)b)); }
        finally { Marshal.FreeBSTR(b); }
        return true;
    }

    // ---------- Actions ----------

    private void IndiquerCible(IUIAutomationElement e, long h)
    {
        try
        {
            var r = e.get_CurrentBoundingRectangle();
            if (r.right <= r.left || r.bottom <= r.top || !EstDevant(h)) return;
            Natif.Pointer((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            Thread.Sleep(140);
        }
        catch (COMException) { /* Certains contrôles n'exposent pas leur position. */ }
    }

    public JsonObject Cliquer(string id, long handle)
    {
        var e = Repere(id);
        var h = FenetreDeTravail(handle);
        if (TenterDevant(h)) IndiquerCible(e, h);
        // Montrer la cible sans ajouter de clic aux actions sémantiques.
        if (Motif<IUIAutomationInvokePattern>(e, UIA_PATTERN_ID.UIA_InvokePatternId) is { } i) { i.Invoke(); return Fait("activé"); }
        if (Motif<IUIAutomationTogglePattern>(e, UIA_PATTERN_ID.UIA_TogglePatternId) is { } t) { t.Toggle(); return Fait("basculé"); }
        if (Motif<IUIAutomationSelectionItemPattern>(e, UIA_PATTERN_ID.UIA_SelectionItemPatternId) is { } s) { s.Select(); return Fait("sélectionné"); }
        if (Motif<IUIAutomationExpandCollapsePattern>(e, UIA_PATTERN_ID.UIA_ExpandCollapsePatternId) is { } x) { x.Expand(); return Fait("déplié"); }
        // Clic de souris : seulement si la fenêtre de travail est réellement devant (sinon on cliquerait ailleurs).
        if (!EstDevant(h))
            throw new PiloteException("Cet élément demande un vrai clic, mais la fenêtre n’est pas au premier plan : attends que la personne la libère ou demande-lui.");
        var (cx, cy) = Centre(e);
        Natif.Clic(cx, cy);
        AttendreTraitement(h);
        return Fait("cliqué");
    }

    public JsonObject Remplir(string id, string texte, long handle)
    {
        var e = Repere(id);
        if (e.get_CurrentIsPassword()) throw new PiloteException("Champ de mot de passe : laisse la personne le remplir.");
        var h = FenetreDeTravail(handle);
        if (TenterDevant(h))
        {
            IndiquerCible(e, h);
            try { e.SetFocus(); } catch (COMException) { }
            Thread.Sleep(150);
            if (EstDevant(h))
            {
                Natif.Combinaison([VIRTUAL_KEY.VK_CONTROL], VIRTUAL_KEY.VK_A);
                Natif.Combinaison([], VIRTUAL_KEY.VK_DELETE);
                var ecrits = TaperVisible(texte, h);
                if (ecrits >= texte.Length) return Fait("rempli (sous les yeux de la personne)");
                // La personne a changé de fenêtre en cours de route : la suite s'écrit en arrière-plan.
                if (ValeurArrierePlan(e, texte, false)) return Fait("rempli (fini en arrière-plan : la personne a changé de fenêtre)");
                throw new PiloteException($"Arrêté après {ecrits} caractères : la fenêtre n’est plus au premier plan.");
            }
        }
        if (ValeurArrierePlan(e, texte, false)) return Fait("rempli en arrière-plan");
        throw new PiloteException("Ce champ ne se remplit qu’au clavier et la fenêtre n’est pas au premier plan : rien n’a été tapé.");
    }

    public JsonObject Taper(string texte, long handle)
    {
        var h = FenetreDeTravail(handle);
        if (h == 0) throw new PiloteException("Aucune fenêtre de travail : ouvre ou observe d’abord l’application.");
        if (TenterDevant(h))
        {
            var ecrits = TaperVisible(texte, h);
            if (ecrits >= texte.Length) return Fait("tapé (sous les yeux de la personne)");
            texte = texte.Replace("\r\n", "\n")[ecrits..];
        }
        var zone = ZoneDeTexte(h);
        if (zone is not null && ValeurArrierePlan(zone, texte, true)) return Fait("écrit en arrière-plan");
        throw new PiloteException("La fenêtre n’est pas au premier plan et n’a pas de zone de texte modifiable en arrière-plan : rien n’a été tapé.");
    }

    private static readonly Dictionary<string, VIRTUAL_KEY> Modificateurs = new()
    {
        ["ctrl"] = VIRTUAL_KEY.VK_CONTROL, ["control"] = VIRTUAL_KEY.VK_CONTROL,
        ["maj"] = VIRTUAL_KEY.VK_SHIFT, ["shift"] = VIRTUAL_KEY.VK_SHIFT,
        ["alt"] = VIRTUAL_KEY.VK_MENU,
    };

    private static readonly Dictionary<string, VIRTUAL_KEY> Speciales = new()
    {
        ["entree"] = VIRTUAL_KEY.VK_RETURN, ["enter"] = VIRTUAL_KEY.VK_RETURN, ["tab"] = VIRTUAL_KEY.VK_TAB,
        ["echap"] = VIRTUAL_KEY.VK_ESCAPE, ["esc"] = VIRTUAL_KEY.VK_ESCAPE, ["suppr"] = VIRTUAL_KEY.VK_DELETE,
        ["retour"] = VIRTUAL_KEY.VK_BACK, ["haut"] = VIRTUAL_KEY.VK_UP, ["bas"] = VIRTUAL_KEY.VK_DOWN,
        ["gauche"] = VIRTUAL_KEY.VK_LEFT, ["droite"] = VIRTUAL_KEY.VK_RIGHT, ["f5"] = VIRTUAL_KEY.VK_F5,
        ["debut"] = VIRTUAL_KEY.VK_HOME, ["fin"] = VIRTUAL_KEY.VK_END,
    };

    /// <summary>Lit « ctrl+maj+s » : modificateurs et touche (exception si une touche est inconnue).</summary>
    internal static (List<VIRTUAL_KEY> modificateurs, VIRTUAL_KEY touche) LireRaccourci(string touches)
    {
        var mods = new List<VIRTUAL_KEY>();
        VIRTUAL_KEY touche = 0;
        foreach (var brut in touches.ToLowerInvariant().Split('+'))
        {
            var x = brut.Trim();
            if (Modificateurs.TryGetValue(x, out var m)) { if (!mods.Contains(m)) mods.Add(m); }
            else if (Speciales.TryGetValue(x, out var s)) touche = s;
            else if (x.Length == 1 && Natif.ToucheDe(x[0]) is { } k)
            {
                touche = k.vk;
                if (k.maj && !mods.Contains(VIRTUAL_KEY.VK_SHIFT)) mods.Add(VIRTUAL_KEY.VK_SHIFT);
                if (k.ctrl && !mods.Contains(VIRTUAL_KEY.VK_CONTROL)) mods.Add(VIRTUAL_KEY.VK_CONTROL);
                if (k.alt && !mods.Contains(VIRTUAL_KEY.VK_MENU)) mods.Add(VIRTUAL_KEY.VK_MENU);
            }
            else throw new PiloteException($"Touche inconnue : {x}");
        }
        return (mods, touche);
    }

    public JsonObject Raccourci(string touches, long handle)
    {
        var (mods, touche) = LireRaccourci(touches);
        // Un raccourci ne marche qu'au clavier : seulement si la fenêtre de travail est exactement au premier plan.
        var h = FenetreDeTravail(handle);
        if (!TenterDevant(h))
            throw new PiloteException("Raccourci impossible : la fenêtre n’est pas au premier plan (la personne utilise une autre application). Rien n’a été tapé.");
        Natif.Combinaison(mods, touche);
        AttendreTraitement(h);
        return Fait($"raccourci {touches}");
    }

    public JsonObject Focaliser(long handle)
    {
        var ok = TenterDevant(handle);
        return new JsonObject
        {
            ["fait"] = ok ? "fenêtre au premier plan" : "laissée en arrière-plan (la personne utilise une autre application)",
            ["devant"] = ok,
        };
    }

    public static JsonObject ListerApplications()
    {
        var liste = new JsonArray();
        foreach (var (nom, id) in Applications.Lister()) liste.Add((JsonNode)new JsonObject { ["nom"] = nom, ["id"] = id });
        return new JsonObject { ["applications"] = liste };
    }

    // Ferme normalement une fenêtre (comme la croix) : l'application demande d'enregistrer si besoin.
    public static JsonObject Fermer(long handle)
    {
        Natif.Fermer(handle);
        return Fait("fermeture demandée");
    }

    // Ouvre une application (par son identifiant du menu Démarrer) et attend sa nouvelle fenêtre (jusqu'à 10 s), puis la
    // met devant la personne.
    public JsonObject Ouvrir(string appid)
    {
        var avant = ListeFenetres().Select(f => (long)f["fenetre"]!).ToHashSet();
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("explorer.exe", $"shell:AppsFolder\\{appid}")
        {
            UseShellExecute = false,
        })?.Dispose();
        for (var i = 0; i < 40; i++)
        {
            Thread.Sleep(250);
            // Les fenêtres de Six lui-même (pastille « Six utilise votre ordinateur », demandes d'accord) ne comptent pas :
            // elles peuvent apparaître pendant le lancement.
            var nouvelle = ListeFenetres().FirstOrDefault(f =>
                !avant.Contains((long)f["fenetre"]!)
                && !(_cheminSix.Length > 0 && string.Equals((string?)f["chemin"], _cheminSix, StringComparison.OrdinalIgnoreCase)));
            if (nouvelle is not null)
            {
                TenterDevant((long)nouvelle["fenetre"]!);
                Thread.Sleep(300);
                return new JsonObject
                {
                    ["fait"] = "ouvert",
                    ["fenetre"] = (long)nouvelle["fenetre"]!,
                    ["app"] = (string?)nouvelle["app"],
                    ["titre"] = (string?)nouvelle["titre"],
                    ["chemin"] = (string?)nouvelle["chemin"],
                };
            }
        }
        return Fait("lancé (fenêtre pas encore visible)");
    }

    // ---------- Lire, chercher, attendre ----------

    public const int TexteMax = 20_000;

    /// <summary>Tout le texte d'un élément (ou du document principal de la fenêtre), pas seulement 200 caractères.</summary>
    public JsonObject Lire(string id, long handle)
    {
        var h = FenetreDeTravail(handle);
        if (h == 0) h = Natif.Devant();
        var e = id.Length > 0 ? Repere(id) : ZoneDeTexte(h, lectureSeule: true) ?? Cible(h);
        if (e.get_CurrentIsPassword()) throw new PiloteException("Champ de mot de passe : son contenu n’est jamais lu.");
        string texte;
        if (Motif<IUIAutomationTextPattern>(e, UIA_PATTERN_ID.UIA_TextPatternId) is { } tp)
            texte = Texte(tp.get_DocumentRange().GetText(TexteMax + 1));
        else if (Motif<IUIAutomationValuePattern>(e, UIA_PATTERN_ID.UIA_ValuePatternId) is { } vp)
            texte = Texte(vp.get_CurrentValue());
        else
            texte = Texte(e.get_CurrentName());
        var tronque = texte.Length > TexteMax;
        return new JsonObject
        {
            ["texte"] = tronque ? texte[..TexteMax] : texte,
            ["longueur"] = texte.Length,
            ["tronque"] = tronque,
        };
    }

    public const int TrouvesMax = 40;

    private IUIAutomationCondition ConditionNom(string texte) => _uia.CreatePropertyConditionEx(
        UIA_PROPERTY_ID.UIA_NamePropertyId, ComVariant.Create(texte),
        PropertyConditionFlags.PropertyConditionFlags_IgnoreCase | PropertyConditionFlags.PropertyConditionFlags_MatchSubstring);

    /// <summary>
    /// Cherche dans TOUTE la fenêtre (au-delà des 200 éléments d'une observation, y compris hors de l'écran) les éléments
    /// dont le nom contient le texte. Les repères trouvés s'ajoutent à ceux de la dernière observation.
    /// </summary>
    public JsonObject Chercher(string texte, string type, long handle)
    {
        if (texte.Trim().Length == 0) throw new PiloteException("Indique le texte à chercher.");
        var f = Cible(FenetreDeTravail(handle));
        if (_fenetre is null || Handle(_fenetre) != Handle(f)) { _fenetre = f; _reperes = []; _prochain = 0; }
        var tous = f.FindAll(TreeScope.TreeScope_Descendants, ConditionNom(texte.Trim()));
        var trouves = new JsonArray();
        var n = tous.get_Length();
        for (var i = 0; i < n && trouves.Count < TrouvesMax; i++)
        {
            try
            {
                var e = tous.GetElement(i);
                var t = TypeDe(e);
                if (type.Length > 0 && !string.Equals(t, type, StringComparison.OrdinalIgnoreCase)) continue;
                var o = Noter(e, t, Texte(e.get_CurrentName()));
                if (e.get_CurrentIsOffscreen()) o["horsEcran"] = true;
                trouves.Add((JsonNode)o);
            }
            catch (COMException) { }
        }
        return new JsonObject { ["elements"] = trouves, ["total"] = n };
    }

    /// <summary>Attend (jusqu'à 30 s) qu'un élément dont le nom contient le texte apparaisse, ou disparaisse.</summary>
    public JsonObject AttendreElement(string texte, double secondes, bool disparition, long handle)
    {
        if (texte.Trim().Length == 0) throw new PiloteException("Indique le texte à attendre.");
        var f = Cible(FenetreDeTravail(handle));
        var condition = ConditionNom(texte.Trim());
        var limite = DateTime.UtcNow.AddSeconds(Math.Clamp(secondes, 1, 30));
        var debut = DateTime.UtcNow;
        while (true)
        {
            IUIAutomationElement? e = null;
            try { e = f.FindFirst(TreeScope.TreeScope_Descendants, condition); } catch (COMException) { }
            if ((e is not null) != disparition)
            {
                var r = new JsonObject
                {
                    ["fait"] = disparition ? "disparu" : "apparu",
                    ["attendu"] = Math.Round((DateTime.UtcNow - debut).TotalSeconds, 1),
                };
                if (e is not null)
                {
                    if (_fenetre is null || Handle(_fenetre) != Handle(f)) { _fenetre = f; _reperes = []; _prochain = 0; }
                    r["element"] = Noter(e, TypeDe(e), Texte(e.get_CurrentName()));
                }
                return r;
            }
            if (DateTime.UtcNow >= limite)
                return new JsonObject
                {
                    ["fait"] = disparition ? "toujours là" : "pas encore apparu",
                    ["attendu"] = Math.Round((DateTime.UtcNow - debut).TotalSeconds, 1),
                };
            Thread.Sleep(300);
        }
    }

    // ---------- Défiler, gestes de souris, listes ----------

    /// <summary>Défile un élément (ou la zone défilable de la fenêtre) : par l'application si possible, sinon à la molette.</summary>
    public JsonObject Defiler(string id, string sens, int quantite, long handle)
    {
        var (horizontal, plus) = sens.Trim().ToLowerInvariant() switch
        {
            "bas" or "down" => (false, true),
            "haut" or "up" => (false, false),
            "droite" or "right" => (true, true),
            "gauche" or "left" => (true, false),
            _ => throw new PiloteException("Sens inconnu : haut, bas, gauche ou droite."),
        };
        quantite = Math.Clamp(quantite, 1, 20);
        var h = FenetreDeTravail(handle);
        var depart = id.Length > 0 ? Repere(id) : null;
        var zone = depart is not null ? Defilable(depart) : ZoneDefilable(h);
        if (zone is not null && Motif<IUIAutomationScrollPattern>(zone, UIA_PATTERN_ID.UIA_ScrollPatternId) is { } sp
            && (horizontal ? (bool)sp.get_CurrentHorizontallyScrollable() : (bool)sp.get_CurrentVerticallyScrollable()))
        {
            var pas = plus ? ScrollAmount.ScrollAmount_LargeIncrement : ScrollAmount.ScrollAmount_LargeDecrement;
            for (var i = 0; i < quantite; i++)
            {
                try
                {
                    if (horizontal) sp.Scroll(pas, ScrollAmount.ScrollAmount_NoAmount);
                    else sp.Scroll(ScrollAmount.ScrollAmount_NoAmount, pas);
                }
                catch (COMException) { break; } // déjà au bout
            }
            var position = horizontal ? sp.get_CurrentHorizontalScrollPercent() : sp.get_CurrentVerticalScrollPercent();
            var r = Fait("défilé");
            if (position >= 0) r["position"] = $"{Math.Round(position)} %";
            return r;
        }
        // Pas de défilement par l'application (beaucoup de pages web, de documents) : la molette, devant la personne.
        if (!TenterDevant(h))
            throw new PiloteException("Cette zone ne défile qu’à la molette, et la fenêtre n’est pas au premier plan : rien n’a bougé.");
        var cadre = (depart ?? Cible(h)).get_CurrentBoundingRectangle();
        Natif.Molette((cadre.left + cadre.right) / 2, (cadre.top + cadre.bottom) / 2, (plus ? -3 : 3) * quantite * (horizontal ? -1 : 1), horizontal);
        AttendreTraitement(h);
        return Fait("défilé (molette)");
    }

    private IUIAutomationElement? Defilable(IUIAutomationElement e)
    {
        var marcheur = _uia.get_ControlViewWalker();
        for (var i = 0; i < 12 && e is not null; i++)
        {
            if (Motif<IUIAutomationScrollPattern>(e, UIA_PATTERN_ID.UIA_ScrollPatternId) is not null) return e;
            try { e = marcheur.GetParentElement(e); } catch (COMException) { return null; }
        }
        return null;
    }

    private IUIAutomationElement? ZoneDefilable(long h)
    {
        try
        {
            return Cible(h).FindFirst(TreeScope.TreeScope_Subtree, _uia.CreatePropertyCondition(
                UIA_PROPERTY_ID.UIA_IsScrollPatternAvailablePropertyId, ComVariant.Create(true)));
        }
        catch (COMException) { return null; }
    }

    /// <summary>Amène l'élément à l'écran (liste, page) avant un geste de souris.</summary>
    private static void Montrer(IUIAutomationElement e)
    {
        try
        {
            if (e.get_CurrentIsOffscreen() && Motif<IUIAutomationScrollItemPattern>(e, UIA_PATTERN_ID.UIA_ScrollItemPatternId) is { } si)
            {
                si.ScrollIntoView();
                Thread.Sleep(150);
            }
        }
        catch (COMException) { }
    }

    private (int x, int y) Centre(IUIAutomationElement e)
    {
        Montrer(e);
        var r = e.get_CurrentBoundingRectangle();
        if (r.right <= r.left || r.bottom <= r.top) throw new PiloteException("Cet élément n’est pas visible à l’écran : observe de nouveau.");
        return ((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    }

    /// <summary>Double-clic ou clic droit : seulement à la souris, donc seulement si la fenêtre est devant.</summary>
    public JsonObject ClicSouris(string id, int fois, bool droit, long handle)
    {
        var e = Repere(id);
        var h = FenetreDeTravail(handle);
        if (!TenterDevant(h))
            throw new PiloteException("Ce geste se fait à la souris, et la fenêtre n’est pas au premier plan : attends que la personne la libère ou demande-lui.");
        var (x, y) = Centre(e);
        Natif.Clics(x, y, fois, droit);
        AttendreTraitement(h);
        if (droit) Thread.Sleep(200); // le menu contextuel s'ouvre : « observer » le montrera
        return Fait(droit ? "clic droit (observe pour voir le menu)" : "double-cliqué");
    }

    public JsonObject Glisser(string id, string vers, long handle)
    {
        var source = Repere(id);
        var cible = Repere(vers);
        var h = FenetreDeTravail(handle);
        if (!TenterDevant(h))
            throw new PiloteException("Glisser se fait à la souris, et la fenêtre n’est pas au premier plan : attends que la personne la libère ou demande-lui.");
        var (x1, y1) = Centre(source);
        var (x2, y2) = Centre(cible);
        Natif.Glisser(x1, y1, x2, y2);
        AttendreTraitement(h);
        return Fait("glissé-déposé");
    }

    /// <summary>Choisit une option dans une liste déroulante ou une liste, par l'application (marche en arrière-plan).</summary>
    public JsonObject Choisir(string id, string option, long handle)
    {
        var liste = Repere(id);
        option = option.Trim();
        if (option.Length == 0) throw new PiloteException("Indique l’option à choisir.");
        long hListe = 0;
        try { hListe = Handle(liste); } catch (COMException) { }
        if (Natif.EstComboClassique(hListe))
        {
            var options = Natif.OptionsCombo(hListe);
            var index = options.FindIndex(o => string.Equals(o.Trim(), option, StringComparison.OrdinalIgnoreCase));
            if (index < 0) index = options.FindIndex(o => o.Contains(option, StringComparison.OrdinalIgnoreCase));
            if (index < 0)
                throw new PiloteException($"Option introuvable : « {option} ». Options : "
                    + string.Join(", ", options.Where(o => o.Length > 0).Distinct().Take(30)) + ".");
            Natif.ChoisirCombo(hListe, index);
            return Fait($"choisi : {options[index]}");
        }
        var ec = Motif<IUIAutomationExpandCollapsePattern>(liste, UIA_PATTERN_ID.UIA_ExpandCollapsePatternId);
        try { ec?.Expand(); Thread.Sleep(250); } catch (COMException) { }
        try
        {
            var items = new List<IUIAutomationElement>();
            Ajouter(items, liste);
            // Certaines listes (Chrome, WinUI) s'ouvrent dans une fenêtre à part de la même application.
            if (items.Count == 0)
            {
                var pid = liste.get_CurrentProcessId();
                var racines = _uia.GetRootElement().FindAll(TreeScope.TreeScope_Children, _uia.CreateTrueCondition());
                for (var i = 0; i < racines.get_Length() && items.Count == 0; i++)
                {
                    var r = racines.GetElement(i);
                    try { if (r.get_CurrentProcessId() == pid && Handle(r) != FenetreDeTravail(handle)) Ajouter(items, r); } catch (COMException) { }
                }
            }
            var noms = items.Select(e => (e, nom: Texte(e.get_CurrentName()))).ToList();
            var choix = noms.FirstOrDefault(n => string.Equals(n.nom.Trim(), option, StringComparison.OrdinalIgnoreCase)).e
                ?? noms.FirstOrDefault(n => n.nom.Contains(option, StringComparison.OrdinalIgnoreCase)).e;
            if (choix is null)
                throw new PiloteException($"Option introuvable : « {option} ». Options : "
                    + string.Join(", ", noms.Select(n => n.nom).Where(n => n.Length > 0).Distinct().Take(30)) + ".");
            if (Motif<IUIAutomationSelectionItemPattern>(choix, UIA_PATTERN_ID.UIA_SelectionItemPatternId) is { } s) s.Select();
            else if (Motif<IUIAutomationInvokePattern>(choix, UIA_PATTERN_ID.UIA_InvokePatternId) is { } inv) inv.Invoke();
            else throw new PiloteException("Cette option ne se choisit pas par l’application : déplie la liste et clique-la.");
            return Fait($"choisi : {Texte(choix.get_CurrentName())}");
        }
        finally
        {
            try { if (ec is not null && ec.get_CurrentExpandCollapseState() != ExpandCollapseState.ExpandCollapseState_Collapsed) ec.Collapse(); }
            catch (COMException) { }
        }
    }

    private void Ajouter(List<IUIAutomationElement> items, IUIAutomationElement racine)
    {
        var condition = _uia.CreateOrCondition(
            _uia.CreatePropertyCondition(UIA_PROPERTY_ID.UIA_ControlTypePropertyId, ComVariant.Create((int)UIA_CONTROLTYPE_ID.UIA_ListItemControlTypeId)),
            _uia.CreatePropertyCondition(UIA_PROPERTY_ID.UIA_ControlTypePropertyId, ComVariant.Create((int)UIA_CONTROLTYPE_ID.UIA_MenuItemControlTypeId)));
        var tous = racine.FindAll(TreeScope.TreeScope_Descendants, condition);
        for (var i = 0; i < tous.get_Length() && items.Count < 500; i++) items.Add(tous.GetElement(i));
    }

    // ---------- Outils ----------

    private static JsonObject Fait(string texte) => new() { ["fait"] = texte };

    /// <summary>Texte d'une chaîne COM (BSTR), libérée ensuite.</summary>
    private static string Texte(BSTR b)
    {
        if (b.Value == null) return "";
        try { return b.ToString() ?? ""; }
        finally { Marshal.FreeBSTR((nint)b.Value); }
    }

    private static T? Motif<T>(IUIAutomationElement e, UIA_PATTERN_ID id) where T : class
    {
        try { return e.GetCurrentPattern(id) as T; }
        catch (COMException) { return null; }
    }

    /// <summary>Type d'élément comme UI Automation le nomme (« Button », « Edit »…).</summary>
    private static string TypeDe(IUIAutomationElement e)
    {
        var nom = e.get_CurrentControlType().ToString();
        if (nom.StartsWith("UIA_", StringComparison.Ordinal)) nom = nom[4..];
        if (nom.EndsWith("ControlTypeId", StringComparison.Ordinal)) nom = nom[..^"ControlTypeId".Length];
        return nom;
    }

    private static string Chaine(JsonNode? n) => n is null ? "" : n.GetValueKind() == System.Text.Json.JsonValueKind.String ? (string)n! : n.ToJsonString();

    private static bool Booleen(JsonNode? n) => n is JsonValue v
        && ((v.TryGetValue<bool>(out var b) && b) || (v.TryGetValue<string>(out var t) && (string.Equals(t, "true", StringComparison.OrdinalIgnoreCase) || string.Equals(t, "oui", StringComparison.OrdinalIgnoreCase))));

    private static double Nombre(JsonNode? n, double defaut) => n switch
    {
        JsonValue v when v.TryGetValue<double>(out var d) => d,
        JsonValue v when v.TryGetValue<string>(out var t)
            && double.TryParse(t, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) => d,
        _ => defaut,
    };

    private static long Long(JsonNode? n)
    {
        if (n is null) return 0;
        return n.GetValueKind() switch
        {
            System.Text.Json.JsonValueKind.Number => (long)n.GetValue<double>(),
            System.Text.Json.JsonValueKind.String when long.TryParse((string)n!, out var v) => v,
            _ => 0,
        };
    }
}
