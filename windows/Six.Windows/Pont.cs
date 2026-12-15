using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Six.Windows;

/// <summary>
/// Pont entre la page de Six et l'app Windows : window.sixBureau, comme dans l'app Electron (apps/bureau/preload.cjs),
/// mais seulement avec ce que l'app Windows sait faire. La page reconnaît l'app Windows à <c>app: 'windows'</c>
/// (apps/web/lib/plateforme.ts) et ne propose pas ce qu'elle n'a pas (navigateur intégré, fichiers locaux…).
///
/// Sécurité :
/// - le script n'installe le pont que dans la page principale, sur l'origine de Six ;
/// - chaque message est refusé s'il ne vient pas de l'origine de Six (e.Source) ;
/// - une réponse n'est envoyée que si la page affichée est encore sur l'origine de Six (sinon elle partirait vers un
///   autre site, par exemple pendant la connexion).
/// </summary>
public sealed class Pont
{
    private readonly CoreWebView2 _vue;
    private readonly Uri _app;
    private readonly Func<string, JsonElement, Task<object?>> _executer;

    private readonly bool _travailleur;

    /// <param name="travailleur">Page cachée qui traite une discussion du téléphone (TravailArrierePlan.cs).</param>
    public Pont(CoreWebView2 vue, Uri app, Func<string, JsonElement, Task<object?>> executer, bool travailleur = false)
    {
        _vue = vue;
        _app = app;
        _executer = executer;
        _travailleur = travailleur;
    }

    private static readonly Lazy<string> Palette = new(() =>
    {
        using var flux = typeof(Pont).Assembly.GetManifestResourceStream("Six.Palette.js")
            ?? throw new InvalidOperationException("Palette Windows absente.");
        using var lecteur = new StreamReader(flux);
        return lecteur.ReadToEnd();
    });

    public async Task InstallerAsync()
    {
        await _vue.AddScriptToExecuteOnDocumentCreatedAsync(Script(_app, _travailleur));
        _vue.WebMessageReceived += SurMessage;
    }

