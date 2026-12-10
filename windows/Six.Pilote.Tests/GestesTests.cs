using System.Text.Json.Nodes;
using System.Windows.Forms;
using Xunit;

namespace Six.Pilote.Tests;

/// <summary>Une vraie fenêtre Windows (champ, mot de passe, bouton, case) pilotée par le SDK.</summary>
public sealed class FenetreEssai : IDisposable
{
    public Form Form = null!;
    public TextBox Champ = null!, MotDePasse = null!;
    public CheckBox Case = null!;
    public int Clics;
    public long Handle;
    private readonly Thread _fil;

    public FenetreEssai()
    {
        var pret = new ManualResetEventSlim();
        _fil = new Thread(() =>
        {
            Form = new Form { Text = "Six — essai du pilote", Width = 420, Height = 260, StartPosition = FormStartPosition.CenterScreen };
            Champ = new TextBox { Name = "champ", AccessibleName = "Champ", Left = 10, Top = 10, Width = 380 };
            MotDePasse = new TextBox { AccessibleName = "Secret", Left = 10, Top = 40, Width = 380, UseSystemPasswordChar = true };
            var bouton = new Button { Text = "Valider", Left = 10, Top = 70, Width = 120 };
            bouton.Click += (_, _) => Clics++;
            Case = new CheckBox { Text = "Accepter", Left = 150, Top = 70, Width = 120 };
            Form.Controls.AddRange([Champ, MotDePasse, bouton, Case]);
            Form.Shown += (_, _) => { Handle = Form.Handle; pret.Set(); };
            Application.Run(Form);
        });
        _fil.SetApartmentState(ApartmentState.STA);
        _fil.Start();
        Assert.True(pret.Wait(10_000), "fenêtre d'essai pas affichée");
        Thread.Sleep(300);
    }

    public T Dans<T>(Func<T> f) => (T)Form.Invoke(f);

    public void Dispose()
    {
        if (!Form.IsDisposed) try { Form.Invoke(Form.Close); } catch { }
        _fil.Join(5000);
    }
}

public class GestesTests
{
    // Le pilote s'utilise sur un fil MTA (comme dans l'app) : chaque test s'exécute dans Task.Run.
    private static JsonObject Cmd(Pilote p, string action, object? args = null)
    {
        var c = new JsonObject { ["action"] = action };
        if (args is not null)
            foreach (var pr in args.GetType().GetProperties())
                c[pr.Name] = JsonValue.Create(pr.GetValue(args)?.ToString());
        return p.Executer(c);
    }

    private static string Repere(JsonObject obs, string nom) =>
        (string)((JsonArray)obs["elements"]!).First(e => (string?)e!["nom"] == nom)!["id"]!;

    [Fact]
    public async Task Observer_remplir_cliquer_cocher_fermer()
    {
        using var f = new FenetreEssai();
        await Task.Run(() =>
        {
            var p = new Pilote();
            var h = f.Handle.ToString();

            var fenetres = (JsonArray)p.Fenetres()["fenetres"]!;
            Assert.Contains(fenetres, x => (long)x!["fenetre"]! == f.Handle && (string)x["titre"]! == "Six — essai du pilote");

            var obs = Cmd(p, "observer", new { fenetre = h });
            Assert.Equal("Six — essai du pilote", (string)obs["titre"]!);

            // Accents, symboles, emoji et retour à la ligne ignoré (champ d'une ligne) : le texte exact arrive.
            const string texte = "Été à Kinshasa : 25 °C, 100 % (+ & ^) 🎉";
            var r = Cmd(p, "remplir", new { element = Repere(obs, "Champ"), texte, fenetre = h });
            Assert.StartsWith("rempli", (string)r["fait"]!);
            Assert.Equal(texte, f.Dans(() => f.Champ.Text));

            Assert.Equal("activé", (string)Cmd(p, "cliquer", new { element = Repere(obs, "Valider"), fenetre = h })["fait"]!);
            Thread.Sleep(200);
            Assert.Equal(1, f.Clics);

            // La case de WinForms propose « Activer » avant « Basculer » (même ordre que le module PowerShell).
            Assert.Contains((string)Cmd(p, "cliquer", new { element = Repere(obs, "Accepter"), fenetre = h })["fait"]!, new[] { "activé", "basculé" });
            Thread.Sleep(200);
            Assert.True(f.Dans(() => f.Case.Checked));

            // Mot de passe : repéré comme tel, jamais lu, jamais rempli.
            var secret = ((JsonArray)obs["elements"]!).First(e => (string?)e!["nom"] == "Secret")!;
            Assert.True((bool)secret["motDePasse"]!);
            Assert.Equal("", (string)secret["valeur"]!);
            var ex = Assert.Throws<PiloteException>(() => Cmd(p, "remplir", new { element = (string)secret["id"]!, texte = "x", fenetre = h }));
            Assert.Contains("mot de passe", ex.Message);

            Assert.Equal("fermeture demandée", (string)Cmd(p, "fermer", new { fenetre = h })["fait"]!);
        });
        Thread.Sleep(500);
        Assert.True(f.Form.IsDisposed || !f.Form.Visible);
    }

    [Fact]
    public async Task Taper_en_arriere_plan_quand_la_fenetre_n_est_pas_devant()
    {
        using var f = new FenetreEssai();
        await Task.Run(() =>
        {
            var p = new Pilote();
            var h = f.Handle.ToString();
            Cmd(p, "observer", new { fenetre = h });
            // Quel que soit le premier plan, le texte arrive (au clavier si la fenêtre est devant, sinon par
            // l'accessibilité) et jamais ailleurs.
            var r = Cmd(p, "taper", new { texte = "bonjour", fenetre = h });
            Assert.Contains((string)r["fait"]!, new[] { "tapé (sous les yeux de la personne)", "écrit en arrière-plan" });
            Assert.Contains("bonjour", f.Dans(() => f.Champ.Text));
        });
    }

    [Fact]
    public void Capture_jpeg_reduite()
    {
        var p = new Pilote();
        var image = (string)p.Executer(new JsonObject { ["action"] = "capture" })["image"]!;
        Assert.StartsWith("data:image/jpeg;base64,/9j/", image);
        Assert.InRange(image.Length, 5_000, 1_500_000);
    }

    [Theory]
    [InlineData("ctrl+s", 2)]
    [InlineData("Ctrl + Maj + S", 3)]
    [InlineData("alt+f4", 0)]
    [InlineData("entree", 1)]
    public void Raccourcis_lus(string touches, int nbAttendu)
    {
        if (nbAttendu == 0)
        {
            Assert.Throws<PiloteException>(() => Pilote.LireRaccourci(touches));
            return;
        }
        var (mods, touche) = Pilote.LireRaccourci(touches);
        Assert.NotEqual(0, (int)touche);
        Assert.Equal(nbAttendu, mods.Count + 1);
    }

    [Fact]
    public void Applications_du_menu_demarrer()
    {
        var apps = (JsonArray)Pilote.ListerApplications()["applications"]!;
        Assert.True(apps.Count > 5);
        Assert.Contains(apps, a => ((string)a!["id"]!).Contains("!") || ((string)a["id"]!).EndsWith(".exe", StringComparison.OrdinalIgnoreCase));
    }
}
