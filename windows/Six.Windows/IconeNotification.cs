using System.Runtime.InteropServices;

namespace Six.Windows;

/// <summary>
/// Icône de Six près de l'horloge (zone de notification), comme dans l'app Electron (main.cjs, creerIcone) : un clic
/// ramène Six, le clic droit ouvre le menu (nouvelle discussion, avis, forfait, mise à jour, redémarrer, quitter).
/// Win32 pur (Shell_NotifyIcon, fenêtre de messages) : aucune dépendance de plus. Les messages arrivent sur le fil de
/// l'interface (celui qui a créé la fenêtre de messages).
/// </summary>
internal sealed class IconeNotification : IDisposable
{
    /// <summary>Ligne du menu : null = séparateur ; Action null = ligne grisée (à lire, pas à cliquer).</summary>
    public sealed record Ligne(string Texte, Action? Action);

    private const int WmApp = 0x8000;
    private const int MessageIcone = WmApp + 1;
    private const int WmLButtonUp = 0x0202;
    private const int WmRButtonUp = 0x0205;
    private const int WmContextMenu = 0x007B;
    private const int WmNull = 0x0000;
    private const uint NimAdd = 0, NimModify = 1, NimDelete = 2;
    private const uint NifMessage = 1, NifIcon = 2, NifTip = 4, NifInfo = 0x10;
    private const uint NiifInfo = 1;

    private readonly WndProc _procedure; // gardé en vie : Windows l'appelle
    private readonly nint _fenetre;
    private readonly nint _icone;
    private readonly uint _barreRecreee;
    private readonly Action _clic;
    private readonly Func<Task<IReadOnlyList<Ligne?>>> _menu;
    private bool _menuOuvert;

    public IconeNotification(string cheminIcone, Action clic, Func<Task<IReadOnlyList<Ligne?>>> menu)
    {
        _clic = clic;
        _menu = menu;
        _procedure = Procedure;
        var classe = new WndClassEx
        {
            cbSize = (uint)Marshal.SizeOf<WndClassEx>(),
            lpfnWndProc = Marshal.GetFunctionPointerForDelegate(_procedure),
            hInstance = GetModuleHandle(null),
            lpszClassName = "SixIconeNotification",
        };
        RegisterClassEx(ref classe);
        _fenetre = CreateWindowEx(0, classe.lpszClassName, "Six", 0, 0, 0, 0, 0, -3 /* HWND_MESSAGE */, 0, classe.hInstance, 0);
        _icone = LoadImage(0, cheminIcone, 1 /* IMAGE_ICON */, GetSystemMetrics(49), GetSystemMetrics(50), 0x10 /* LR_LOADFROMFILE */);
        _barreRecreee = RegisterWindowMessage("TaskbarCreated");
        Ajouter();
    }

    private NotifyIconData Donnees(uint drapeaux) => new()
    {
        cbSize = (uint)Marshal.SizeOf<NotifyIconData>(),
        hWnd = _fenetre,
        uID = 1,
        uFlags = drapeaux,
        uCallbackMessage = MessageIcone,
        hIcon = _icone,
        szTip = "Six",
        szInfo = "",
        szInfoTitle = "",
    };

    private void Ajouter()
    {
        var d = Donnees(NifMessage | NifIcon | NifTip);
        Shell_NotifyIcon(NimAdd, ref d);
    }

    /// <summary>Bulle d'information (par exemple : « Six reste ouvert »).</summary>
    public void Bulle(string titre, string texte)
    {
        var d = Donnees(NifInfo);
        d.szInfoTitle = titre.Length > 63 ? titre[..63] : titre;
        d.szInfo = texte.Length > 255 ? texte[..255] : texte;
        d.dwInfoFlags = NiifInfo;
        Shell_NotifyIcon(NimModify, ref d);
    }

