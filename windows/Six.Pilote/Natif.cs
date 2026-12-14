using System.Runtime.InteropServices;
using Windows.Win32;
using Windows.Win32.Foundation;
using Windows.Win32.System.Threading;
using Windows.Win32.UI.Input.KeyboardAndMouse;
using Windows.Win32.UI.WindowsAndMessaging;

namespace Six.Pilote;

/// <summary>Fenêtres, processus, souris et clavier de Windows (user32, kernel32), par SendInput.</summary>
internal static unsafe class Natif
{
    public static long Devant() => (long)(nint)PInvoke.GetForegroundWindow().Value;

    public static HWND Hwnd(long h) => new((void*)(nint)h);

    /// <summary>Processus d'une fenêtre : nom (sans .exe) et chemin complet (vide si Windows le refuse).</summary>
    public static (string nom, string chemin) Processus(int pid)
    {
        if (pid <= 0) return ("", "");
        var chemin = "";
        var p = PInvoke.OpenProcess(PROCESS_ACCESS_RIGHTS.PROCESS_QUERY_LIMITED_INFORMATION, false, (uint)pid);
        if (!p.IsNull)
        {
            try
            {
                Span<char> tampon = stackalloc char[1024];
                uint taille = (uint)tampon.Length;
                fixed (char* t = tampon)
                {
                    if (PInvoke.QueryFullProcessImageName(p, PROCESS_NAME_FORMAT.PROCESS_NAME_WIN32, new PWSTR(t), &taille))
                        chemin = new string(t, 0, (int)taille);
                }
            }
            finally { PInvoke.CloseHandle(p); }
        }
        var nom = chemin.Length > 0 ? Path.GetFileNameWithoutExtension(chemin) : "";
        if (nom.Length == 0)
        {
            try { nom = System.Diagnostics.Process.GetProcessById(pid).ProcessName; } catch { }
        }
        return (nom, chemin);
    }

    /// <summary>
    /// Fenêtres principales ouvertes (visibles ou réduites dans la barre des tâches, pas masquées par Windows), dans
    /// l'ordre d'affichage : les mêmes que les enfants du bureau pour UI Automation, mais lues directement dans
    /// Windows (quelques millisecondes, sans interroger chaque application).
    /// </summary>
    public static List<(long h, string titre, int pid, bool reduite)> FenetresVisibles()
    {
        var liste = new List<(long, string, int, bool)>();
        var poignee = GCHandle.Alloc(liste);
        try { PInvoke.EnumWindows(&Visiter, (LPARAM)GCHandle.ToIntPtr(poignee)); }
        finally { poignee.Free(); }
        return liste;
    }

    [UnmanagedCallersOnly(CallConvs = [typeof(System.Runtime.CompilerServices.CallConvStdcall)])]
    private static BOOL Visiter(HWND w, LPARAM l)
    {
        try
        {
            if (!PInvoke.IsWindowVisible(w)) return true;
            int masquee = 0;
            if (PInvoke.DwmGetWindowAttribute(w, Windows.Win32.Graphics.Dwm.DWMWINDOWATTRIBUTE.DWMWA_CLOAKED, &masquee, sizeof(int)).Succeeded && masquee != 0)
                return true;
            // Titre vide : certaines fenêtres (barre des tâches, apps faites avec Chromium) n'ont de nom que pour
            // l'accessibilité ; l'appelant le demande alors à UI Automation.
            var longueur = PInvoke.GetWindowTextLength(w);
            var titre = "";
            if (longueur > 0)
            {
                var tampon = new char[longueur + 1];
                int lus;
                fixed (char* t = tampon) lus = PInvoke.GetWindowText(w, new PWSTR(t), tampon.Length);
                titre = new string(tampon, 0, Math.Max(0, lus));
            }
            PInvoke.GetWindowThreadProcessId(w, out var pid);
            var liste = (List<(long, string, int, bool)>)GCHandle.FromIntPtr(l).Target!;
            liste.Add(((long)(nint)w.Value, titre, (int)pid, PInvoke.IsIconic(w)));
        }
        catch { /* fenêtre fermée entre-temps : on continue */ }
        return true;
    }

    public static int ProcessusDeFenetre(long h)
    {
        PInvoke.GetWindowThreadProcessId(Hwnd(h), out var pid);
        return (int)pid;
    }

