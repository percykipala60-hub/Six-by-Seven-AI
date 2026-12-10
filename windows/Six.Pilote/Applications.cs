using Windows.Win32;
using Windows.Win32.Foundation;
using Windows.Win32.UI.Shell;

namespace Six.Pilote;

/// <summary>
/// Applications du menu Démarrer, classiques ET modernes (Bloc-notes, Calculatrice, Word…), avec leur identifiant :
/// le dossier « shell:AppsFolder » de Windows, celui que lit Get-StartApps.
/// </summary>
internal static unsafe class Applications
{
    public static List<(string nom, string id)> Lister()
    {
        var liste = new List<(string, string)>();
        var iidItem = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"); // IShellItem
        object o;
        fixed (char* chemin = "shell:AppsFolder")
            PInvoke.SHCreateItemFromParsingName(new PCWSTR(chemin), null, &iidItem, out o).ThrowOnFailure();
        var dossier = (IShellItem)o;
        var bhid = PInvoke.BHID_EnumItems;
        var iidEnum = new Guid("70629033-e363-4a28-a567-0db78006e6d7"); // IEnumShellItems
        dossier.BindToHandler(null!, &bhid, &iidEnum, out var pEnum);
        var enumeration = (IEnumShellItems)System.Runtime.InteropServices.Marshalling.ComInterfaceMarshaller<IEnumShellItems>
            .ConvertToManaged(pEnum)!;
        System.Runtime.InteropServices.Marshal.Release((nint)pEnum);
        var lot = new IShellItem[1];
        while (true)
        {
            uint lus = 0;
            enumeration.Next(1, lot, &lus);
            if (lus == 0) break;
            var nom = Nom(lot[0], SIGDN.SIGDN_NORMALDISPLAY);
            var id = Nom(lot[0], SIGDN.SIGDN_PARENTRELATIVEPARSING);
            if (nom.Length > 0 && id.Length > 0) liste.Add((nom, id));
        }
        return liste;
    }

    private static string Nom(IShellItem item, SIGDN type)
    {
        PWSTR p;
        try { item.GetDisplayName(type, &p); }
        catch { return ""; }
        try { return p.ToString() ?? ""; }
        finally { PInvoke.CoTaskMemFree(p.Value); }
    }
}
