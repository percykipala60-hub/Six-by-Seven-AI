using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Windows.Security.Cryptography;
using Windows.Security.Cryptography.DataProtection;

namespace Six.Windows;

internal sealed class ProfilsWindows
{
    private sealed record Compte(string? Proprietaire = null, string? Nom = null, string? Session = null);
    private sealed record Registre(string Actif, Dictionary<string, Compte> Comptes);

    private readonly SemaphoreSlim _acces = new(1, 1);
    private readonly string _fichier;
    private readonly string _actif;
    private Registre _registre;
    private bool _transition;
    internal string Dossier { get; }

    internal ProfilsWindows(Uri adresse, string? dossierWindows = null)
    {
        var origine = adresse.GetLeftPart(UriPartial.Authority);
        var site = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(origine)))[..16];
        dossierWindows ??= EtatFenetre.Dossier;
        var racine = Path.Combine(dossierWindows, "profils", site);
        _fichier = Path.Combine(racine, "comptes.json");
        _registre = LireRegistre(_fichier);
        _actif = _registre.Actif;
        Dossier = _actif == "initial" && origine == "https://app.sixbysevenai.com"
            ? dossierWindows : Path.Combine(racine, _actif);
    }

    private static Registre LireRegistre(string fichier)
    {
        try
        {
            var lu = JsonSerializer.Deserialize<Registre>(File.ReadAllText(fichier));
            if (lu?.Comptes is not null && (lu.Actif == "initial" || Guid.TryParseExact(lu.Actif, "N", out _))
                && lu.Comptes.TryGetValue(lu.Actif, out var compte) && compte is not null) return lu;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            // Premier lancement ou registre illisible.
        }
        return new("initial", new() { ["initial"] = new() });
    }

    private void Sauver(string actif, Dictionary<string, Compte> comptes)
    {
        var suivant = new Registre(actif, comptes);
        Directory.CreateDirectory(Path.GetDirectoryName(_fichier)!);
        var temporaire = _fichier + ".tmp";
        File.WriteAllText(temporaire, JsonSerializer.Serialize(suivant));
        File.Move(temporaire, _fichier, overwrite: true);
        _registre = suivant;
    }

    internal async Task<object?> CommanderAsync(JsonElement args, Func<Task<bool>> confirmer, Action relancer)
    {
        if (!args.TryGetProperty("action", out var a) || a.ValueKind != JsonValueKind.String)
            throw new ArgumentException("Commande de compte invalide.");
        var action = a.GetString();
        var valeur = args.TryGetProperty("valeur", out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString() : null;
        // L'interface peut continuer à rafraîchir la session pendant la confirmation.
        if (action == "tout-quitter" && !await confirmer()) return null;
        await _acces.WaitAsync();
        try
        {
            if (_transition) throw new InvalidOperationException("Changement de compte en cours.");
            var comptes = new Dictionary<string, Compte>(_registre.Comptes);
            var courant = comptes[_actif];
            switch (action)
            {
                case "liste":
                    return comptes.Where(p => p.Key != _actif && p.Value.Session is not null)
                        .Select(p => new { id = p.Key, nom = p.Value.Nom ?? "Compte Six" }).ToArray();
                case "lire":
                    if (courant.Session is null) return null;
                    try
                    {
                        var clair = await new DataProtectionProvider()
                            .UnprotectAsync(CryptographicBuffer.DecodeFromBase64String(courant.Session));
                        return CryptographicBuffer.ConvertBinaryToString(BinaryStringEncoding.Utf8, clair);
                    }
                    catch (Exception e) when (e is System.Runtime.InteropServices.COMException or ArgumentException)
                    {
                        comptes[_actif] = courant with { Session = null };
                        Sauver(_actif, comptes);
                        return null;
                    }
                case "memoriser":
                    if (valeur is null || valeur.Length > 1_000_000)
                        throw new ArgumentException("Session invalide.");
                    using (var doc = JsonDocument.Parse(valeur))
                    {
                        var session = doc.RootElement;
                        var utilisateur = session.GetProperty("user");
                        var id = utilisateur.GetProperty("id").GetString();
                        if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(session.GetProperty("refresh_token").GetString()))
                            throw new ArgumentException("Session invalide.");
                        if (courant.Proprietaire is not null && courant.Proprietaire != id)
                            throw new InvalidOperationException("Utilisez Ajouter un compte pour ouvrir un autre profil.");
                        var nom = utilisateur.TryGetProperty("email", out var email) ? email.GetString() : null;
                        var chiffre = await new DataProtectionProvider("LOCAL=user").ProtectAsync(
                            CryptographicBuffer.ConvertStringToBinary(valeur, BinaryStringEncoding.Utf8));
                        comptes[_actif] = new(id, nom, CryptographicBuffer.EncodeToBase64String(chiffre));
                        Sauver(_actif, comptes);
                        return null;
                    }
                case "effacer":
                    comptes[_actif] = courant with { Session = null };
                    Sauver(_actif, comptes);
                    return null;
            }

            string? suivant = null;
            switch (action)
            {
                case "choisir" when valeur is not null && comptes.TryGetValue(valeur, out var compte)
                    && compte.Session is not null && (valeur == "initial" || Guid.TryParseExact(valeur, "N", out _)):
                    suivant = valeur;
                    break;
                case "ajouter":
                    break;
                case "quitter":
                    comptes[_actif] = courant with { Session = null };
                    suivant = comptes.FirstOrDefault(p => p.Key != _actif && p.Value.Session is not null).Key;
                    break;
                case "tout-quitter":
                    comptes = comptes.ToDictionary(p => p.Key, p => p.Value with { Session = null });
                    break;
                default:
                    throw new ArgumentException("Compte indisponible.");
            }
            if (suivant is null)
            {
                suivant = Guid.NewGuid().ToString("N");
                comptes[suivant] = new();
            }
            Sauver(suivant, comptes);
            _transition = true;
            relancer();
            return null;
        }
        finally
        {
            _acces.Release();
        }
    }
}