    /// <summary>
    /// Passe une fenêtre devant. Windows refuse qu'une application en arrière-plan le fasse : une touche Alt
    /// « fantôme » lève ce verrou (technique courante), puis la fenêtre est restaurée et mise au premier plan.
    /// </summary>
    public static bool MettreDevant(long h)
    {
        var w = Hwnd(h);
        if (PInvoke.IsIconic(w)) PInvoke.ShowWindow(w, SHOW_WINDOW_CMD.SW_RESTORE);
        Touches([Touche(VIRTUAL_KEY.VK_MENU, false), Touche(VIRTUAL_KEY.VK_MENU, true)]);
        PInvoke.BringWindowToTop(w);
        return PInvoke.SetForegroundWindow(w);
    }

    public static void Fermer(long h) => PInvoke.PostMessage(Hwnd(h), PInvoke.WM_CLOSE, default, default);

    public static void Pointer(int x, int y) => PInvoke.SetCursorPos(x, y);

    public static void Clic(int x, int y)
    {
        PInvoke.SetCursorPos(x, y);
        var entrees = new INPUT[2];
        entrees[0].type = INPUT_TYPE.INPUT_MOUSE;
        entrees[0].Anonymous.mi.dwFlags = MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTDOWN;
        entrees[1].type = INPUT_TYPE.INPUT_MOUSE;
        entrees[1].Anonymous.mi.dwFlags = MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTUP;
        Envoyer(entrees);
    }

    private static INPUT Souris(MOUSE_EVENT_FLAGS f, int donnee = 0)
    {
        var e = new INPUT { type = INPUT_TYPE.INPUT_MOUSE };
        e.Anonymous.mi.dwFlags = f;
        e.Anonymous.mi.mouseData = unchecked((uint)donnee);
        return e;
    }

    /// <summary>Clic gauche répété (2 = double-clic, dans le délai de Windows) ou clic droit.</summary>
    public static void Clics(int x, int y, int fois, bool droit)
    {
        PInvoke.SetCursorPos(x, y);
        var (bas, haut) = droit
            ? (MOUSE_EVENT_FLAGS.MOUSEEVENTF_RIGHTDOWN, MOUSE_EVENT_FLAGS.MOUSEEVENTF_RIGHTUP)
            : (MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTDOWN, MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTUP);
        var entrees = new List<INPUT>();
        for (var i = 0; i < fois; i++) { entrees.Add(Souris(bas)); entrees.Add(Souris(haut)); }
        Envoyer([.. entrees]);
    }

    /// <summary>Glisser-déposer : appui, déplacement progressif (les applications suivent le mouvement), relâche.</summary>
    public static void Glisser(int x1, int y1, int x2, int y2)
    {
        PInvoke.SetCursorPos(x1, y1);
        Envoyer([Souris(MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTDOWN)]);
        try
        {
            Thread.Sleep(120);
            for (var i = 1; i <= 12; i++)
            {
                PInvoke.SetCursorPos(x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12);
                Envoyer([Souris(MOUSE_EVENT_FLAGS.MOUSEEVENTF_MOVE)]);
                Thread.Sleep(25);
            }
            Thread.Sleep(120);
        }
        finally { Envoyer([Souris(MOUSE_EVENT_FLAGS.MOUSEEVENTF_LEFTUP)]); }
    }

    /// <summary>Molette de la souris au point donné : crans positifs = vers le haut (ou la droite si horizontal).</summary>
    public static void Molette(int x, int y, int crans, bool horizontal)
    {
        PInvoke.SetCursorPos(x, y);
        Envoyer([Souris(horizontal ? MOUSE_EVENT_FLAGS.MOUSEEVENTF_HWHEEL : MOUSE_EVENT_FLAGS.MOUSEEVENTF_WHEEL, crans * 120)]);
    }

    // Listes déroulantes classiques de Windows (Win32, WinForms…) : beaucoup ne montrent pas leurs options à
    // l'accessibilité. On les lit et on choisit par les messages de la liste elle-même (marche en arrière-plan).
    private const uint CB_GETCOUNT = 0x146, CB_GETLBTEXT = 0x148, CB_GETLBTEXTLEN = 0x149, CB_SETCURSEL = 0x14E, CBN_SELCHANGE = 1;

    public static bool EstComboClassique(long h) => h != 0 && Classe(h).Contains("combobox", StringComparison.OrdinalIgnoreCase);

    public static List<string> OptionsCombo(long h)
    {
        var w = Hwnd(h);
        var n = (int)PInvoke.SendMessage(w, CB_GETCOUNT, default, default).Value;
        var options = new List<string>();
        for (var i = 0; i < n && i < 1000; i++)
        {
            var longueur = (int)PInvoke.SendMessage(w, CB_GETLBTEXTLEN, new WPARAM((nuint)i), default).Value;
            if (longueur < 0) { options.Add(""); continue; }
            var b = new char[longueur + 1];
            fixed (char* p = b) PInvoke.SendMessage(w, CB_GETLBTEXT, new WPARAM((nuint)i), new LPARAM((nint)p));
            options.Add(new string(b, 0, longueur));
        }
        return options;
    }

