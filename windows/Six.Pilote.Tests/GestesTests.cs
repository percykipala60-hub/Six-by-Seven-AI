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
    public ComboBox Ville = null!;
    public ListBox Liste = null!;
    public TextBox Notes = null!;
    public Label Pret = null!;
    public int Clics, DoubleClics;
    public const int LongueurNotes = 3000;
    public long Handle;
    private readonly Thread _fil;

    public FenetreEssai()
    {
        var pret = new ManualResetEventSlim();
        _fil = new Thread(() =>
        {
            Form = new Form { Text = "Six — essai du pilote", Width = 420, Height = 430, StartPosition = FormStartPosition.CenterScreen };
            Champ = new TextBox { Name = "champ", AccessibleName = "Champ", Left = 10, Top = 10, Width = 380 };
            MotDePasse = new TextBox { AccessibleName = "Secret", Left = 10, Top = 40, Width = 380, UseSystemPasswordChar = true };
            var bouton = new Button { Text = "Valider", Left = 10, Top = 70, Width = 120 };
            bouton.Click += (_, _) => Clics++;
            Case = new CheckBox { Text = "Accepter", Left = 150, Top = 70, Width = 120 };
            Ville = new ComboBox { AccessibleName = "Ville", Left = 10, Top = 100, Width = 180, DropDownStyle = ComboBoxStyle.DropDownList };
            Ville.Items.AddRange(["Paris", "Kinshasa", "Lyon"]);
            Liste = new ListBox { AccessibleName = "Liste", Left = 10, Top = 130, Width = 180, Height = 80 };
            for (var i = 1; i <= 60; i++) Liste.Items.Add($"Élément {i}");
            Liste.DoubleClick += (_, _) => DoubleClics++;
            Notes = new TextBox { AccessibleName = "Notes", Left = 200, Top = 100, Width = 190, Height = 110, Multiline = true, ScrollBars = ScrollBars.Vertical };
            Notes.Text = string.Concat(Enumerable.Range(0, LongueurNotes / 10).Select(i => $"ligne {i,3} "));
            Pret = new Label { Text = "Prêt", Left = 10, Top = 220, Visible = false };
            Form.Controls.AddRange([Champ, MotDePasse, bouton, Case, Ville, Liste, Notes, Pret]);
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
    public async Task Lire_chercher_choisir_defiler_attendre_zone()
    {
        using var f = new FenetreEssai();
        await Task.Run(() =>
        {
            var p = new Pilote();
            var h = f.Handle.ToString();
            var obs = Cmd(p, "observer", new { fenetre = h });

            // Tout le texte, pas seulement les 200 premiers caractères de l'observation.
            var lu = Cmd(p, "lire", new { element = Repere(obs, "Notes"), fenetre = h });
            Assert.Equal(FenetreEssai.LongueurNotes, (int)lu["longueur"]!);
            Assert.Equal(f.Dans(() => f.Notes.Text), (string)lu["texte"]!);

            // Chercher voit au-delà de l'écran (élément 50 de la liste, caché sous le défilement).
            var trouves = Cmd(p, "chercher", new { texte = "élément 50", fenetre = h });
            var e50 = ((JsonArray)trouves["elements"]!).Single()!;
            Assert.Equal("Élément 50", (string)e50["nom"]!);
            // Les repères de l'observation restent valables après une recherche.
            Assert.Equal("Ville", (string)Cmd(p, "cible", new { element = Repere(obs, "Ville") })["nom"]!);

            Assert.Equal("choisi : Kinshasa", (string)Cmd(p, "choisir", new { element = Repere(obs, "Ville"), option = "kinsh", fenetre = h })["fait"]!);
            Thread.Sleep(150);
            Assert.Equal("Kinshasa", f.Dans(() => (string)f.Ville.SelectedItem!));
            var ex = Assert.Throws<PiloteException>(() => Cmd(p, "choisir", new { element = Repere(obs, "Ville"), option = "Tokyo", fenetre = h }));
            Assert.Contains("Paris", ex.Message);

            Assert.StartsWith("défilé", (string)Cmd(p, "defiler", new { element = Repere(obs, "Liste"), sens = "bas", quantite = 2, fenetre = h })["fait"]!);
            Thread.Sleep(150);
            Assert.True(f.Dans(() => f.Liste.TopIndex) > 0);

            // Observer une zone : seulement les éléments de la liste.
            var zone = Cmd(p, "observer", new { fenetre = h, element = Repere(obs, "Liste") });
            var noms = ((JsonArray)zone["elements"]!).Select(e => (string)e!["nom"]!).ToList();
            Assert.Contains(noms, n => n.StartsWith("Élément", StringComparison.Ordinal));
            Assert.DoesNotContain("Valider", noms);

            // Attendre qu'un élément apparaisse (affiché 600 ms plus tard), puis qu'un autre disparaisse.
            f.Dans(() =>
            {
                var t = new System.Windows.Forms.Timer { Interval = 600 };
                t.Tick += (_, _) => { f.Pret.Visible = true; t.Stop(); };
                t.Start();
                return 0;
            });
            var att = Cmd(p, "attendre_element", new { texte = "Prêt", secondes = 5, fenetre = h });
            Assert.Equal("apparu", (string)att["fait"]!);
            Assert.True((double)att["attendu"]! >= 0.3);
            Assert.Equal("disparu", (string)Cmd(p, "attendre_element", new { texte = "Introuvable", disparition = true, fenetre = h })["fait"]!);
            Assert.Equal("pas encore apparu", (string)Cmd(p, "attendre_element", new { texte = "Introuvable", secondes = 1, fenetre = h })["fait"]!);
        });
    }

    [Fact]
    public async Task Double_clic_seulement_si_la_fenetre_est_devant()
    {
        using var f = new FenetreEssai();
        await Task.Run(() =>
        {
            var p = new Pilote();
            var h = f.Handle.ToString();
            var obs = Cmd(p, "observer", new { fenetre = h });
            try
            {
                Assert.Equal("double-cliqué", (string)Cmd(p, "double_clic", new { element = Repere(obs, "Élément 1"), fenetre = h })["fait"]!);
                Thread.Sleep(200);
                Assert.Equal(1, f.DoubleClics);
            }
            catch (PiloteException e)
            {
                // La personne utilise une autre application : rien n'a été cliqué.
                Assert.Contains("premier plan", e.Message);
                Assert.Equal(0, f.DoubleClics);
            }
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
