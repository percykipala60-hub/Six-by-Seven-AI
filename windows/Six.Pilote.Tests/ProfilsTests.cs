using System.Text.Json;
using Six.Windows;
using Xunit;

namespace Six.Pilote.Tests;

public sealed class ProfilsTests
{
    [Fact]
    public async Task SessionsChiffreesEtDossiersIsoles()
    {
        var racine = Directory.CreateTempSubdirectory("six-profils-").FullName;
        try
        {
            var origine = new Uri("https://app.sixbysevenai.com");
            var premier = new ProfilsWindows(origine, racine);
            var session = JsonSerializer.Serialize(new
            {
                user = new { id = "compte-a", email = "a@example.test" },
                refresh_token = "jeton-fictif-a",
            });
            static Task<object?> Agir(ProfilsWindows p, string action, string? valeur = null, bool oui = true) =>
                p.CommanderAsync(JsonSerializer.SerializeToElement(new { action, valeur }), () => Task.FromResult(oui), () => { });

            await Agir(premier, "memoriser", session);
            Assert.Equal(session, (string?)await Agir(premier, "lire"));
            var registre = Directory.GetFiles(racine, "comptes.json", SearchOption.AllDirectories).Single();
            Assert.DoesNotContain("jeton-fictif-a", File.ReadAllText(registre));
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                Agir(premier, "memoriser", session.Replace("compte-a", "compte-b")));

            await Agir(premier, "ajouter");
            var second = new ProfilsWindows(origine, racine);
            Assert.NotEqual(premier.Dossier, second.Dossier);
            Assert.Null(await Agir(second, "lire"));
            await Agir(second, "choisir", "initial");
            var revenu = new ProfilsWindows(origine, racine);
            Assert.Equal(session, (string?)await Agir(revenu, "lire"));
            await Agir(revenu, "tout-quitter", oui: false);
            Assert.Equal(session, (string?)await Agir(revenu, "lire"));
            await Agir(revenu, "tout-quitter");
            Assert.Null(await Agir(new ProfilsWindows(origine, racine), "lire"));
        }
        finally
        {
            Directory.Delete(racine, recursive: true);
        }
    }
}
