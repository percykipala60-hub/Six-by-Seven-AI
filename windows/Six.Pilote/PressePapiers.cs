using Windows.Win32;
using Windows.Win32.Foundation;
using Windows.Win32.System.Memory;

namespace Six.Pilote;

/// <summary>Texte du presse-papiers (format Unicode), pour coller un long texte puis rendre l'ancien contenu.</summary>
internal static unsafe class PressePapiers
{
    private const uint CF_UNICODETEXT = 13;

    /// <summary>Le texte du presse-papiers, ou null s'il n'y en a pas (ou s'il n'a pas pu être lu).</summary>
    public static string? Lire()
    {
        if (!Ouvrir()) return null;
        try
        {
            if (!PInvoke.IsClipboardFormatAvailable(CF_UNICODETEXT)) return null;
            var h = PInvoke.GetClipboardData(CF_UNICODETEXT);
            if (h.IsNull) return null;
            var g = new HGLOBAL(h.Value);
            var p = (char*)PInvoke.GlobalLock(g);
            if (p == null) return null;
            try { return new string(p); }
            finally { PInvoke.GlobalUnlock(g); }
        }
        finally { PInvoke.CloseClipboard(); }
    }

    public static bool Ecrire(string texte)
    {
        if (!Ouvrir()) return false;
        try
        {
            PInvoke.EmptyClipboard();
            var octets = (nuint)((texte.Length + 1) * sizeof(char));
            var g = PInvoke.GlobalAlloc(GLOBAL_ALLOC_FLAGS.GMEM_MOVEABLE, octets);
            if (g.IsNull) return false;
            var p = (char*)PInvoke.GlobalLock(g);
            if (p == null) { PInvoke.GlobalFree(g); return false; }
            fixed (char* s = texte) Buffer.MemoryCopy(s, p, (long)octets, texte.Length * sizeof(char));
            p[texte.Length] = '\0';
            PInvoke.GlobalUnlock(g);
            // Windows devient propriétaire de la mémoire si l'écriture réussit ; sinon on la libère.
            if (PInvoke.SetClipboardData(CF_UNICODETEXT, new HANDLE(g.Value)).IsNull) { PInvoke.GlobalFree(g); return false; }
            return true;
        }
        finally { PInvoke.CloseClipboard(); }
    }

    // Une autre application peut tenir le presse-papiers un court instant : quelques essais.
    private static bool Ouvrir()
    {
        for (var i = 0; i < 10; i++)
        {
            if (PInvoke.OpenClipboard(default)) return true;
            Thread.Sleep(20);
        }
        return false;
    }
}
