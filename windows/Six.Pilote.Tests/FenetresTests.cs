using System.Text.Json.Nodes;
using Xunit;

// Les tests partagent le vrai bureau de Windows (fenêtres, clavier) : un seul à la fois.
[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Six.Pilote.Tests;

public class FenetresTests
{
    private static Pilote Nouveau() => new();

    // Le bureau change en direct (une fenêtre qui se ferme entre les deux lectures) : jusqu'à 3 essais. Un vrai
    // écart, lui, se répète à chaque essai.
    [Fact]
    public void La_liste_rapide_contient_tout_ce_que_voit_UI_Automation()
    {
        for (var essai = 1; ; essai++)
        {
            try { Comparer(); return; }
            catch (Xunit.Sdk.XunitException) when (essai < 3) { Thread.Sleep(500); }
        }
    }

    private static void Comparer()
    {
        var p = Nouveau();
        var liste = ((JsonArray)p.Fenetres()["fenetres"]!).Select(f => f!).ToList();
        var rapide = liste.Select(f => (long)f["fenetre"]!).ToHashSet();
        var uia = p.ListeFenetresUia().Select(f => (long)f["fenetre"]!).ToHashSet();
        var manquantes = uia.Except(rapide).ToList();
        var details = string.Join(" | ", p.ListeFenetresUia().Where(f => manquantes.Contains((long)f["fenetre"]!)).Select(f => f.ToJsonString()));
        // Le contraire n'est pas exigé : la liste directe peut voir plus que UI Automation (fenêtres réduites, fenêtres
        // de service sur une session sans écran comme celle de la CI) ; une fenêtre en plus n'est jamais un geste.
        Assert.True(manquantes.Count == 0,
            $"rapide={rapide.Count} uia={uia.Count} manquantes=[{string.Join(",", manquantes)}] {details}");
    }
}
