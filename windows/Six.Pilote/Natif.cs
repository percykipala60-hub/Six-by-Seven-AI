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
