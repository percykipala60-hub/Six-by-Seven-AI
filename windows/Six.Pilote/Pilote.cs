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
/// Commandes : fenetres | observer {fenetre?} | cible {element} | cliquer {element} | remplir {element, texte}
///             | taper {texte} | raccourci {touches} | focaliser {fenetre} | premier_plan | capture
///             | ouvrir {appid} | applications | fermer {fenetre}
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
            "observer" => Observer(Long(c["fenetre"])),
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

    public JsonObject Observer(long handle)
    {
        var f = Cible(handle);
        _fenetre = f;
        _reperes = [];
        var marcheur = _uia.get_ControlViewWalker();
        var file = new Queue<(IUIAutomationElement e, int prof)>();
        file.Enqueue((f, 0));
        var elements = new JsonArray();
        var n = 0;
        while (file.Count > 0 && n < ElementsMax)
        {
            var (e, prof) = file.Dequeue();
            IUIAutomationElement? enfant = null;
            try { enfant = marcheur.GetFirstChildElement(e); } catch (COMException) { }
            while (enfant is not null && n < ElementsMax)
            {
                try
                {
                    if (!enfant.get_CurrentIsOffscreen())
                    {
                        var type = TypeDe(enfant);
                        var nom = Texte(enfant.get_CurrentName());
                        if (nom.Length > 0 || TypesUtiles.Contains(type))
                        {
                            n++;
                            var id = $"e{n}";
                            _reperes[id] = enfant;
                            var motDePasse = (bool)enfant.get_CurrentIsPassword();
                            var valeur = "";
                            if (!motDePasse && Motif<IUIAutomationValuePattern>(enfant, UIA_PATTERN_ID.UIA_ValuePatternId) is { } vp)
                            {
                                valeur = Texte(vp.get_CurrentValue());
                                if (valeur.Length > 200) valeur = valeur[..200] + "…";
                            }
                            var r = enfant.get_CurrentBoundingRectangle();
                            elements.Add((JsonNode)new JsonObject
                            {
                                ["id"] = id,
                                ["type"] = type,
                                ["nom"] = nom,
                                ["valeur"] = valeur,
                                ["actif"] = (bool)enfant.get_CurrentIsEnabled(),
                                ["motDePasse"] = motDePasse,
                                ["focus"] = (bool)enfant.get_CurrentHasKeyboardFocus(),
                                ["x"] = (r.left + r.right) / 2,
                                ["y"] = (r.top + r.bottom) / 2,
                            });
                        }
                        if (prof < ProfondeurMax) file.Enqueue((enfant, prof + 1));
                    }
                }
                catch (COMException) { /* élément disparu pendant la lecture */ }
                try { enfant = marcheur.GetNextSiblingElement(enfant); }
                catch (COMException) { enfant = null; }
            }
        }
        var d = Decrire(f);
        d["elements"] = elements;
        d["tronque"] = n >= ElementsMax;
        return d;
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
    private IUIAutomationElement? ZoneDeTexte(long h)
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
                if (Motif<IUIAutomationValuePattern>(e, UIA_PATTERN_ID.UIA_ValuePatternId) is { } p && !p.get_CurrentIsReadOnly()) return e;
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

    public JsonObject Cliquer(string id, long handle)
    {
        var e = Repere(id);
        // Ces actions passent par l'application elle-même : elles marchent même si la fenêtre n'est pas devant.
        if (Motif<IUIAutomationInvokePattern>(e, UIA_PATTERN_ID.UIA_InvokePatternId) is { } i) { i.Invoke(); return Fait("activé"); }
        if (Motif<IUIAutomationTogglePattern>(e, UIA_PATTERN_ID.UIA_TogglePatternId) is { } t) { t.Toggle(); return Fait("basculé"); }
        if (Motif<IUIAutomationSelectionItemPattern>(e, UIA_PATTERN_ID.UIA_SelectionItemPatternId) is { } s) { s.Select(); return Fait("sélectionné"); }
        if (Motif<IUIAutomationExpandCollapsePattern>(e, UIA_PATTERN_ID.UIA_ExpandCollapsePatternId) is { } x) { x.Expand(); return Fait("déplié"); }
        // Clic de souris : seulement si la fenêtre de travail est réellement devant (sinon on cliquerait ailleurs).
        var h = FenetreDeTravail(handle);
        if (!TenterDevant(h))
            throw new PiloteException("Cet élément demande un vrai clic, mais la fenêtre n’est pas au premier plan : attends que la personne la libère ou demande-lui.");
        var r = e.get_CurrentBoundingRectangle();
        Natif.Clic((r.left + r.right) / 2, (r.top + r.bottom) / 2);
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
