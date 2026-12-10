using System.Text;
using System.Text.Json.Nodes;
using Six.Pilote;

// Une commande JSON par ligne sur l'entrée standard, une réponse JSON par ligne sur la sortie :
// {"id":1,"action":"observer"} → {"id":1,"ok":true,"resultat":{...}} ou {"id":1,"ok":false,"erreur":"..."}.
// Lancé et surveillé par l'app de Six, qui vérifie les autorisations AVANT d'envoyer une commande.
var utf8 = new UTF8Encoding(false);
using var entree = new StreamReader(Console.OpenStandardInput(), utf8);
using var sortie = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" };

Pilote pilote;
try { pilote = new Pilote(Environment.GetEnvironmentVariable("SIX_CHEMIN")); }
catch (Exception e)
{
    sortie.WriteLine(new JsonObject { ["id"] = null, ["ok"] = false, ["erreur"] = "Accessibilité de Windows indisponible : " + e.Message }.ToJsonString());
    return 1;
}

while (entree.ReadLine() is { } ligne)
{
    if (string.IsNullOrWhiteSpace(ligne)) continue;
    JsonNode? id = null;
    JsonObject reponse;
    try
    {
        var commande = JsonNode.Parse(ligne) as JsonObject ?? throw new PiloteException("Commande illisible.");
        id = commande["id"]?.DeepClone();
        reponse = new JsonObject { ["id"] = id, ["ok"] = true, ["resultat"] = pilote.Executer(commande) };
    }
    catch (Exception e)
    {
        reponse = new JsonObject { ["id"] = id?.DeepClone(), ["ok"] = false, ["erreur"] = e.Message };
    }
    sortie.WriteLine(reponse.ToJsonString());
}
return 0;
