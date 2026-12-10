using System.Runtime.InteropServices.Marshalling;
using Windows.Win32;
using Windows.Win32.Graphics.Gdi;
using Windows.Win32.Graphics.Imaging;
using Windows.Win32.System.Com;
using Windows.Win32.System.Com.StructuredStorage;
using Windows.Win32.UI.WindowsAndMessaging;

namespace Six.Pilote;

/// <summary>
/// Capture de l'écran principal, réduite (1024 × 640 au plus) et en JPEG (qualité 60) : la même image que le module
/// PowerShell, faite par GDI (réduction « demi-ton ») et WIC (encodeur JPEG de Windows).
/// </summary>
internal static unsafe class Capture
{
    public static byte[] EcranJpeg(int largeurMax = 1024, int hauteurMax = 640, float qualite = 0.6f)
    {
        var lEcran = PInvoke.GetSystemMetrics(SYSTEM_METRICS_INDEX.SM_CXSCREEN);
        var hEcran = PInvoke.GetSystemMetrics(SYSTEM_METRICS_INDEX.SM_CYSCREEN);
        if (lEcran <= 0 || hEcran <= 0) throw new PiloteException("Écran introuvable.");
        var echelle = Math.Min(1.0, Math.Min((double)largeurMax / lEcran, (double)hauteurMax / hEcran));
        var l = Math.Max(1, (int)(lEcran * echelle));
        var h = Math.Max(1, (int)(hEcran * echelle));

        var ecran = PInvoke.GetDC(default);
        var memoire = PInvoke.CreateCompatibleDC(ecran);
        var image = PInvoke.CreateCompatibleBitmap(ecran, l, h);
        var ancienne = PInvoke.SelectObject(memoire, image);
        byte[] pixels;
        var pas = ((l * 3 + 3) / 4) * 4; // lignes alignées sur 4 octets
        try
        {
            PInvoke.SetStretchBltMode(memoire, STRETCH_BLT_MODE.HALFTONE);
            PInvoke.SetBrushOrgEx(memoire, 0, 0, null);
            if (!PInvoke.StretchBlt(memoire, 0, 0, l, h, ecran, 0, 0, lEcran, hEcran, ROP_CODE.SRCCOPY))
                throw new PiloteException("Capture d'écran refusée par Windows.");
            PInvoke.SelectObject(memoire, ancienne);
            var info = new BITMAPINFO();
            info.bmiHeader.biSize = (uint)sizeof(BITMAPINFOHEADER);
            info.bmiHeader.biWidth = l;
            info.bmiHeader.biHeight = -h; // de haut en bas
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 24;
            info.bmiHeader.biCompression = 0; // BI_RGB
            pixels = new byte[pas * h];
            fixed (byte* p = pixels)
            {
                if (PInvoke.GetDIBits(memoire, image, 0, (uint)h, p, &info, DIB_USAGE.DIB_RGB_COLORS) == 0)
                    throw new PiloteException("Capture d'écran illisible.");
            }
        }
        finally
        {
            PInvoke.DeleteObject(image);
            PInvoke.DeleteDC(memoire);
            _ = PInvoke.ReleaseDC(default, ecran);
        }
        return Jpeg(pixels, l, h, pas, qualite);
    }

    private static byte[] Jpeg(byte[] pixels, int l, int h, int pas, float qualite)
    {
        var clsid = PInvoke.CLSID_WICImagingFactory;
        var iid = new Guid("ec5ec8a9-c395-4314-9c77-54d7a935ff70"); // IWICImagingFactory
        PInvoke.CoCreateInstance(&clsid, null, CLSCTX.CLSCTX_INPROC_SERVER, &iid, out var o).ThrowOnFailure();
        var fabrique = (IWICImagingFactory)o;
        var format = PInvoke.GUID_ContainerFormatJpeg;
        var encodeur = fabrique.CreateEncoder(&format, null);
        fabrique.CreateStream(out var flux);
        // Mémoire épinglée : WIC y écrit après l'appel (le ramasse-miettes ne doit pas la déplacer).
        var sortie = GC.AllocateArray<byte>(Math.Max(64 * 1024, pas * h + 64 * 1024), pinned: true);
        flux.InitializeFromMemory(sortie, (uint)sortie.Length);
        encodeur.Initialize(flux, WICBitmapEncoderCacheOption.WICBitmapEncoderNoCache);
        IPropertyBag2 options = null!;
        encodeur.CreateNewFrame(out var cadre, ref options);
        fixed (char* nom = "ImageQuality")
        {
            var propriete = new PROPBAG2 { pstrName = nom };
            options.Write(1, &propriete, [ComVariant.Create(qualite)]);
        }
        cadre.Initialize(options);
        cadre.SetSize((uint)l, (uint)h);
        var pixel = PInvoke.GUID_WICPixelFormat24bppBGR;
        cadre.SetPixelFormat(&pixel);
        cadre.WritePixels((uint)h, (uint)pas, (uint)pixels.Length, pixels);
        cadre.Commit();
        encodeur.Commit();
        flux.Seek(0, SeekOrigin.Current, out var taille);
        return sortie.AsSpan(0, (int)taille).ToArray();
    }
}