    /// <summary>Le script posé dans chaque page avant les siens. Exporté pour les tests.</summary>
    public static string Script(Uri app, bool travailleur = false)
    {
        var estTravailleur = travailleur ? "true" : "false";
        var origine = JsonSerializer.Serialize(app.GetLeftPart(UriPartial.Authority));
        var espace = JsonSerializer.Serialize(EspaceLocal.Adresse);
        return $$"""
            (() => {
              if (window !== window.top || location.origin !== {{origine}} || 'sixBureau' in window) return;
              const wv = window.chrome && window.chrome.webview;
              if (!wv) return;
              let suivant = 1;
              const attentes = new Map();
              wv.addEventListener('message', (e) => {
                const m = e.data;
                if (!m || m.canal !== 'six' || !attentes.has(m.id)) return;
                const { resoudre, rejeter } = attentes.get(m.id);
                attentes.delete(m.id);
                if (m.ok) resoudre(m.resultat);
                else rejeter(new Error(m.erreur || 'Échec.'));
              });
              // Événements poussés par l'app (sortie du terminal…) : { canal: 'six-evenement', type, donnees }.
              const abonnes = new Map();
              wv.addEventListener('message', (e) => {
                const m = e.data;
                if (!m || m.canal !== 'six-evenement' || !abonnes.has(m.type)) return;
                for (const f of abonnes.get(m.type)) {
                  try { f(m.donnees); } catch { /* un abonné en erreur n'arrête pas les autres */ }
                }
              });
              const ecouter = (type, rappel) => {
                if (typeof rappel !== 'function') return () => {};
                if (!abonnes.has(type)) abonnes.set(type, new Set());
                abonnes.get(type).add(rappel);
                return () => abonnes.get(type).delete(rappel);
              };
              const appeler = (commande, args) =>
                new Promise((resoudre, rejeter) => {
                  const id = suivant++;
                  attentes.set(id, { resoudre, rejeter });
                  wv.postMessage({ canal: 'six', id, commande, args: args === undefined ? null : args });
                });
              const nav = (commande) => appeler('navigateur', commande);
              // Audio de la dictée : le message ne transporte que du JSON, donc du base64 (par morceaux, sans
              // dépasser la pile).
              const base64 = (octets) => {
                let s = '';
                for (let i = 0; i < octets.length; i += 0x8000)
                  s += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
                return btoa(s);
              };
              const pont = Object.freeze({
                app: 'windows',
                /** Discussion du téléphone traitée en arrière-plan (page cachée) ; « travailleur » : cette page en est une. */
                travailArrierePlan: (chemin) => appeler('travail-arriere-plan', { chemin: String(chemin) }),
                travailleur: {{estTravailleur}},
                version: 2,
                versionProfils: 1,
                profils: Object.freeze({
                  liste: () => appeler('profils', { action: 'liste' }),
                  choisir: (valeur) => appeler('profils', { action: 'choisir', valeur }),
                  ajouter: () => appeler('profils', { action: 'ajouter' }),
                  quitter: () => appeler('profils', { action: 'quitter' }),
                  toutQuitter: () => appeler('profils', { action: 'tout-quitter' }),
                  lire: () => appeler('profils', { action: 'lire' }),
                  memoriser: (valeur) => appeler('profils', { action: 'memoriser', valeur }),
                  effacer: () => appeler('profils', { action: 'effacer' }),
                }),
                /** Espace de travail local, servi par l'app (EspaceLocal.cs). */
                espaceLocal: {{espace}},
                connexion: Object.freeze({
                  ouvrir: (url) => appeler('connexion', { url: String(url) }),
                  premierPlan: () => appeler('premier-plan'),
                }),
                reglages: (commande) => appeler('reglages', commande),
                /** Moteur d'agent sur l'ordinateur (AgentLocal.cs, même agent.cjs qu'Electron) ; sans moteur : disponible = non. */
                agent: Object.freeze({
                  disponible: () => appeler('agent', { action: 'disponible' }).catch(() => ({ ok: false })),
                  lancer: (demande) =>
                    appeler('agent', { ...(demande && typeof demande === 'object' ? demande : {}), action: 'lancer' }).catch(
                      (e) => ({ ok: false, erreur: e instanceof Error ? e.message : String(e) }),
                    ),
                  arreter: (id) => appeler('agent', { action: 'arreter', id: String(id) }).catch(() => ({ ok: false })),
                  surEvenement: (rappel) => ecouter('agent', rappel),
                }),
                /** Contrôle de l'ordinateur par l'agent de Six (Ordinateur.cs) : { ok, resultat } ou { ok: false, erreur }. */
                ordinateur: Object.freeze({
                  piloter: (commande) =>
                    appeler('ordinateur', commande).then(
                      (resultat) => ({ ok: true, resultat }),
                      (e) => ({ ok: false, erreur: e instanceof Error ? e.message : String(e) }),
                    ),
                }),
                /** État de la page pour la barre du haut (Barre.cs) : connecté, espace, volet, session, VS Code. */
                signaler: (etat) => {
                  if (etat && typeof etat === 'object') appeler('signaler', etat).catch(() => {});
                },
                voix: Object.freeze({
                  disponible: () => appeler('voix-disponible'),
                  transcrire: (audio, langue, rapide) =>
                    audio instanceof Uint8Array
                      ? appeler('transcrire', { audio: base64(audio), langue: String(langue), rapide: rapide === true })
                      : Promise.resolve(null),
                }),
                /** Terminal de Cosinus (Terminal.cs, portage de terminal.cjs) : PowerShell dans le dossier de la discussion. */
                /** L'app construit les pièces SolidWorks par code (Cao.cs) : la page propose l'outil « pièce ». */
                cao: true,
                /** Demandes d'accord affichées dans la conversation (AccordConversation.cs, AccordBureau.tsx). */
                accord: Object.freeze({
                  surDemande: (rappel) => ecouter('accord-conversation', rappel),
                  recu: (id) => appeler('accord-recu', { id: Number(id) }),
                  repondre: (id, choix) => appeler('accord-reponse', { id: Number(id), choix: String(choix) }),
                }),
                /** Mises à jour de l'app (MisesAJour.cs) : bouton du volet (MiseAJourBureau.tsx). */
                miseAJour: Object.freeze({
                  etat: () => appeler('mise-a-jour', { action: 'etat' }),
                  telecharger: () => appeler('mise-a-jour', { action: 'telecharger' }),
                  installer: () => appeler('mise-a-jour', { action: 'installer' }),
                  surEtat: (rappel) => ecouter('mise-a-jour', rappel),
                }),
                terminal: Object.freeze({
                  piloter: (commande) =>
                    appeler('terminal', commande).then(
                      (resultat) => ({ ok: true, resultat }),
                      (e) => ({ ok: false, erreur: e instanceof Error ? e.message : String(e) }),
                    ),
                  surEvenement: (rappel) => ecouter('terminal', rappel),
                  surSix: (rappel) => ecouter('terminal-six', rappel),
                }),
                /** Navigateur de Cosinus et du Chat (Navigateur.cs, portage de navigateur.cjs) : onglets sur la zone du volet. */
                navigateur: Object.freeze({
                  ongletsEnHaut: true,
                  contexte: (contexte) => nav({ action: 'contexte', contexte }),
                  adopter: (de, vers) => nav({ action: 'contexte-adopter', de, vers }),
                  afficher: (bornes) => nav({ action: 'afficher', bornes }),
                  cacher: () => nav({ action: 'cacher' }),
                  capture: () => nav({ action: 'capture' }),
                  selectionner: () => nav({ action: 'selectionner' }),
                  finSelection: () => nav({ action: 'selection-fin' }),
                  ouvrir: (url) => nav({ action: 'ouvrir', url: String(url) }),
                  retour: () => nav({ action: 'retour' }),
                  avant: () => nav({ action: 'avant' }),
                  recharger: () => nav({ action: 'recharger' }),
                  etat: () => nav({ action: 'etat' }),
                  nouvelOnglet: (url) => nav({ action: 'onglet-nouveau', url: url === undefined ? undefined : String(url) }),
                  choisirOnglet: (id) => nav({ action: 'onglet-choisir', id: Number(id) }),
                  fermerOnglet: (id) => nav({ action: 'onglet-fermer', id: Number(id) }),
                  rechercher: (texte, options) =>
                    nav({ action: 'rechercher', texte: String(texte), suite: options?.suite === true, precedent: options?.precedent === true }),
                  arreterRecherche: () => nav({ action: 'arreter-recherche' }),
                  zoom: (sens) => nav({ action: 'zoom', sens: Number(sens) }),
                  ouvrirFichier: () => nav({ action: 'ouvrir-fichier' }),
                  menu: (x, y) => nav({ action: 'menu', x: Number(x), y: Number(y) }),
                  agent: (geste) => nav({ ...(geste && typeof geste === 'object' ? geste : {}), action: 'agent' }),
                  surOnglets: (rappel) => ecouter('navigateur-onglets', rappel),
                  // Document Word / Excel / PowerPoint : octets reçus en base64, rendus en Uint8Array (comme Electron).
                  surCommande: (rappel) => ecouter('navigateur-commande', (c) => {
                    if (c && typeof c.donnees64 === 'string') {
                      const brut = atob(c.donnees64);
                      const octets = new Uint8Array(brut.length);
                      for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i);
                      c = { type: c.type, nom: c.nom, donnees: octets };
                    }
                    rappel(c);
                  }),
                  surRecherche: (rappel) => ecouter('navigateur-recherche', rappel),
                  // Barre de saisie posée par-dessus le site (NavigateurFlottant.cs), comme la couche flottant.html d'Electron.
                  flottant: (bornes, etat) => nav({ action: 'flottant', bornes, etat }),
                  cacherFlottant: () => nav({ action: 'flottant-cacher' }),
                  surFlottant: (rappel) => ecouter('navigateur-flottant', (m) => {
                    if (m && typeof m.donnees64 === 'string') {
                      const brut = atob(m.donnees64);
                      const octets = new Uint8Array(brut.length);
                      for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i);
                      m = { type: m.type, nom: m.nom, mime: m.mime, donnees: octets };
                    }
                    rappel(m);
                  }),
                  surEtat: (rappel) => ecouter('navigateur-etat', rappel),
                }),
                /** Dossier de la discussion ouvert dans Visual Studio Code (bouton VS Code de la barre). */
                ouvrirVSCode: (dossier) =>
                  appeler('ouvrir-vscode', { dossier: typeof dossier === 'string' ? dossier : '' }).then(
                    (r) => (r === 'ouvert' || r === 'annule' ? r : 'indisponible'),
                    () => 'indisponible',
                  ),
                montrerFichier: (chemin) => appeler('montrer-fichier', { chemin: String(chemin) }),
                ouvrirDossier: (chemin) => appeler('ouvrir-dossier', { chemin: String(chemin) }),
                choisirDossier: () => appeler('choisir-dossier'),
                ouvrirElement: (chemin, avec) =>
                  appeler('ouvrir-element', { chemin: String(chemin), avec: String(avec) }),
                // WebView2 ne donne le chemin d'un fichier que joint à un message : pas de réponse immédiate.
                cheminFichier: () => '',
                cheminFichierAttendu: (fichier) =>
                  fichier instanceof File
                    ? new Promise((resoudre, rejeter) => {
                        const id = suivant++;
                        attentes.set(id, { resoudre, rejeter });
                        try {
                          wv.postMessageWithAdditionalObjects(
                            { canal: 'six', id, commande: 'chemin-fichier', args: null },
                            [fichier],
                          );
                        } catch {
                          // Fichier qui n'est pas sur le disque (collé depuis une page, créé par la page) : pas de chemin.
                          attentes.delete(id);
                          resoudre('');
                        }
                      })
                    : Promise.resolve(''),
              });
              Object.defineProperty(window, 'sixBureau', { value: pont, writable: false, configurable: false });
              {{(travailleur ? "" : Palette.Value)}}
              const suivreTheme = () => {
                const actualiser = () => appeler('theme').catch(() => {});
                new MutationObserver(actualiser).observe(document.documentElement, {
                  attributes: true, attributeFilter: ['data-theme', 'data-accent']
                });
                matchMedia('(prefers-color-scheme: dark)').addEventListener('change', actualiser);
                actualiser();
              };
              if (document.documentElement) suivreTheme();
              else document.addEventListener('DOMContentLoaded', suivreTheme, { once: true });
              // Les anciennes interfaces servies par le site gardent leur rangée d'espaces.
              // Windows masque cette rangée pendant que le site se met à jour.
              document.addEventListener('DOMContentLoaded', () => {
                const style = document.createElement('style');
                style.textContent = '.appbar .appbar-espaces { display: none !important; }';
                document.head.append(style);
              }, { once: true });
            })();
            """;
    }