    /// <summary>Sélectionne l'option et prévient l'application, comme si la personne l'avait choisie.</summary>
    public static void ChoisirCombo(long h, int index)
    {
        var w = Hwnd(h);
        PInvoke.SendMessage(w, CB_SETCURSEL, new WPARAM((nuint)index), default);
        var parent = PInvoke.GetParent(w);
        var id = PInvoke.GetDlgCtrlID(w);
        PInvoke.SendMessage(parent, PInvoke.WM_COMMAND, new WPARAM((nuint)(((uint)CBN_SELCHANGE << 16) | ((uint)id & 0xFFFF))), new LPARAM((nint)h));
    }

    /// <summary>Classe Windows de la fenêtre (« Chrome_WidgetWin_1 » pour Chrome, Edge et les apps Electron…).</summary>
    public static string Classe(long h)
    {
        Span<char> b = stackalloc char[256];
        var n = PInvoke.GetClassName(Hwnd(h), b);
        return n > 0 ? new string(b[..n]) : "";
    }

    public static INPUT Touche(VIRTUAL_KEY vk, bool relache)
    {
        var e = new INPUT { type = INPUT_TYPE.INPUT_KEYBOARD };
        e.Anonymous.ki.wVk = vk;
        if (relache) e.Anonymous.ki.dwFlags = KEYBD_EVENT_FLAGS.KEYEVENTF_KEYUP;
        return e;
    }

    public static void Touches(INPUT[] entrees) => Envoyer(entrees);

    /// <summary>Appuie sur les modificateurs, puis la touche, puis relâche tout (ordre inverse).</summary>
    public static void Combinaison(IReadOnlyList<VIRTUAL_KEY> modificateurs, VIRTUAL_KEY touche)
    {
        var liste = new List<INPUT>();
        foreach (var m in modificateurs) liste.Add(Touche(m, false));
        if (touche != 0)
        {
            liste.Add(Touche(touche, false));
            liste.Add(Touche(touche, true));
        }
        for (var i = modificateurs.Count - 1; i >= 0; i--) liste.Add(Touche(modificateurs[i], true));
        Envoyer([.. liste]);
    }

    /// <summary>
    /// Tape un texte tel quel (caractères Unicode : accents, symboles, emoji), sans passer par la disposition du
    /// clavier. Retour à la ligne = Entrée, tabulation = Tab.
    /// </summary>
    public static void Texte(string texte)
    {
        var liste = new List<INPUT>(texte.Length * 2);
        foreach (var c in texte)
        {
            if (c == '\r') continue;
            if (c == '\n' || c == '\t')
            {
                var vk = c == '\n' ? VIRTUAL_KEY.VK_RETURN : VIRTUAL_KEY.VK_TAB;
                liste.Add(Touche(vk, false));
                liste.Add(Touche(vk, true));
                continue;
            }
            foreach (var relache in new[] { false, true })
            {
                var e = new INPUT { type = INPUT_TYPE.INPUT_KEYBOARD };
                e.Anonymous.ki.wScan = c;
                e.Anonymous.ki.dwFlags = KEYBD_EVENT_FLAGS.KEYEVENTF_UNICODE | (relache ? KEYBD_EVENT_FLAGS.KEYEVENTF_KEYUP : 0);
                liste.Add(e);
            }
        }
        Envoyer([.. liste]);
    }

    /// <summary>Touche virtuelle d'un caractère selon le clavier de la personne, et s'il faut Maj / Ctrl / Alt.</summary>
    public static (VIRTUAL_KEY vk, bool maj, bool ctrl, bool alt)? ToucheDe(char c)
    {
        var r = PInvoke.VkKeyScan(c);
        if (r == -1) return null;
        var etat = (r >> 8) & 0xFF;
        return ((VIRTUAL_KEY)(r & 0xFF), (etat & 1) != 0, (etat & 2) != 0, (etat & 4) != 0);
    }

    private static void Envoyer(INPUT[] entrees)
    {
        if (entrees.Length == 0) return;
        var envoyes = PInvoke.SendInput(entrees, Marshal.SizeOf<INPUT>());
        if (envoyes != entrees.Length)
            throw new PiloteException("Windows a bloqué la souris ou le clavier (fenêtre protégée ou écran verrouillé).");
    }
}
