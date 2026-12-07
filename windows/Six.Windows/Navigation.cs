namespace Six.Windows;

/// <summary>
/// Où la fenêtre de Six peut aller. Mêmes règles que l'app Electron (apps/bureau/main.cjs) :
/// - la fenêtre reste sur l'origine de Six ;
/// - sauf le passage par la connexion (Supabase, Google, Apple) et par GitHub, qui reviennent ensuite à Six ;
/// - tout autre lien web s'ouvre dans le navigateur de l'ordinateur ; le reste (file:, javascript:…) est refusé.
/// </summary>
public static class Navigation
{
    /// <summary>Adresse chargée au démarrage. SIX_URL permet de viser un serveur de développement.</summary>
    public static Uri AdresseApp()
    {
        var brut = Environment.GetEnvironmentVariable("SIX_URL");
        if (!string.IsNullOrWhiteSpace(brut)
            && Uri.TryCreate(brut.Trim(), UriKind.Absolute, out var choisie)
            && EstWeb(choisie))
            return choisie;
        return new Uri("https://app.sixbysevenai.com/cosinus");
    }

    public enum Decision
    {
        /// <summary>Reste dans la fenêtre.</summary>
        Autoriser,
        /// <summary>S'ouvre dans le navigateur de l'ordinateur.</summary>
        NavigateurExterne,
        /// <summary>Ni l'un ni l'autre.</summary>
        Refuser,
    }

    private static readonly string[] HotesConnexion =
    [
        "accounts.google.com",
        "appleid.apple.com",
        "github.com",
    ];

    public static bool EstWeb(Uri u) => u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp;

    public static Decision Decider(string? adresse, Uri app)
    {
        if (string.IsNullOrEmpty(adresse) || !Uri.TryCreate(adresse, UriKind.Absolute, out var cible))
            return Decision.Refuser;
        // Page vide du moteur : sans danger.
        if (adresse == "about:blank") return Decision.Autoriser;
        if (!EstWeb(cible)) return Decision.Refuser;
        if (MemeOrigine(cible, app)) return Decision.Autoriser;
        if (cible.Scheme == Uri.UriSchemeHttps && string.IsNullOrEmpty(cible.UserInfo))
        {
            var hote = cible.IdnHost.ToLowerInvariant();
            if (hote.EndsWith(".supabase.co", StringComparison.Ordinal) || HotesConnexion.Contains(hote))
                return Decision.Autoriser;
        }
        return Decision.NavigateurExterne;
    }

    public static bool MemeOrigine(Uri a, Uri b) =>
        string.Equals(a.Scheme, b.Scheme, StringComparison.OrdinalIgnoreCase)
        && string.Equals(a.IdnHost, b.IdnHost, StringComparison.OrdinalIgnoreCase)
        && a.Port == b.Port;
}