    private async void SurMessage(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!DeSix(e.Source)) return;
        int id;
        string commande;
        JsonElement args;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var m = doc.RootElement;
            if (m.ValueKind != JsonValueKind.Object
                || !m.TryGetProperty("canal", out var canal) || canal.GetString() != "six"
                || !m.TryGetProperty("id", out var idJson) || !idJson.TryGetInt32(out id)
                || !m.TryGetProperty("commande", out var commandeJson) || commandeJson.GetString() is not { } c)
                return;
            commande = c;
            args = m.TryGetProperty("args", out var a) ? a.Clone() : default;
        }
        catch (JsonException)
        {
            return;
        }

        object reponse;
        try
        {
            var resultat = commande == "chemin-fichier"
                ? CheminJoint(e)
                : await _executer(commande, args);
            reponse = new { canal = "six", id, ok = true, resultat };
        }
        catch (Exception ex)
        {
            reponse = new { canal = "six", id, ok = false, erreur = ex.Message };
        }
        // La page a pu changer pendant l'attente (connexion dans le navigateur, autre site) : jamais de réponse ailleurs.
        if (DeSix(_vue.Source)) _vue.PostWebMessageAsJson(JsonSerializer.Serialize(reponse));
    }

    /// <summary>Événement poussé vers la page (fil de l'interface) ; jamais vers un autre site.</summary>
    public void Envoyer(string type, object donnees)
    {
        if (DeSix(_vue.Source))
            _vue.PostWebMessageAsJson(JsonSerializer.Serialize(new { canal = "six-evenement", type, donnees }));
    }

    /// <summary>Chemin complet du fichier joint au message (glissé, collé ou choisi par la personne), ou "".</summary>
    private static string CheminJoint(CoreWebView2WebMessageReceivedEventArgs e)
    {
        var objets = e.AdditionalObjects;
        return objets is { Count: 1 } && objets[0] is CoreWebView2File f && Path.IsPathFullyQualified(f.Path)
            ? f.Path
            : "";
    }

    private bool DeSix(string? adresse) =>
        Uri.TryCreate(adresse, UriKind.Absolute, out var u) && Navigation.MemeOrigine(u, _app);
}
