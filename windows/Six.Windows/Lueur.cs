using System.Runtime.InteropServices;

namespace Six.Windows;

/// <summary>
/// Lueur de la couleur de Six sur chaque écran pendant que Six pilote l'ordinateur, comme
/// lueur.html de l'app Electron : des bandes fines toujours au-dessus, qui laissent passer tous les clics, ne prennent
/// jamais le focus et n'apparaissent pas dans les captures d'écran (Six ne se voit pas lui-même).
/// Quatre bandes par bord, de plus en plus larges et transparentes.
/// </summary>
internal sealed class Lueur
{
    // Les opacités superposées donnent 39 %, 23 %, 11 % puis 4 % du bord vers le centre.
    private static readonly (int Epaisseur, byte Alpha)[] Couches = [(4, 53), (9, 34), (16, 19), (26, 9)];
    private static uint _couleur = 0x00FE7C4D;
    private static readonly WndProc Procedure = PeindreFond;
    private static bool _classe;
    private readonly List<nint> _bandes = new();

    public void AppliquerAccent(global::Windows.UI.Color accent)
    {
        _couleur = (uint)(accent.R | (accent.G << 8) | (accent.B << 16));
        foreach (var bande in _bandes) InvalidateRect(bande, 0, true);
    }

    private static nint PeindreFond(nint fenetre, uint message, nint w, nint l)
    {
        if (message != 0x0014 || !GetClientRect(fenetre, out var zone))
            return DefWindowProc(fenetre, message, w, l);
        var pinceau = CreateSolidBrush(_couleur);
        if (pinceau == 0) return 0;
        var resultat = FillRect(w, ref zone, pinceau);
        DeleteObject(pinceau);
        return resultat;
    }

    public void Montrer()
    {
        if (_bandes.Count > 0) return;
        var instance = GetModuleHandle(null);
        if (!_classe)
        {
            var c = new WndClassEx
            {
                cbSize = (uint)Marshal.SizeOf<WndClassEx>(),
                lpfnWndProc = Marshal.GetFunctionPointerForDelegate(Procedure),
                hInstance = instance,
                lpszClassName = "SixLueur",
            };
            _classe = RegisterClassEx(ref c) != 0;
        }
        // La collection WinRT de DisplayArea.FindAll peut refuser GetEnumerator.
        var ecrans = new List<Rect>();
        EnumDisplayMonitors(0, 0, (nint moniteur, nint dc, ref Rect zone, nint donnees) =>
        {
            ecrans.Add(zone);
            return true;
        }, 0);
        foreach (var zone in ecrans) Encadrer(instance, zone);
    }

    private void Encadrer(nint instance, Rect zone)
    {
        int l = zone.Right - zone.Left, h = zone.Bottom - zone.Top;
        foreach (var (e, alpha) in Couches)
        {
            // Éviter de doubler l'opacité dans les angles.
            foreach (var (x, y, w, hh) in new[] { (0, 0, l, e), (0, h - e, l, e), (0, e, e, h - 2 * e), (l - e, e, e, h - 2 * e) })
            {
                var f = CreateWindowEx(
                    0x80000 /* LAYERED */ | 0x20 /* TRANSPARENT */ | 0x8 /* TOPMOST */ | 0x80 /* TOOLWINDOW */ | 0x8000000 /* NOACTIVATE */,
                    "SixLueur", "", 0x80000000 /* POPUP */, zone.Left + x, zone.Top + y, w, hh, 0, 0, instance, 0);
                if (f == 0) continue;
                SetLayeredWindowAttributes(f, 0, alpha, 2 /* LWA_ALPHA */);
                SetWindowDisplayAffinity(f, 0x11 /* WDA_EXCLUDEFROMCAPTURE */);
                ShowWindow(f, 4 /* SW_SHOWNOACTIVATE */);
                InvalidateRect(f, 0, true);
                _bandes.Add(f);
            }
        }
    }

    public void Cacher()
    {
        foreach (var f in _bandes) DestroyWindow(f);
        _bandes.Clear();
    }

    private delegate nint WndProc(nint h, uint m, nint w, nint l);
    private delegate bool VisiterEcran(nint moniteur, nint dc, ref Rect zone, nint donnees);
    [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(nint dc, nint filtre, VisiterEcran visite, nint donnees);

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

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

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern ushort RegisterClassEx(ref WndClassEx c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern nint CreateWindowEx(uint ex, string classe, string nom, uint style, int x, int y, int l, int h, nint parent, nint menu, nint instance, nint param);
    [DllImport("user32.dll")] private static extern nint DefWindowProc(nint h, uint m, nint w, nint l);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(nint h);
    [DllImport("user32.dll")] private static extern bool ShowWindow(nint h, int c);
    [DllImport("user32.dll")] private static extern bool SetLayeredWindowAttributes(nint h, uint cle, byte alpha, uint drapeaux);
    [DllImport("user32.dll")] private static extern bool SetWindowDisplayAffinity(nint h, uint affinite);
    [DllImport("gdi32.dll")] private static extern nint CreateSolidBrush(uint couleur);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(nint objet);
    [DllImport("user32.dll")] private static extern bool GetClientRect(nint fenetre, out Rect zone);
    [DllImport("user32.dll")] private static extern int FillRect(nint dc, ref Rect zone, nint pinceau);
    [DllImport("user32.dll")] private static extern bool InvalidateRect(nint fenetre, nint zone, bool effacer);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern nint GetModuleHandle(string? nom);
}
