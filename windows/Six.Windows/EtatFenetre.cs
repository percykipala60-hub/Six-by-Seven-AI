using System.Text.Json;

namespace Six.Windows;

/// <summary>
/// Taille, position et agrandissement de la fenêtre, retrouvés au lancement suivant
/// (%LOCALAPPDATA%\Six\fenetre.json).
/// </summary>
public sealed record EtatFenetre(int X, int Y, int Largeur, int Hauteur, bool Agrandie)
{
    public static string Dossier { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Six");

    private static string Fichier => Path.Combine(Dossier, "fenetre.json");

    public static EtatFenetre? Lire()
    {
        try
        {
            var etat = JsonSerializer.Deserialize<EtatFenetre>(File.ReadAllText(Fichier));
            return etat is { Largeur: >= 480, Hauteur: >= 360 } ? etat : null;
        }
        catch
        {
            return null; // premier lancement ou fichier illisible : taille par défaut
        }
    }

    public void Enregistrer()
    {
        try
        {
            Directory.CreateDirectory(Dossier);
            File.WriteAllText(Fichier, JsonSerializer.Serialize(this));
        }
        catch
        {
            // Pas grave : la fenêtre reprendra sa taille par défaut.
        }
    }
}
