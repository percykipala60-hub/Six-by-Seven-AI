using Windows.System;

namespace Six.Windows;

/// <summary>
/// Connexion Google ou Apple dans le navigateur de l'ordinateur (Google refuse souvent les fenêtres intégrées).
/// Comme l'app Electron (apps/bureau/main.cjs, « connexion ») : la page de Six donne l'adresse Supabase, le navigateur
/// s'ouvre, et la page /connexion/retour renvoie vers six://auth?… ; ce lien revient à la page, qui termine la connexion.
/// Une seule connexion à la fois, 10 minutes au plus ; une adresse vide veut dire abandon.
/// </summary>
public sealed class ConnexionNavigateur
{
    private static readonly TimeSpan Duree = TimeSpan.FromMinutes(10);
    private TaskCompletionSource<string>? _attente;
    private CancellationTokenSource? _minuterie;

    public async Task<string> OuvrirAsync(string? adresse)
    {
        if (!AdresseAutorisee(adresse, out var cible)) return "";
        Terminer(""); // une connexion précédente restée ouverte est abandonnée

        var attente = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        _attente = attente;
        _minuterie = new CancellationTokenSource(Duree);
        _minuterie.Token.Register(() => Terminer(""), useSynchronizationContext: true);

        ProtocoleSix.Prendre();
        if (!await Launcher.LaunchUriAsync(cible)) Terminer("");
        return await attente.Task;
    }

    /// <summary>Un lien six:// reçu de Windows. Vrai s'il termine la connexion en cours.</summary>
    public bool Recevoir(string? lien)
    {
        if (_attente is null || lien is null || !lien.StartsWith("six://", StringComparison.OrdinalIgnoreCase))
            return false;
        Terminer(lien);
        return true;
    }

    private void Terminer(string url)
    {
        var attente = _attente;
        _attente = null;
        _minuterie?.Dispose();
        _minuterie = null;
        if (attente is null) return;
        ProtocoleSix.Rendre();
        attente.TrySetResult(url);
    }

    /// <summary>Seule la page de connexion du projet Supabase s'ouvre ainsi (https, *.supabase.co).</summary>
    public static bool AdresseAutorisee(string? adresse, out Uri cible)
    {
        cible = null!;
        if (adresse is null || adresse.Length > 8000 || !Uri.TryCreate(adresse, UriKind.Absolute, out var u))
            return false;
        if (u.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(u.UserInfo)
            || !u.IdnHost.EndsWith(".supabase.co", StringComparison.OrdinalIgnoreCase))
            return false;
        cible = u;
        return true;
    }
}