    private nint Procedure(nint h, uint message, nint w, nint l)
    {
        if (message == MessageIcone)
        {
            switch ((int)(l & 0xFFFF))
            {
                case WmLButtonUp:
                    _clic();
                    break;
                case WmRButtonUp:
                case WmContextMenu:
                    _ = OuvrirMenuAsync();
                    break;
            }
            return 0;
        }
        // Explorateur relancé : la barre des tâches est neuve, l'icône y revient.
        if (message == _barreRecreee && _barreRecreee != 0) Ajouter();
        return DefWindowProc(h, message, w, l);
    }

    private async Task OuvrirMenuAsync()
    {
        if (_menuOuvert) return;
        _menuOuvert = true;
        try
        {
            GetCursorPos(out var position); // là où on a cliqué, avant la lecture du forfait
            var lignes = await _menu();
            var menu = CreatePopupMenu();
            var actions = new Dictionary<int, Action>();
            var id = 1;
            foreach (var ligne in lignes)
            {
                if (ligne is null)
                {
                    AppendMenu(menu, 0x800 /* MF_SEPARATOR */, 0, null);
                    continue;
                }
                if (ligne.Action is { } a) actions[id] = a;
                AppendMenu(menu, ligne.Action is null ? 0x1u /* MF_GRAYED */ : 0u, id, ligne.Texte);
                id++;
            }
            // Sans premier plan, le menu ne se fermerait pas en cliquant ailleurs (comportement connu de Windows).
            SetForegroundWindow(_fenetre);
            var choix = TrackPopupMenu(menu, 0x100 /* TPM_RETURNCMD */ | 0x2 /* TPM_RIGHTBUTTON */, position.X, position.Y, 0, _fenetre, 0);
            PostMessage(_fenetre, WmNull, 0, 0);
            DestroyMenu(menu);
            if (choix != 0 && actions.TryGetValue(choix, out var action)) action();
        }
        finally
        {
            _menuOuvert = false;
        }
    }

    public void Dispose()
    {
        var d = Donnees(0);
        Shell_NotifyIcon(NimDelete, ref d);
        if (_icone != 0) DestroyIcon(_icone);
        if (_fenetre != 0) DestroyWindow(_fenetre);
    }

    // ---------- Win32 ----------

    private delegate nint WndProc(nint h, uint message, nint w, nint l);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WndClassEx
    {
        public uint cbSize, style;
        public nint lpfnWndProc;
        public int cbClsExtra, cbWndExtra;
        public nint hInstance, hIcon, hCursor, hbrBackground;
        public string? lpszMenuName;
        public string lpszClassName;
        public nint hIconSm;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct NotifyIconData
    {
        public uint cbSize;
        public nint hWnd;
        public uint uID, uFlags, uCallbackMessage;
        public nint hIcon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
        public uint dwState, dwStateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
        public uint uVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
        public uint dwInfoFlags;
        public Guid guidItem;
        public nint hBalloonIcon;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Point { public int X, Y; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern ushort RegisterClassEx(ref WndClassEx c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern nint CreateWindowEx(uint ex, string classe, string nom, uint style, int x, int y, int l, int h, nint parent, nint menu, nint instance, nint param);
    [DllImport("user32.dll")] private static extern nint DefWindowProc(nint h, uint m, nint w, nint l);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(nint h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern nint GetModuleHandle(string? nom);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern nint LoadImage(nint inst, string nom, uint type, int cx, int cy, uint options);
    [DllImport("user32.dll")] private static extern bool DestroyIcon(nint h);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern uint RegisterWindowMessage(string nom);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] private static extern bool Shell_NotifyIcon(uint m, ref NotifyIconData d);
    [DllImport("user32.dll")] private static extern nint CreatePopupMenu();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool AppendMenu(nint menu, uint drapeaux, nint id, string? texte);
    [DllImport("user32.dll")] private static extern int TrackPopupMenu(nint menu, uint drapeaux, int x, int y, int r, nint h, nint rect);
    [DllImport("user32.dll")] private static extern bool DestroyMenu(nint menu);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(nint h);
    [DllImport("user32.dll")] private static extern bool PostMessage(nint h, int m, nint w, nint l);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point p);
}
